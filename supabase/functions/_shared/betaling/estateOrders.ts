// Ordrene for nye bo i databasen (service role), felles for estate-checkout og stripe-webhook.
import { adminClient } from '../http.ts'
import { paymentIntentId, type CheckoutSession } from './stripe.ts'

// Oppretter boet for en betalt ordre (én gang per ordre, se complete_estate_order()) og gir boets id
export async function completeOrder(orderId: string, session: CheckoutSession): Promise<string> {
  const { data, error } = await adminClient().rpc('complete_estate_order', {
    p_order: orderId, p_session_id: session.id, p_payment_intent: paymentIntentId(session),
    p_amount: session.amount_total, p_currency: session.currency,
  })
  if (error) throw new Error(error.message)
  return data as string
}

// Utløpt eller feilet betaling: bare en ordre som fortsatt venter (og med samme økt, når den er kjent)
export async function closeOrder(orderId: string, sessionId: string | null, status: 'expired' | 'failed'): Promise<void> {
  let q = adminClient().from('estate_orders').update({ status }).eq('id', orderId).eq('status', 'pending')
  if (sessionId) q = q.eq('stripe_session_id', sessionId)
  const { error } = await q
  if (error) throw new Error(error.message)
}
