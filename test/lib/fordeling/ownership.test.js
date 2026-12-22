// Omstridt eierskap (src/lib/fordeling/ownership.js): tilstand, hvem som gjør krav, tekst og hvem som kan hva
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isDisputed, isNotEstate, hasClaim, activeClaim, claimant, claimText, claimRights, canBeConfirmed, outcomeLabel, ownershipDisclaimer, spouseHeirs, isSpouseClaim, spouseDisclaimer } from '../../../src/lib/fordeling/ownership.js'
import { inPlay, isOutOfPlay } from '../../../src/lib/fordeling/bequest.js'

const heirs = [
  { id: 'J', name: 'Jo', user_id: 'jo', must_approve: true },
  { id: 'K', name: 'Kim', user_id: 'kim', must_approve: true },
  { id: 'L', name: 'Liv', user_id: 'liv', must_approve: true },
  { id: 'O', name: 'Ola', user_id: 'ola', must_approve: false },
  { id: 'M', name: 'Mia', user_id: null, must_approve: true },
]
const open = { id: 'c1', item_id: 'i1', claimant_heir_id: 'K', reason: 'Mor ga meg den', status: 'open', created_by: 'kim' }

test('tilstanden: på vent og hører ikke til boet er begge utenfor fordelingen', () => {
  assert.equal(isDisputed({ ownership_status: 'disputed' }), true)
  assert.equal(isNotEstate({ ownership_status: 'not_estate' }), true)
  assert.equal(hasClaim({ ownership_status: null }), false)
  for (const s of ['disputed', 'not_estate']) {
    assert.equal(isOutOfPlay({ ownership_status: s }), true)
    assert.equal(inPlay({ ownership_status: s }), false)
  }
  assert.equal(inPlay({ status: 'active', ownership_status: null }), true)
})

test('det aktive kravet: fra listen over krav, eller fra gjenstanden i et øyeblikksbilde', () => {
  const item = { id: 'i1', ownership_status: 'disputed' }
  const old = { ...open, id: 'c0', status: 'rejected' }
  assert.equal(activeClaim(item, [old, open]), open)
  assert.equal(activeClaim({ id: 'i1', ownership_status: null }, [open]), null)
  const snap = activeClaim({ id: 'i2', ownership_status: 'not_estate', claim_id: 'c9', claimant_name: 'Naboen', claim_reason: 'Lånt' })
  assert.deepEqual([snap.id, snap.claimant_name, snap.reason, snap.status], ['c9', 'Naboen', 'Lånt', 'accepted'])
})

test('hvem som gjør krav, og teksten i listen', () => {
  assert.deepEqual(claimant(open, heirs), { name: 'Kim', heir: heirs[1], outside: false })
  assert.deepEqual(claimant({ claimant_name: 'Naboen Per' }, heirs), { name: 'Naboen Per', heir: null, outside: true })
  assert.equal(claimant({ claimant_heir_id: 'X' }, heirs).name, 'person som er fjernet fra listen')
  assert.equal(claimText({ id: 'i1', ownership_status: 'disputed' }, [open], heirs), 'På vent: Kim gjør krav på den')
  assert.equal(claimText({ id: 'i1', ownership_status: 'not_estate' }, [{ ...open, status: 'accepted' }], heirs), 'Tilhører Kim, ikke boet')
  assert.equal(claimText({ id: 'i1', ownership_status: null }, [], heirs), null)
  assert.match(outcomeLabel('accepted'), /hører ikke til boet/)
  assert.match(outcomeLabel('rejected'), /fordeles som før/)
  assert.match(ownershipDisclaimer(), /vurderer ikke hvem som eier/)
})

