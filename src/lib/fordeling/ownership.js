// Omstridt eierskap (ownership_claims og items.ownership_status, 20261223120000_omstridt_eierskap.sql).
// Noen sier at gjenstanden ikke hører til boet («mor ga meg den», «den er lånt»). Mens kravet er åpent, står
// gjenstanden på vent ('disputed'); godtas kravet, hører den ikke til boet ('not_estate'). Avklaringen foreslås av
// den som meldte kravet eller administrator, og gjelder først når en annen beslutningstaker bekrefter den.
// Arvklart vurderer ikke hvem som eier gjenstanden. Ren logikk uten Supabase (testes med node --test).
//
// Ektefellens rett (kind 'spouse_right', 20261224120000_ektefellens_rett.sql): ektefellen eller partneren på listen
// vil overta gjenstanden (arveloven §§ 113–114). Den står på vent som andre krav; godtas kravet, tildeles den
// ektefellen og regnes med i ektefellens sum. Arvklart vurderer ikke om vilkårene er oppfylt.
import { L } from '../oversettelse/lang.js'

export const isDisputed = item => item?.ownership_status === 'disputed'
export const isNotEstate = item => item?.ownership_status === 'not_estate'
export const hasClaim = item => !!item?.ownership_status

// Relasjonen på listen for ektefelle, partner og samboer (lagres alltid på norsk, også fra veiviseren)
export const SPOUSE_RELATIONSHIP = 'Ektefelle / Partner'
export const isSpouseClaim = c => c?.kind === 'spouse_right'
// Hvem på listen ektefellens rett kan registreres for: ektefelle/partner som kan få gjenstander
export const spouseHeirs = (heirs = []) => heirs.filter(h => h.relationship === SPOUSE_RELATIONSHIP && h.receives_items !== false)
// Aktivt krav: åpent, eller godtatt eierskapskrav (et godtatt krav fra ektefellen er en tildeling, ikke et merke)
const isActive = c => c.status === 'open' || (c.status === 'accepted' && !isSpouseClaim(c))

// Det aktive kravet på gjenstanden (åpent eller godtatt). Fra et øyeblikksbilde står kravet på gjenstanden selv
// (distribution_state: claim_id, claimant_heir_id, claimant_name, claim_reason).
export function activeClaim(item, claims = []) {
  if (!hasClaim(item)) return null
  const c = claims.find(x => x.item_id === item.id && isActive(x))
  if (c) return c
  if (!item.claim_id && !item.claimant_heir_id && !item.claimant_name) return null
  return { id: item.claim_id || null, item_id: item.id, claimant_heir_id: item.claimant_heir_id || null,
    claimant_name: item.claimant_name || null, reason: item.claim_reason || '', status: isNotEstate(item) ? 'accepted' : 'open',
    kind: item.claim_kind || 'ownership' }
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
  if (isDisputed(item) && isSpouseClaim(c)) return L(`På vent: ${who} (ektefelle) vil overta den`, `On hold: ${who} (spouse) wants to take it over`)
  if (isDisputed(item)) return L(`På vent: ${who} gjør krav på den`, `On hold: ${who} claims it`)
  return null
}

export const outcomeLabel = (o, kind) => o === 'accepted'
  ? (kind === 'spouse_right'
    ? L('ektefellen overtar gjenstanden, og den regnes med i ektefellens sum', 'the spouse takes over the item, and it counts towards the spouse\'s total')
    : L('kravet godtas: gjenstanden hører ikke til boet', 'the claim is accepted: the item is not part of the estate'))
  : (kind === 'spouse_right'
    ? L('ektefellen overtar den ikke: gjenstanden fordeles som før', 'the spouse does not take it over: the item is distributed as before')
    : L('kravet avvises: gjenstanden fordeles som før', 'the claim is rejected: the item is distributed as before'))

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

// Forklaringen ved ektefellens rett (§§ 113–115, husstandsfellesskapsloven § 2)
export const spouseDisclaimer = () => L(
  'Registrert av familien. En gjenlevende ektefelle kan ha rett til å overta innbo fra den felles boligen (arveloven § 113 ved felleseie, med mindre det er åpenbart urimelig; § 114 ved særeie, med mindre særlige grunner taler mot). For samboere gjelder husstandsfellesskapsloven § 2. Ektefellen overtar mot oppgjør, så verdien regnes med i ektefellens del. Arvklart vurderer ikke om vilkårene er oppfylt. Er dere usikre eller uenige, kan det være lurt å få juridisk råd.',
  'Registered by the family. A surviving spouse may have the right to take over household contents from the shared home (Norwegian Inheritance Act section 113 for community property, unless clearly unreasonable; section 114 for separate property, unless special reasons speak against it). For cohabitants, the Joint Household Act section 2 applies. The spouse takes over against settlement, so the value counts towards the spouse\'s share. Arvklart does not assess whether the conditions are met. If you are unsure or disagree, it may be wise to get legal advice.')
