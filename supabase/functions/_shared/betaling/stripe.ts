// Stripe uten SDK: kall mot API-et (skjemakodet, som Stripe krever) og kontroll av webhook-signaturen.
// Ingen avhengigheter, så det kan testes i Node (test/functions/betaling/stripe.test.js).
//
// Nøklene ligger bare i hemmelighetene til edge-funksjonene (STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET),
// aldri i koden eller i nettleseren.

const API = 'https://api.stripe.com/v1'

// { line_items: [{ price: 'p', quantity: 1 }] } → line_items[0][price]=p&line_items[0][quantity]=1
export function formEncode(params: Record<string, unknown>, prefix = '', out = new URLSearchParams()): URLSearchParams {
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue
    const key = prefix ? `${prefix}[${k}]` : k
    if (Array.isArray(v)) {
      v.forEach((item, i) => {
        if (item !== null && typeof item === 'object') formEncode(item as Record<string, unknown>, `${key}[${i}]`, out)
        else out.append(`${key}[${i}]`, String(item))
      })
    } else if (typeof v === 'object') {
      formEncode(v as Record<string, unknown>, key, out)
    } else {
      out.append(key, String(v))
    }
  }
  return out
}

export class StripeError extends Error {
  status: number
  code: string | null
  constructor(message: string, status: number, code: string | null) {
    super(message)
    this.status = status
    this.code = code
  }
}

export type CheckoutSession = {
  id: string
  url?: string | null
  status?: 'open' | 'complete' | 'expired' | null
  payment_status?: 'paid' | 'unpaid' | 'no_payment_required' | null
  amount_total?: number | null
  currency?: string | null
  client_reference_id?: string | null
  metadata?: Record<string, string> | null
  payment_intent?: string | { id: string } | null
}

export type StripeApi = {
  createCheckoutSession: (params: Record<string, unknown>, idempotencyKey?: string) => Promise<CheckoutSession>
  getCheckoutSession: (id: string) => Promise<CheckoutSession>
}

export function stripeClient(secretKey: string, f: typeof fetch = fetch): StripeApi {
  const call = async (method: 'GET' | 'POST', path: string, params?: Record<string, unknown>, idempotencyKey?: string) => {
    const headers: Record<string, string> = { Authorization: `Bearer ${secretKey}` }
    if (params) headers['Content-Type'] = 'application/x-www-form-urlencoded'
    if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey
    const res = await f(`${API}${path}`, { method, headers, body: params ? formEncode(params).toString() : undefined })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) {
      // Feilmeldingen fra Stripe logges, men sendes aldri videre til nettleseren
      throw new StripeError(body?.error?.message || `Stripe svarte ${res.status}`, res.status, body?.error?.code ?? null)
    }
    return body
  }
  return {
    createCheckoutSession: (params, idempotencyKey) => call('POST', '/checkout/sessions', params, idempotencyKey),
    getCheckoutSession: id => call('GET', `/checkout/sessions/${encodeURIComponent(id)}`),
  }
}

export const paymentIntentId = (s: CheckoutSession): string | null =>
  typeof s.payment_intent === 'string' ? s.payment_intent : s.payment_intent?.id ?? null

// Betalt og fullført: det eneste som gir et bo
export const isPaid = (s: CheckoutSession | null | undefined): boolean =>
  !!s && s.status === 'complete' && s.payment_status === 'paid'

const enc = new TextEncoder()
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('')
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

// Stripe-Signature: «t=<sekunder>,v1=<hmac-sha256 av "t.payload">[,v1=…]». Gammelt tidsstempel avvises
// (gjentatte varsler), og bare v1 godtas. https://docs.stripe.com/webhooks#verify-manually
export async function verifyStripeSignature(
  payload: string, header: string | null, secret: string | null | undefined,
  nowSec = Math.floor(Date.now() / 1000), toleranceSec = 300,
): Promise<boolean> {
  if (!header || !secret) return false
  let t: string | null = null
  const v1: string[] = []
  for (const part of header.split(',')) {
    const i = part.indexOf('=')
    if (i < 1) continue
    const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim()
    if (k === 't') t = v
    if (k === 'v1') v1.push(v)
  }
  const ts = Number(t)
  if (!t || !Number.isInteger(ts) || !v1.length || Math.abs(nowSec - ts) > toleranceSec) return false
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const expected = hex(await crypto.subtle.sign('HMAC', key, enc.encode(`${t}.${payload}`)))
  return v1.some(sig => safeEqual(sig, expected))
}
