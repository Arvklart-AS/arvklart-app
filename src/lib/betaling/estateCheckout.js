// Betaling for nye bo (Stripe Checkout, engangsbeløp per bo). Boet opprettes av serveren når Stripe har bekreftet
// betalingen (supabase/functions/estate-checkout og stripe-webhook, complete_estate_order() i databasen);
// appen kan ikke opprette bo selv. Bo som fantes før betalingen ble innført, er gratis. Demoen kan ikke kjøpe.
//
// Prisen i Stripe (STRIPE_PRICE_ID) er den som gjelder. ESTATE_PRICE_NOK (checkoutFlow.js) er bare teksten i appen,
// vilkårene og veiviseren, og må endres sammen med prisen i Stripe.
import { supabase } from '../supabase'
import { isEn, L } from '../oversettelse/lang'
import { waitForOrder } from './checkoutFlow'

// Som callEdgeFunction i itemAi.js, men uten AI-modulen: veiviseren er en offentlig side med budsjett for JavaScript
async function invoke(body) {
  const { data, error } = await supabase.functions.invoke('estate-checkout', { body })
  if (!error) return data
  let details = null
  try { details = await error.context?.json() } catch { /* ikke JSON */ }
  // Feilen i konsollen, så den kan feilsøkes (koden fra funksjonen, eller HTTP-status når funksjonen ikke svarte selv)
  console.error('estate-checkout:', error.context?.status, details || error.message)
  const err = new Error(details?.code || error.message)
  // 404: funksjonen er ikke satt opp (ikke deployet) – betaling er ikke tilgjengelig
  err.code = details?.code || (error.context?.status === 404 ? 'payment_unavailable' : undefined)
  throw err
}

export { ESTATE_PRICE_NOK, checkoutReturn, estatePrice } from './checkoutFlow'

// Starter betalingen og sender nettleseren til Stripes betalingsside. source: 'app' (Nytt bo) eller 'veiviser'.
// Gir { order_id, url } før nettleseren sendes videre; kaster med err.code ved feil.
// go(url, data) kan overstyres, f.eks. for å ta vare på noe med ordre-ID-en før nettleseren går videre.
// onBack: «Tilbake» fra Stripe-siden kan vise siden fra nettleserens hurtigbuffer, med knappen som «Går til betaling …»;
// onBack nullstiller den da.
export async function startEstateCheckout({ name, description, source = 'app' }, go = url => window.location.assign(url), onBack) {
  // Bo fra veiviseren får beskrivelsen de alltid har hatt
  if (description === undefined) description = source === 'veiviser' ? L('Opprettet fra arveveiviseren', 'Created from the inheritance guide') : ''
  const data = await invoke({ action: 'create', name, description, source, lang: isEn() ? 'en' : 'nb' })
  if (!data?.url || !data?.order_id) { const err = new Error('no_url'); err.code = 'stripe_error'; throw err }
  if (onBack) window.addEventListener('pageshow', e => { if (e.persisted) onBack() }, { once: true })
  go(data.url, data)
  return data
}

export const confirmEstateOrder = orderId => invoke({ action: 'confirm', order_id: orderId })
export const waitForEstate = (orderId, opts) => waitForOrder(confirmEstateOrder, orderId, opts)

export function checkoutErrorMessage(code) {
  switch (code) {
    case 'demo': return L('Dette er en demo. Du må opprette et arveoppgjør i Arvklart for å bruke denne funksjonen.', 'This is a demo. You need to create an estate settlement in Arvklart to use this feature.')
    case 'not_logged_in': return L('Du er ikke logget inn. Logg inn og prøv igjen.', 'You are not logged in. Log in and try again.')
    case 'payment_unavailable': return L('Betaling er ikke tilgjengelig akkurat nå. Prøv igjen senere.', 'Payment is not available right now. Please try again later.')
    case 'bad_input': return L('Sjekk navnet på boet (høyst 200 tegn) og beskrivelsen (høyst 500 tegn).', 'Check the estate name (at most 200 characters) and the description (at most 500 characters).')
    default: return L('Vi fikk ikke startet betalingen. Prøv igjen om litt. Du er ikke belastet.', 'We could not start the payment. Please try again shortly. You have not been charged.')
  }
}

// Teksten om hva som skjer etter betalingen, når boet ikke er klart (tiden gikk ut, utløpt eller feilet)
export function orderStatusMessage(result) {
  if (result?.status === 'expired') return L('Betalingen ble ikke fullført, og økten er utløpt. Ingen bo er opprettet, og du er ikke belastet.', 'The payment was not completed and the session has expired. No estate has been created, and you have not been charged.')
  if (result?.status === 'failed') return L('Betalingen gikk ikke gjennom. Ingen bo er opprettet.', 'The payment did not go through. No estate has been created.')
  return L('Vi har ikke fått bekreftet betalingen ennå. Boet dukker opp i listen så snart den er bekreftet. Har du betalt og ser det ikke innen noen minutter, skriv til admin@arvklart.no.', 'We have not received confirmation of the payment yet. The estate will appear in the list as soon as it is confirmed. If you have paid and do not see it within a few minutes, write to admin@arvklart.no.')
}

// Veiviseren, tilbake fra Stripe (eller senere, uten adressen fra Stripe): vent på boet serveren oppretter, og lagre
// resultatet der. Ligger her og ikke i GuidePage, så tekstene bare lastes når de trengs (budsjettet for /veiviser).
export async function finishWizardCheckout({ pending, ret, doSave, toast, navigate }) {
  const fromStripe = ret?.order === pending.orderId
  if (fromStripe && ret.status === 'avbrutt') {
    toast(L('Betalingen ble avbrutt. Ingen bo er opprettet, og du er ikke belastet. Svarene dine er tatt vare på.', 'The payment was cancelled. No estate has been created, and you have not been charged. Your answers are kept.'))
    return
  }
  // Uten adressen fra Stripe (fanen ble lukket): bare se om betalingen likevel gikk gjennom
  const result = await waitForEstate(pending.orderId, fromStripe ? undefined : { tries: 1 })
  if (result?.status !== 'completed' || !result.estate_id) {
    if (fromStripe) toast(orderStatusMessage(result), 'error')
    return
  }
  const saved = await doSave(result.estate_id, pending.request)
  if (!saved) {
    toast(L('Boet er opprettet, men resultatet ble ikke lagret der. Lagre på nytt, og velg boet.', 'The estate has been created, but the result was not saved there. Save again and choose the estate.'), 'error')
    return
  }
  toast(L('Betalingen er mottatt, boet er opprettet, og resultatet fra veiviseren er lagret ✓', 'Payment received, the estate has been created and the guide result saved ✓'))
  navigate(`/estate/${result.estate_id}/guide`)
}

