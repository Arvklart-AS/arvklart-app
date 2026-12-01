// Varsler fra Stripe om betalingen for nye bo. Reglene står i _shared/betaling/stripeWebhook.ts.
// Stripe sender ingen brukerøkt: deployes med --no-verify-jwt, og signaturen sjekkes i stedet.
//
// Hemmelighet (supabase secrets set …):
//   STRIPE_WEBHOOK_SECRET – signeringshemmeligheten (whsec_…) til webhooken i Stripe-dashbordet, som peker til
//                           https://<prosjekt>.supabase.co/functions/v1/stripe-webhook med hendelsene
//                           checkout.session.completed, checkout.session.async_payment_succeeded,
//                           checkout.session.async_payment_failed og checkout.session.expired
import { json } from '../_shared/http.ts'
import { handleStripeWebhook } from '../_shared/betaling/stripeWebhook.ts'
import { verifyStripeSignature } from '../_shared/betaling/stripe.ts'
import { closeOrder, completeOrder } from '../_shared/betaling/estateOrders.ts'

Deno.serve(req => handleStripeWebhook(req, {
  json,
  secret: Deno.env.get('STRIPE_WEBHOOK_SECRET'),
  verify: (payload, header, secret) => verifyStripeSignature(payload, header, secret),
  completeOrder,
  closeOrder,
  log: line => console.error(line),
}))
