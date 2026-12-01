// Det rene i betalingen for nye bo, uten Supabase (testes i test/lib/betaling/estateCheckout.test.js). Se estateCheckout.js.
// Liten med vilje: veiviseren og personvernsiden er offentlige og har budsjett for JavaScript, så de henter bare
// prisen og adressetolkningen herfra, og estateCheckout.js først når brukeren går til betaling.
import { isEn } from '../oversettelse/lang.js'

// Prisen som vises i appen, vilkårene og veiviseren (public/arveveiviser/ui.js). Prisen i Stripe (STRIPE_PRICE_ID)
// er den som gjelder; endres den, endres denne også.
export const ESTATE_PRICE_NOK = 1990
// «1 990 kr» / «NOK 1,990» uten format.js (Intl), som ellers ville kommet med i JavaScript-en for de offentlige sidene
const groups = (n, sep) => String(n).replace(/\B(?=(\d{3})+$)/g, sep)
export const estatePrice = () => (isEn() ? `NOK ${groups(ESTATE_PRICE_NOK, ',')}` : `${groups(ESTATE_PRICE_NOK, '\u00a0')}\u00a0kr`)

// Etter betalingen: Stripe-varselet kan komme noen sekunder etter at brukeren er tilbake. Spør til boet er opprettet,
// betalingen er utløpt/feilet, eller tiden er ute ({ status: 'pending' }).
export async function waitForOrder(confirm, orderId, { tries = 12, delayMs = 2000, sleep = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  let last = { status: 'pending' }
  for (let i = 0; i < tries; i++) {
    try {
      last = await confirm(orderId)
      if (last?.status !== 'pending') return last
    } catch (err) {
      if (err?.code === 'not_found' || err?.code === 'demo') return { status: 'failed', code: err.code }
      last = { status: 'pending', code: err?.code }
    }
    if (i < tries - 1) await sleep(delayMs)
  }
  return last
}

// ?betaling=fullfort|avbrutt&ordre=<id> i adressen Stripe sender brukeren tilbake til
export function checkoutReturn(search) {
  const p = new URLSearchParams(search || '')
  const status = p.get('betaling')
  const order = p.get('ordre')
  if (!['fullfort', 'avbrutt'].includes(status) || !order || !/^[0-9a-f-]{36}$/i.test(order)) return null
  return { status, order }
}
