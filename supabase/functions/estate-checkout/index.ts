// Betaling for et nytt bo (Stripe Checkout). Reglene står i _shared/betaling/estateCheckout.ts.
// Krever innlogget bruker (deployes uten --no-verify-jwt, og brukeren sjekkes i tillegg med getUser).
//
// Hemmeligheter (supabase secrets set …):
//   STRIPE_SECRET_KEY  – hemmelig nøkkel fra Stripe (sk_test_… i testmodus, sk_live_… når det går live)
//   STRIPE_PRICE_ID    – engangsprisen for ett bo (price_…), laget i Stripe-dashbordet
//   CHECKOUT_ORIGINS   – adressene brukeren kan sendes tilbake til, kommaseparert. Standard https://www.arvklart.no.
//                        Stjerne for forhåndsvisningene, f.eks. https://www.arvklart.no,https://arvklart-*.vercel.app
import { adminClient, getUser, isDemoUser, json, preflight } from '../_shared/http.ts'
import { handleEstateCheckout, type Order } from '../_shared/betaling/estateCheckout.ts'
import { stripeClient } from '../_shared/betaling/stripe.ts'
import { closeOrder, completeOrder } from '../_shared/betaling/estateOrders.ts'

const secretKey = Deno.env.get('STRIPE_SECRET_KEY')
const origins = (Deno.env.get('CHECKOUT_ORIGINS') || 'https://www.arvklart.no').split(',')

Deno.serve(req => handleEstateCheckout(req, {
  preflight,
  json,
  getUser,
  isDemo: isDemoUser,
  priceId: Deno.env.get('STRIPE_PRICE_ID'),
  allowedOrigins: origins,
  stripe: secretKey ? stripeClient(secretKey) : null,
  createOrder: async o => {
    const { data, error } = await adminClient().from('estate_orders').insert(o).select('id').single()
    return error ? null : data
  },
  attachSession: async (orderId, s) => {
    const { error } = await adminClient().from('estate_orders')
      .update({ stripe_session_id: s.session_id, amount: s.amount, currency: s.currency })
      .eq('id', orderId).eq('status', 'pending')
    return !error
  },
  getOrder: async id => {
    const { data } = await adminClient().from('estate_orders')
      .select('id, user_id, status, source, stripe_session_id, estate_id').eq('id', id).maybeSingle()
    return (data as Order) ?? null
  },
  completeOrder,
  closeOrder,
  log: line => console.error(line),
}))
