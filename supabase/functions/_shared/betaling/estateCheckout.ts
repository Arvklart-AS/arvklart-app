// estate-checkout: betaling for et nytt bo med Stripe Checkout (engangsbeløp per bo).
// Avhengighetene sendes inn, så dette kan testes uten nettverk (test/functions/betaling/estateCheckout.test.js).
//
//  { action: 'create', name, description?, source: 'app'|'veiviser', lang } → { url, order_id }
//     Lager en ordre og en Checkout-økt. Nettleseren sendes til url (Stripes betalingsside).
//  { action: 'confirm', order_id } → { status: 'completed', estate_id } | { status: 'pending'|'expired'|'failed' }
//     Når brukeren kommer tilbake: spør Stripe om økten er betalt, og oppretter boet hvis webhooken ikke
//     allerede har gjort det. complete_estate_order() i databasen gjør det bare én gang per ordre.
//
// Regler:
//  - Bare innloggede, og aldri demokontoene.
//  - Prisen er Stripe-prisen i STRIPE_PRICE_ID (engangspris, settes i Stripe). Beløpet økten ble laget med,
//    lagres på ordren, og boet opprettes bare når betalingen er lik.
//  - Brukeren sendes bare tilbake til adresser i CHECKOUT_ORIGINS.
//  - Boets navn sendes ikke til Stripe (bare til databasen); Stripe får e-posten og ordre-ID-en.
//  - Feilene er faste koder; Stripes egne meldinger logges, men sendes aldri til nettleseren.
import { isPaid, type CheckoutSession, type StripeApi } from './stripe.ts'

export type Buyer = { id: string; email?: string | null; app_metadata?: Record<string, unknown> | null }
export type Order = {
  id: string
  user_id: string
  status: 'pending' | 'completed' | 'expired' | 'failed'
  source: 'app' | 'veiviser'
  stripe_session_id: string | null
  estate_id: string | null
}
export type CheckoutDeps = {
  preflight: (req: Request) => Response | null
  json: (body: unknown, status?: number) => Response
  getUser: (req: Request) => Promise<Buyer | null>
  isDemo: (user: Buyer) => boolean
  priceId?: string | null
  allowedOrigins: string[]
  stripe: StripeApi | null
  createOrder: (o: { user_id: string; estate_name: string; estate_description: string; source: Order['source'] }) => Promise<{ id: string } | null>
  attachSession: (orderId: string, s: { session_id: string; amount: number; currency: string }) => Promise<boolean>
  getOrder: (id: string) => Promise<Order | null>
  // Oppretter boet (complete_estate_order) og gir boets id; kaster ved feil
  completeOrder: (orderId: string, session: CheckoutSession) => Promise<string>
  closeOrder: (orderId: string, sessionId: string | null, status: 'expired' | 'failed') => Promise<void>
  log?: (line: string) => void
}

