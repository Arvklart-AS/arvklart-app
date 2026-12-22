// Omstridt eierskap (ownership_claims og items.ownership_status, 20261223120000_omstridt_eierskap.sql).
// Noen sier at gjenstanden ikke hører til boet («mor ga meg den», «den er lånt»). Mens kravet er åpent, står
// gjenstanden på vent ('disputed'); godtas kravet, hører den ikke til boet ('not_estate'). Avklaringen foreslås av
// den som meldte kravet eller administrator, og gjelder først når en annen beslutningstaker bekrefter den.
// Arvklart vurderer ikke hvem som eier gjenstanden. Ren logikk uten Supabase (testes med node --test).
import { L } from '../oversettelse/lang.js'

export const isDisputed = item => item?.ownership_status === 'disputed'
export const isNotEstate = item => item?.ownership_status === 'not_estate'
export const hasClaim = item => !!item?.ownership_status

// Det aktive kravet på gjenstanden (åpent eller godtatt). Fra et øyeblikksbilde står kravet på gjenstanden selv
// (distribution_state: claim_id, claimant_heir_id, claimant_name, claim_reason).
export function activeClaim(item, claims = []) {
  if (!hasClaim(item)) return null
  const c = claims.find(x => x.item_id === item.id && (x.status === 'open' || x.status === 'accepted'))
  if (c) return c
  if (!item.claim_id && !item.claimant_heir_id && !item.claimant_name) return null
  return { id: item.claim_id || null, item_id: item.id, claimant_heir_id: item.claimant_heir_id || null,
    claimant_name: item.claimant_name || null, reason: item.claim_reason || '', status: isNotEstate(item) ? 'accepted' : 'open' }
}

// { name, heir, outside }: hvem som gjør krav på gjenstanden
export function claimant(claim, heirs = []) {
  if (!claim) return null
  if (claim.claimant_heir_id) {
    const heir = heirs.find(h => h.id === claim.claimant_heir_id) || null
    return { name: heir?.name || L('person som er fjernet fra listen', 'person removed from the list'), heir, outside: false }
  }
  return { name: claim.claimant_name || L('ukjent', 'unknown'), heir: null, outside: true }
}

// «Kim gjør krav på den» / «Tilhører Kim, ikke boet»
export function claimText(item, claims = [], heirs = []) {
  const c = activeClaim(item, claims)
  const who = claimant(c, heirs)?.name || L('noen', 'someone')
  if (isNotEstate(item)) return L(`Tilhører ${who}, ikke boet`, `Belongs to ${who}, not the estate`)
  if (isDisputed(item)) return L(`På vent: ${who} gjør krav på den`, `On hold: ${who} claims it`)
  return null
}

export const outcomeLabel = o => o === 'accepted'
  ? L('kravet godtas: gjenstanden hører ikke til boet', 'the claim is accepted: the item is not part of the estate')
  : L('kravet avvises: gjenstanden fordeles som før', 'the claim is rejected: the item is distributed as before')

// Brukerens forhold til kravet. userId: innlogget konto; heirs: personene på listen (med user_id og must_approve).
const claimantUser = (claim, heirs) => claim?.claimant_heir_id ? heirs.find(h => h.id === claim.claimant_heir_id)?.user_id || null : null
export const isDecider = (userId, heirs = []) => !!userId && heirs.some(h => h.user_id === userId && h.must_approve)

export function claimRights(claim, { userId, isAdmin = false, isDemo = false, heirs = [] } = {}) {
  const none = { propose: false, confirm: false, withdraw: false, confirmBlocked: null }
  if (!claim || claim.status !== 'open' || isDemo || !userId) return none
  const mine = claim.created_by === userId
  const about = claimantUser(claim, heirs) === userId
  const propose = mine || isAdmin
  const withdraw = mine || about
  let confirmBlocked = null
  if (!claim.proposed_outcome) confirmBlocked = 'none'
  else if (!isDecider(userId, heirs)) confirmBlocked = 'not_decider'
  else if (claim.proposed_by === userId) confirmBlocked = 'proposer'
  else if (about) confirmBlocked = 'claimant'
  return { propose, confirm: confirmBlocked === null, withdraw, confirmBlocked }
}

// Finnes det noen som kan bekrefte forslaget? En beslutningstaker med konto som verken foreslo det eller gjør krav.
export function canBeConfirmed(claim, heirs = []) {
  if (!claim?.proposed_outcome) return true
  const about = claimantUser(claim, heirs)
  return heirs.some(h => h.must_approve && h.user_id && h.user_id !== claim.proposed_by && h.user_id !== about)
}

// Forklaringen ved omstridte gjenstander i fordelingen og protokollen
export const ownershipDisclaimer = () => L(
  'Registrert av familien. Arvklart vurderer ikke hvem som eier gjenstanden. Gjenstander noen gjør krav på, fordeles ikke før kravet er avklart, og gjenstander som ikke hører til boet, regnes ikke med i summen per person. Er dere uenige, kan det være lurt å få juridisk råd eller mekling.',
  'Registered by the family. Arvklart does not assess who owns the item. Items someone claims are not distributed until the claim is settled, and items that are not part of the estate are not counted in the totals per person. If you disagree, it may be wise to get legal advice or mediation.')
