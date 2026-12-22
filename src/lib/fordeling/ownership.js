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

// Relasjonene på listen for ektefelle, registrert partner og samboer (lagres alltid på norsk). Fra 20261226120000
// skilles ektefelle/registrert partner (arveloven §§ 113–114) fra samboer (husstandsfellesskapsloven § 2). Den eldre
// verdien «Ektefelle / Partner» (også fra veiviseren) står uendret og betyr «ikke avklart»: administrator bes velge.
export const SPOUSE = 'Ektefelle / registrert partner'
export const COHABITANT = 'Samboer'
export const SPOUSE_UNCLEAR = 'Ektefelle / Partner'
export const SPOUSE_RELATIONSHIPS = [SPOUSE, COHABITANT, SPOUSE_UNCLEAR]
// 'spouse' | 'cohabitant' | 'unclear' | null
export const spouseKind = relationship => relationship === SPOUSE ? 'spouse' : relationship === COHABITANT ? 'cohabitant'
  : relationship === SPOUSE_UNCLEAR ? 'unclear' : null
export const isSpouseRelationship = relationship => spouseKind(relationship) !== null
// Felles art for flere personer: samme art for alle, ellers 'unclear'
export const commonSpouseKind = (relationships = []) => {
  const kinds = [...new Set(relationships.map(spouseKind).filter(Boolean))]
  return kinds.length === 1 ? kinds[0] : 'unclear'
}
// Felles art for radene i oversikten/protokollen (distributionSummary: spouseKind per rad), bare ektefellens rett
export const spouseKindOf = (rows = []) => {
  const kinds = [...new Set(rows.filter(r => r.spouse).map(r => r.spouseKind || 'unclear'))]
  return kinds.length === 1 ? kinds[0] : 'unclear'
}
// «ektefelle», «samboer» eller «ektefelle eller samboer»
export const spouseRole = kind => kind === 'spouse' ? L('ektefelle', 'spouse') : kind === 'cohabitant' ? L('samboer', 'cohabitant')
  : L('ektefelle eller samboer', 'spouse or cohabitant')
// Lovgrunnlaget som nevnes ved retten til å overta
export const spouseLaw = kind => kind === 'spouse' ? L('arveloven §§ 113–114', 'Inheritance Act sections 113–114')
  : kind === 'cohabitant' ? L('husstandsfellesskapsloven § 2', 'Joint Household Act section 2')
    : L('arveloven §§ 113–114 eller husstandsfellesskapsloven § 2', 'Inheritance Act sections 113–114 or Joint Household Act section 2')
export const isSpouseClaim = c => c?.kind === 'spouse_right'
// Hvem på listen ektefellens rett kan registreres for: ektefelle, registrert partner eller samboer som kan få gjenstander
export const spouseHeirs = (heirs = []) => heirs.filter(h => isSpouseRelationship(h.relationship) && h.receives_items !== false)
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
  const party = claimant(c, heirs)
  const who = party?.name || L('noen', 'someone')
  if (isNotEstate(item)) return L(`Tilhører ${who}, ikke boet`, `Belongs to ${who}, not the estate`)
  if (isDisputed(item) && isSpouseClaim(c)) {
    const role = spouseRole(spouseKind(party?.heir?.relationship) || 'unclear')
    return L(`På vent: ${who} (${role}) vil overta den`, `On hold: ${who} (${role}) wants to take it over`)
  }
  if (isDisputed(item)) return L(`På vent: ${who} gjør krav på den`, `On hold: ${who} claims it`)
  return null
}

// «ektefellen», «samboeren» eller «ektefellen eller samboeren»
export const spouseDefinite = kind => kind === 'spouse' ? L('ektefellen', 'the spouse') : kind === 'cohabitant' ? L('samboeren', 'the cohabitant')
  : L('ektefellen eller samboeren', 'the spouse or cohabitant')

// sk: spouseKind for personen kravet gjelder (bare ved ektefellens rett)
export const outcomeLabel = (o, kind, sk = 'unclear') => o === 'accepted'
  ? (kind === 'spouse_right'
    ? L(`${spouseDefinite(sk)} overtar gjenstanden, og den regnes med i vedkommendes sum`, `${spouseDefinite(sk)} takes over the item, and it counts towards their total`)
    : L('kravet godtas: gjenstanden hører ikke til boet', 'the claim is accepted: the item is not part of the estate'))
  : (kind === 'spouse_right'
    ? L(`${spouseDefinite(sk)} overtar den ikke: gjenstanden fordeles som før`, `${spouseDefinite(sk)} does not take it over: the item is distributed as before`)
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

// Forklaringen ved ektefellens rett, etter hvem som vil overta (spouseKind): ektefelle eller registrert partner
// (arveloven §§ 113–115), samboer (husstandsfellesskapsloven §§ 1–2, med arveloven §§ 106, 107 og 115 tilsvarende) eller
// ikke avklart (begge). Uten art gjelder 'unclear'.
const SPOUSE_TEXT = {
  spouse: ['En gjenlevende ektefelle eller registrert partner kan ha rett til å overta innbo fra den felles boligen (arveloven § 113 ved felleseie, med mindre det er åpenbart urimelig; § 114 ved særeie, med mindre særlige grunner taler mot).',
    'A surviving spouse or registered partner may have the right to take over household contents from the shared home (Norwegian Inheritance Act section 113 for community property, unless clearly unreasonable; section 114 for separate property, unless special reasons speak against it).'],
  cohabitant: ['En gjenlevende samboer kan, når særlige grunner taler for det, få rett til å overta vanlig innbo fra den felles boligen (husstandsfellesskapsloven § 2). Det gjelder samboere som har bodd sammen i minst to år, eller som har, har hatt eller venter barn sammen (§ 1).',
    'A surviving cohabitant may, when special reasons speak for it, get the right to take over ordinary household contents from the shared home (Joint Household Act section 2). This applies to cohabitants who have lived together for at least two years, or who have, have had or are expecting children together (section 1).'],
  unclear: ['En gjenlevende ektefelle kan ha rett til å overta innbo fra den felles boligen (arveloven § 113 ved felleseie, med mindre det er åpenbart urimelig; § 114 ved særeie, med mindre særlige grunner taler mot). For samboere gjelder husstandsfellesskapsloven § 2, og da må særlige grunner tale for det. Listen sier ikke om personen er ektefelle eller samboer.',
    'A surviving spouse may have the right to take over household contents from the shared home (Norwegian Inheritance Act section 113 for community property, unless clearly unreasonable; section 114 for separate property, unless special reasons speak against it). For cohabitants, the Joint Household Act section 2 applies, and special reasons must speak for it. The list does not say whether the person is a spouse or a cohabitant.'],
}
export const spouseDisclaimer = (kind = 'unclear') => {
  const [no, en] = SPOUSE_TEXT[kind] || SPOUSE_TEXT.unclear
  return L(`Registrert av familien. ${no} Den som overtar, gjør det mot oppgjør, så verdien regnes med i vedkommendes del. Arvklart vurderer ikke om vilkårene er oppfylt. Er dere usikre eller uenige, kan det være lurt å få juridisk råd.`,
    `Registered by the family. ${en} Whoever takes it over does so against settlement, so the value counts towards their share. Arvklart does not assess whether the conditions are met. If you are unsure or disagree, it may be wise to get legal advice.`)
}