const SOURCES = ['app', 'veiviser'] as const
const PATHS: Record<Order['source'], string> = { app: '/app', veiviser: '/veiviser' }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// «https://www.arvklart.no» eller med stjerne for forhåndsvisningene, f.eks. «https://arvklart-*.vercel.app».
// Stjernen dekker bare bokstaver, tall og bindestrek (ikke punktum), så den kan ikke peke til et annet domene.
export function originAllowed(origin: string | null, allowed: string[]): boolean {
  if (!origin) return false
  return allowed.some(pattern => {
    const p = pattern.trim().replace(/\/+$/, '')
    if (!p) return false
    if (!p.includes('*')) return p === origin
    const re = new RegExp('^' + p.split('*').map(s => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[a-z0-9-]+') + '$')
    return re.test(origin)
  })
}

export async function handleEstateCheckout(req: Request, d: CheckoutDeps): Promise<Response> {
  const pre = d.preflight(req)
  if (pre) return pre
  if (req.method !== 'POST') return d.json({ code: 'method' }, 405)
  const fail = (code: string, status: number, why?: string) => {
    if (why) d.log?.(`estate-checkout: ${why}`)
    return d.json({ code }, status)
  }
  try {
    const user = await d.getUser(req)
    if (!user) return fail('not_logged_in', 401)
    if (d.isDemo(user)) return fail('demo', 403)
    const body = await req.json().catch(() => null)
    if (!body || typeof body !== 'object') return fail('bad_input', 400)

    if (body.action === 'create') {
      if (!d.stripe || !d.priceId) return fail('payment_unavailable', 503, 'STRIPE_SECRET_KEY eller STRIPE_PRICE_ID mangler')
      const origin = req.headers.get('Origin')
      if (!originAllowed(origin, d.allowedOrigins)) return fail('bad_origin', 400, `adressen ${origin} står ikke i CHECKOUT_ORIGINS`)
      const name = typeof body.name === 'string' ? body.name.trim() : ''
      const description = typeof body.description === 'string' ? body.description.trim() : ''
      const source: Order['source'] = (SOURCES as readonly string[]).includes(body.source) ? body.source : 'app'
      if (!name || name.length > 200 || description.length > 500) return fail('bad_input', 400)

      const order = await d.createOrder({ user_id: user.id, estate_name: name, estate_description: description, source })
      if (!order) return fail('server_error', 500, 'kunne ikke lagre ordren')
      const back = `${origin}${PATHS[source]}`
      let session: CheckoutSession
      try {
        session = await d.stripe.createCheckoutSession({
          mode: 'payment',
          line_items: [{ price: d.priceId, quantity: 1 }],
          success_url: `${back}?betaling=fullfort&ordre=${order.id}`,
          cancel_url: `${back}?betaling=avbrutt&ordre=${order.id}`,
          client_reference_id: order.id,
          customer_email: user.email || undefined,
          metadata: { order_id: order.id },
          payment_intent_data: { metadata: { order_id: order.id } },
          locale: body.lang === 'en' ? 'en' : 'nb',
          // Fra Checkout Studio (Stripe-dashbordet), se docs/stripe-betaling.md. payment_method_collection
          // gjelder bare abonnement og er derfor utelatt.
          ui_mode: 'hosted_page',
          billing_address_collection: 'auto',
          phone_number_collection: { enabled: false },
          automatic_tax: { enabled: false },
          allow_promotion_codes: false,
          submit_type: 'auto',
          integration_identifier: 'hosted_web_0002',
          origin_context: 'web',
        }, `estate-order-${order.id}`)
      } catch (err) {
        await d.closeOrder(order.id, null, 'failed').catch(() => {})
        return fail('stripe_error', 502, `Stripe: ${(err as Error)?.message || 'ukjent feil'}`)
      }
      if (!session?.url || !session.id || !session.amount_total || !session.currency) {
        await d.closeOrder(order.id, null, 'failed').catch(() => {})
        return fail('stripe_error', 502, 'økten mangler url, id eller beløp')
      }
      const ok = await d.attachSession(order.id, { session_id: session.id, amount: session.amount_total, currency: session.currency.toLowerCase() })
      if (!ok) return fail('server_error', 500, 'kunne ikke koble økten til ordren')
      return d.json({ url: session.url, order_id: order.id })
    }

    if (body.action === 'confirm') {
      if (typeof body.order_id !== 'string' || !UUID.test(body.order_id)) return fail('bad_input', 400)
      const order = await d.getOrder(body.order_id)
      // En annen brukers ordre finnes ikke, sett herfra
      if (!order || order.user_id !== user.id) return fail('not_found', 404)
      if (order.status === 'completed') return d.json({ status: 'completed', estate_id: order.estate_id, source: order.source })
      if (order.status !== 'pending') return d.json({ status: order.status, source: order.source })
      if (!order.stripe_session_id) return d.json({ status: 'pending', source: order.source })
      if (!d.stripe) return fail('payment_unavailable', 503, 'STRIPE_SECRET_KEY mangler')
      let session: CheckoutSession
      try {
        session = await d.stripe.getCheckoutSession(order.stripe_session_id)
      } catch (err) {
        return fail('stripe_error', 502, `Stripe: ${(err as Error)?.message || 'ukjent feil'}`)
      }
      if (isPaid(session)) {
        const estateId = await d.completeOrder(order.id, session)
        return d.json({ status: 'completed', estate_id: estateId, source: order.source })
      }
      if (session.status === 'expired') {
        await d.closeOrder(order.id, session.id, 'expired')
        return d.json({ status: 'expired', source: order.source })
      }
      // Ikke betalt ennå (avbrutt, eller en betalingsmåte som bruker tid): ingenting endres
      return d.json({ status: 'pending', source: order.source })
    }

    return fail('bad_input', 400)
  } catch (err) {
    return fail('server_error', 500, `uventet feil: ${(err as Error)?.message || err}`)
  }
}