test('den som meldte kravet eller administrator foreslår; den som meldte eller den det gjelder, trekker', () => {
  assert.deepEqual(claimRights(open, { userId: 'kim', heirs }), { propose: true, confirm: false, withdraw: true, confirmBlocked: 'none' })
  assert.equal(claimRights(open, { userId: 'jo', isAdmin: true, heirs }).propose, true)
  assert.equal(claimRights(open, { userId: 'jo', isAdmin: true, heirs }).withdraw, false)
  assert.equal(claimRights(open, { userId: 'liv', heirs }).propose, false)
  // Meldt av Liv på vegne av Kim: Kim kan trekke det, men ikke foreslå
  const forKim = { ...open, created_by: 'liv' }
  assert.deepEqual([claimRights(forKim, { userId: 'kim', heirs }).propose, claimRights(forKim, { userId: 'kim', heirs }).withdraw], [false, true])
  // Demo og avklarte krav: ingenting
  assert.deepEqual(claimRights(open, { userId: 'kim', heirs, isDemo: true }), { propose: false, confirm: false, withdraw: false, confirmBlocked: null })
  assert.equal(claimRights({ ...open, status: 'accepted' }, { userId: 'kim', heirs }).withdraw, false)
})

test('bare en annen beslutningstaker bekrefter: ikke den som foreslo, ikke den som gjør krav, ikke en rådgiver', () => {
  const proposed = { ...open, proposed_outcome: 'accepted', proposed_by: 'jo' }
  assert.equal(claimRights(proposed, { userId: 'liv', heirs }).confirm, true)
  assert.equal(claimRights(proposed, { userId: 'jo', isAdmin: true, heirs }).confirmBlocked, 'proposer')
  assert.equal(claimRights(proposed, { userId: 'kim', heirs }).confirmBlocked, 'claimant')
  assert.equal(claimRights(proposed, { userId: 'ola', heirs }).confirmBlocked, 'not_decider')
  assert.equal(canBeConfirmed(proposed, heirs), true)
  // Bare Jo og Kim har konto som beslutningstakere: Jo foreslo, Kim gjør krav – ingen kan bekrefte digitalt
  assert.equal(canBeConfirmed(proposed, heirs.filter(h => h.id !== 'L')), false)
  assert.equal(canBeConfirmed(open, []), true)
})

test('ektefellens rett: bare ektefelle/partner som kan få gjenstander; et godtatt krav er en tildeling, ikke et aktivt krav', () => {
  const list = [...heirs, { id: 'S', name: 'Siv', user_id: 'siv', must_approve: true, relationship: 'Ektefelle / Partner' },
    { id: 'T', name: 'Tor', user_id: null, relationship: 'Ektefelle / Partner', receives_items: false }]
  assert.deepEqual(spouseHeirs(list).map(h => h.id), ['S'])
  const spouse = { id: 's1', item_id: 'i1', claimant_heir_id: 'S', reason: 'Innbo i felles bolig', status: 'open', kind: 'spouse_right', created_by: 'kim' }
  assert.equal(isSpouseClaim(spouse), true)
  assert.equal(claimText({ id: 'i1', ownership_status: 'disputed' }, [spouse], list), 'På vent: Siv (ektefelle eller samboer) vil overta den', 'den eldre verdien er ikke avklart')
  // Etter bekreftelsen er gjenstanden tildelt, og det godtatte kravet er bare historikk
  const done = { ...spouse, status: 'accepted' }
  const later = { id: 'o1', item_id: 'i1', claimant_name: 'Naboen', reason: 'Lånt', status: 'open' }
  assert.equal(activeClaim({ id: 'i1', ownership_status: 'disputed' }, [done, later]), later)
  assert.match(outcomeLabel('accepted', 'spouse_right'), /ektefellen eller samboeren overtar gjenstanden, og den regnes med i vedkommendes sum/)
  assert.match(outcomeLabel('accepted', 'spouse_right', 'cohabitant'), /^samboeren overtar gjenstanden/)
  assert.match(outcomeLabel('rejected', 'spouse_right'), /fordeles som før/)
  // Ektefellen gjør krav og kan ikke bekrefte selv
  assert.equal(claimRights({ ...spouse, proposed_outcome: 'accepted', proposed_by: 'kim' }, { userId: 'siv', heirs: list }).confirmBlocked, 'claimant')
  // Fra et øyeblikksbilde
  assert.equal(activeClaim({ id: 'i2', ownership_status: 'disputed', claimant_heir_id: 'S', claim_kind: 'spouse_right' }).kind, 'spouse_right')
  assert.match(spouseDisclaimer(), /§ 113.*åpenbart urimelig.*§ 114.*husstandsfellesskapsloven § 2.*vurderer ikke/)
})

