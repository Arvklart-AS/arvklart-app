// stripe-webhook: Stripe varsler at en Checkout-økt er betalt, utløpt eller feilet.
// Avhengighetene sendes inn, så dette kan testes uten nettverk (test/functions/betaling/stripeWebhook.test.js).
//
// Regler:
//  - Bare varsler med gyldig signatur (STRIPE_WEBHOOK_SECRET) godtas; uten hemmeligheten avvises alt.
//  - Betalt økt → complete_estate_order() oppretter boet (én gang per ordre, også om varselet kommer flere ganger
//    eller appen allerede har gjort det via «confirm»).
//  - Varsler som ikke gjelder et bo (ingen ordre-ID), og feil som ikke går over av seg selv (ukjent ordre,
//    feil beløp, demokonto), logges og besvares med 200, så Stripe ikke prøver igjen i tre døgn.
//    Andre feil gir 500, og Stripe sender varselet på nytt.
import type { CheckoutSession } from './stripe.ts'

export type WebhookDeps = {
  json: (body: unknown, status?: number) => Response
  secret?: string | null
  verify: (payload: string, header: string | null, secret: string) => Promise<boolean>
  completeOrder: (orderId: string, session: CheckoutSession) => Promise<string>
  closeOrder: (orderId: string, sessionId: string | null, status: 'expired' | 'failed') => Promise<void>
  log?: (line: string) => void
}

const PERMANENT = ['order_not_found', 'session_mismatch', 'amount_mismatch', 'demo_user']
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function handleStripeWebhook(req: Request, d: WebhookDeps): Promise<Response> {
  if (req.method !== 'POST') return d.json({ error: 'Bruk POST' }, 405)
  const log = (line: string) => d.log?.(`stripe-webhook: ${line}`)
  if (!d.secret) { log('STRIPE_WEBHOOK_SECRET mangler; varselet er avvist'); return d.json({ error: 'not_configured' }, 503) }
  const payload = await req.text()
  if (!(await d.verify(payload, req.headers.get('Stripe-Signature'), d.secret))) return d.json({ error: 'bad_signature' }, 400)

  let event: { id?: string; type?: string; data?: { object?: CheckoutSession } }
  try { event = JSON.parse(payload) } catch { return d.json({ error: 'bad_payload' }, 400) }
  const session = event.data?.object
  // Bare økter fra estate-checkout har ordre-ID (en UUID); andre salg i samme Stripe-konto hoppes over
  const ref = session?.client_reference_id || session?.metadata?.order_id || null
  const orderId = ref && UUID.test(ref) ? ref : null

  try {
    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded': {
        if (!session || !orderId) return d.json({ received: true, ignored: 'no_order' })
        // Betalingsmåter som bruker tid, gir «completed» med unpaid først og async_payment_succeeded senere
        if (session.payment_status !== 'paid') return d.json({ received: true, pending: true })
        const estateId = await d.completeOrder(orderId, session)
        log(`ordre ${orderId} er betalt; bo ${estateId}`)
        return d.json({ received: true })
      }
      case 'checkout.session.expired':
        if (orderId && session) await d.closeOrder(orderId, session.id, 'expired')
        return d.json({ received: true })
      case 'checkout.session.async_payment_failed':
        if (orderId && session) await d.closeOrder(orderId, session.id, 'failed')
        return d.json({ received: true })
      default:
        return d.json({ received: true, ignored: event.type ?? 'unknown' })
    }
  } catch (err) {
    const msg = (err as Error)?.message || String(err)
    const permanent = PERMANENT.find(code => msg.includes(code))
    if (permanent) {
      // Må følges opp for hånd (f.eks. refusjon i Stripe ved feil beløp)
      log(`ordre ${orderId}, varsel ${event.id}: ${permanent} – FØLG OPP`)
      return d.json({ received: true, error: permanent })
    }
    log(`ordre ${orderId}, varsel ${event.id}: ${msg}; Stripe prøver igjen`)
    return d.json({ error: 'retry' }, 500)
  }
}