// Ektefelle og samboer skilles (20261226120000)
import { spouseKind, isSpouseRelationship, commonSpouseKind, spouseRole, spouseLaw, spouseKindOf, SPOUSE, COHABITANT, SPOUSE_UNCLEAR } from '../../../src/lib/fordeling/ownership.js'

test('ektefelle, samboer og den eldre verdien som ikke er avklart', () => {
  assert.equal(spouseKind(SPOUSE), 'spouse')
  assert.equal(spouseKind(COHABITANT), 'cohabitant')
  assert.equal(spouseKind(SPOUSE_UNCLEAR), 'unclear')
  assert.equal(spouseKind('Barn'), null)
  assert.equal(isSpouseRelationship('Samboer'), true)
  assert.equal(isSpouseRelationship('Søsken'), false)
  assert.equal(commonSpouseKind([SPOUSE]), 'spouse')
  assert.equal(commonSpouseKind([SPOUSE, COHABITANT]), 'unclear')
  assert.equal(commonSpouseKind([]), 'unclear')
  assert.equal(spouseRole('cohabitant'), 'samboer')
  assert.equal(spouseLaw('spouse'), 'arveloven §§ 113–114')
  assert.equal(spouseLaw('cohabitant'), 'husstandsfellesskapsloven § 2')
  assert.equal(spouseKindOf([{ spouse: true, spouseKind: 'cohabitant' }, { spouse: false }]), 'cohabitant')
  assert.equal(spouseKindOf([{ spouse: true, spouseKind: 'cohabitant' }, { spouse: true, spouseKind: 'spouse' }]), 'unclear')
  const list = [{ id: 'S', name: 'Siv', relationship: SPOUSE }, { id: 'V', name: 'Vera', relationship: COHABITANT },
    { id: 'U', name: 'Ulf', relationship: SPOUSE_UNCLEAR }, { id: 'B', name: 'Bo', relationship: 'Barn' }]
  assert.deepEqual(spouseHeirs(list).map(h => h.id), ['S', 'V', 'U'])
  const on = id => claimText({ id: 'i1', ownership_status: 'disputed' }, [{ id: 'c', item_id: 'i1', claimant_heir_id: id, status: 'open', kind: 'spouse_right' }], list)
  assert.equal(on('V'), 'På vent: Vera (samboer) vil overta den')
  assert.equal(on('S'), 'På vent: Siv (ektefelle) vil overta den')
  assert.equal(on('U'), 'På vent: Ulf (ektefelle eller samboer) vil overta den')
})

test('forklaringen nevner riktig lov for ektefelle og for samboer', () => {
  assert.match(spouseDisclaimer('spouse'), /§ 113.*åpenbart urimelig.*§ 114.*særlige grunner taler mot/)
  assert.doesNotMatch(spouseDisclaimer('spouse'), /husstandsfellesskapsloven/)
  assert.match(spouseDisclaimer('cohabitant'), /særlige grunner taler for det.*husstandsfellesskapsloven § 2.*minst to år.*barn sammen/)
  assert.doesNotMatch(spouseDisclaimer('cohabitant'), /§ 113/)
  assert.match(spouseDisclaimer('unclear'), /§ 113.*husstandsfellesskapsloven § 2.*sier ikke om personen er ektefelle eller samboer/)
  assert.equal(spouseDisclaimer(), spouseDisclaimer('unclear'))
  for (const k of ['spouse', 'cohabitant', 'unclear']) assert.match(spouseDisclaimer(k), /vurderer ikke om vilkårene er oppfylt/)
})
