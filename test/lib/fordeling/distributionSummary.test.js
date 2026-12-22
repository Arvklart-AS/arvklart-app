// Oversikten over fordelingen (src/lib/fordeling/distributionSummary.js): per person på listen, ikke per konto
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { summarizeDistribution, diffText, snapshotInput, assignmentNotes, noteText } from '../../../src/lib/fordeling/distributionSummary.js'

const members = [{ user_id: 'k', profiles: { display_name: 'Kari', email: 'k@x' } }, { user_id: 'l', profiles: { display_name: 'Lars', email: 'l@x' } },
  { user_id: 'adm', profiles: { display_name: 'Admin uten arv', email: 'adm@x' } }]
const heirs = [{ id: 'K', name: 'Kari', user_id: 'k', relationship: 'Barn' }, { id: 'L', name: 'Lars', user_id: 'l', relationship: 'Barn' }]
const it = (id, extra) => ({ id, title: id, interests: [], ...extra })

test('per person: sum av kjente fordelingsverdier, ukjente telles for seg; uten bekreftede andeler antas ikke like andeler', () => {
  const items = [
    it('a', { status: 'assigned', assigned_heir_id: 'K', assigned_to: 'k', agreed_value: 3000 }),
    it('b', { status: 'assigned', assigned_heir_id: 'L', agreed_value: 1000 }),
    it('c', { status: 'assigned', assigned_heir_id: 'L', agreed_value: null }),
  ]
  const s = summarizeDistribution({ items, members, heirs })
  const kari = s.perHeir.find(h => h.heir_id === 'K'), lars = s.perHeir.find(h => h.heir_id === 'L')
  assert.deepEqual([kari.sum, lars.sum, lars.unknown, s.totalKnown], [3000, 1000, 1, 4000])
  assert.deepEqual([kari.share, kari.target, kari.diff, lars.diff], [null, null, null, null])
  assert.equal(diffText(kari, s), null)
  assert.equal(s.weighted, false)
  assert.ok(!s.perHeir.some(h => h.name === 'Admin uten arv'), 'administrator som ikke står på listen, er ikke med')
})

test('person uten konto og eksplisitt registrert rådgiver er med; rådgiver uten registrering er ikke', () => {
  const hs = [...heirs, { id: 'G', name: 'Gunn', user_id: null, relationship: 'Barn' }, { id: 'R', name: 'Rolf', relationship: 'Advokat' },
    { id: 'S', name: 'Siri', relationship: 'Rådgiver', receives_items: true }]
  const s = summarizeDistribution({ items: [it('a', { status: 'assigned', assigned_heir_id: 'G', agreed_value: 900 })], members, heirs: hs })
  assert.deepEqual(s.perHeir.map(h => h.name), ['Kari', 'Lars', 'Gunn', 'Siri'])
  assert.equal(s.perHeir.find(h => h.name === 'Gunn').sum, 900)
})

test('tildeling etter kontosletting (assigned_to er null) står fortsatt på personen', () => {
  const s = summarizeDistribution({ items: [it('a', { status: 'assigned', assigned_heir_id: 'K', assigned_to: null, agreed_value: 500 })], members: [], heirs })
  assert.equal(s.perHeir.find(h => h.heir_id === 'K').sum, 500)
})

test('vektet mål bare med bekreftede andeler; små avvik er på linje', () => {
  const items = [it('a', { status: 'assigned', assigned_heir_id: 'K', agreed_value: 3000 }), it('b', { status: 'assigned', assigned_heir_id: 'L', agreed_value: 1000 })]
  const hs = [{ ...heirs[0], percentage: 75 }, { ...heirs[1], percentage: 25 }]
  const s = summarizeDistribution({ items, members, heirs: hs, estate: { shares_confirmed: true, split_mode: 'custom' } })
  assert.equal(s.weighted, true)
  assert.equal(diffText(s.perHeir.find(h => h.heir_id === 'K'), s), 'på linje med sin andel')
  // 75/25 av 4 000 kr: Lars har 1 000 kr, som er hans andel; flytt 1 000 kr til Kari, og avviket vises
  const skew = summarizeDistribution({ items: [it('a', { status: 'assigned', assigned_heir_id: 'K', agreed_value: 4000 })], members, heirs: hs, estate: { shares_confirmed: true, split_mode: 'custom' } })
  assert.match(diffText(skew.perHeir.find(h => h.heir_id === 'K'), skew), /^ca\. .*1.?000.* mer enn sin andel$/)
  assert.match(diffText(skew.perHeir.find(h => h.heir_id === 'L'), skew), /mindre enn sin andel$/)
})

test('ingen vil ha, ikke avklart og om fordelingen er komplett', () => {
  const items = [
    it('a', { status: 'assigned', assigned_heir_id: 'K' }),
    it('b', { disposition: 'sell' }),
    it('c', { disposition: null, marked_for_disposal: true }),
    it('d', { interests: [{ user_id: 'k' }, { user_id: 'l' }] }),
  ]
  // Alle medlemmene (også administratoren uten arv) har sagt nei takk til c
  const passes = ['k', 'l', 'adm'].map(user_id => ({ item_id: 'c', user_id }))
  const s = summarizeDistribution({ items, members, heirs, passes })
  assert.deepEqual([s.unwanted.sell.length, s.unwanted.undecided.length, s.unanswered.length, s.pending.length, s.complete], [1, 1, 0, 1, false])
  const done = summarizeDistribution({ items: [items[0], items[1]], members, heirs, passes })
  assert.equal(done.complete, true)
})

test('ubesvart er aldri «nei takk»: uten svar fra alle står gjenstanden som ubesvart', () => {
  const items = [it('c')]
  const some = summarizeDistribution({ items, members, heirs, passes: [{ item_id: 'c', user_id: 'k' }] })
  assert.deepEqual([some.unwanted.undecided.length, some.unanswered.length, some.complete], [0, 1, false])
  // Uten opplysninger om «nei takk» (øyeblikksbildet av et forslag) er gjenstanden ubesvart, ikke uønsket
  const unknown = summarizeDistribution({ items, members, heirs })
  assert.deepEqual([unknown.unwanted.undecided.length, unknown.unanswered.length], [0, 1])
})

test('en mottaker som ikke er med i boet, har ikke kunnet svare', () => {
  const hs = [...heirs, { id: 'G', name: 'Gunn', user_id: null, email: 'gunn@x', relationship: 'Barn' }, { id: 'R', name: 'Rolf', relationship: 'Advokat' }]
  const passes = ['k', 'l', 'adm'].map(user_id => ({ item_id: 'c', user_id }))
  const s = summarizeDistribution({ items: [it('c')], members, heirs: hs, passes })
  assert.deepEqual(s.withoutAccount.map(h => h.name), ['Gunn'], 'rådgiveren er ingen mottaker og telles ikke')
  assert.deepEqual([s.unwanted.undecided.length, s.unanswered.length], [0, 1])
  // Gunn blir med (e-posten stemmer): da er gjenstanden avklart når alle har sagt nei takk
  const withGunn = [...members, { user_id: 'g', profiles: { display_name: 'Gunn', email: 'Gunn@x ' } }]
  const joined = summarizeDistribution({ items: [it('c')], members: withGunn, heirs: hs, passes: [...passes, { item_id: 'c', user_id: 'g' }] })
  assert.deepEqual([joined.withoutAccount.length, joined.unwanted.undecided.length, joined.unanswered.length], [0, 1, 0])
})

test('protokollen fra et godkjent forslag bruker øyeblikksbildet (personer), og eldre bilder med kontonavn', async () => {
  const { snapshotInput } = await import('../../../src/lib/fordeling/distributionSummary.js')
  const snap = { heirs: [{ id: 'K', name: 'Kari', receives_items: true }], items: [{ id: 'a', title: 'Stol', status: 'assigned', assigned_heir_id: 'K', agreed_value: 500, wanted_by: 0 }, { id: 'b', title: 'Vase', status: 'active', wanted_by: 2 }] }
  const s = summarizeDistribution(snapshotInput(snap))
  assert.equal(s.perHeir[0].name, 'Kari')
  assert.equal(s.perHeir[0].sum, 500)
  assert.equal(s.pending.length, 1)
  const old = { member_names: { k: 'Kari' }, items: [{ id: 'a', title: 'Stol', status: 'assigned', assigned_to: 'k', agreed_value: 500, wanted_by: 0 }], heirs: [] }
  const o = summarizeDistribution(snapshotInput(old))
  assert.deepEqual([o.perHeir[0].name, o.perHeir[0].sum], ['Kari', 500])
})

test('eldre tildeling uten bekreftet person vises under kontoen; slettet konto vises som det, ikke som 0 eller borte', () => {
  const items = [
    it('a', { status: 'assigned', assigned_to: 'adm', agreed_value: 700 }),
    it('b', { status: 'assigned', assigned_to: null, agreed_value: null }),
  ]
  const s = summarizeDistribution({ items, members, heirs })
  const legacy = s.perHeir.find(h => h.user_id === 'adm'), gone = s.perHeir.find(h => h.unconfirmed && !h.user_id)
  assert.deepEqual([legacy.name, legacy.unconfirmed, legacy.sum], ['Admin uten arv', true, 700])
  assert.deepEqual([gone.name, gone.items.length], ['Konto som er slettet', 1])
  assert.equal(s.hasRecipients, true)
})

test('testamenterte gjenstander står for seg og regnes ikke med i summene eller det som ikke er avklart', () => {
  const items = [
    it('a', { status: 'assigned', assigned_heir_id: 'K', agreed_value: 1000 }),
    it('t', { title: 'Klokke', bequest_heir_id: 'L', bequest_note: 'Testament 2019', agreed_value: 5000, interests: [{ user_id: 'k' }, { user_id: 'l' }] }),
    it('u', { title: 'Maleri', bequest_name: 'Kirkens Bymisjon' }),
  ]
  const s = summarizeDistribution({ items, members, heirs, passes: [] })
  assert.deepEqual(s.bequeathed.map(b => [b.item.id, b.name, b.outside, b.note]), [['t', 'Lars', false, 'Testament 2019'], ['u', 'Kirkens Bymisjon', true, null]])
  assert.equal(s.totalKnown, 1000)
  assert.equal(s.perHeir.find(h => h.heir_id === 'L').items.length, 0)
  assert.deepEqual(s.pending, [])
  assert.deepEqual(s.unanswered, [])
  assert.equal(s.complete, true)
})

test('krav på eierskap: på vent er ikke avklart, hører ikke til boet står for seg; ingen av dem i summene', () => {
  const items = [
    it('a', { status: 'assigned', assigned_heir_id: 'K', agreed_value: 1000 }),
    it('v', { title: 'Klokke', ownership_status: 'disputed', agreed_value: 4000, interests: [{ user_id: 'k' }, { user_id: 'l' }] }),
    it('n', { title: 'Maleri', ownership_status: 'not_estate', agreed_value: 9000 }),
  ]
  const claims = [
    { id: 'c1', item_id: 'v', claimant_heir_id: 'L', reason: 'Mor ga meg den', status: 'open', proposed_outcome: 'rejected' },
    { id: 'c2', item_id: 'n', claimant_name: 'Naboen', reason: 'Lånt', status: 'accepted' },
    { id: 'c0', item_id: 'v', claimant_name: 'Gammelt krav', reason: 'x', status: 'withdrawn' },
  ]
  const s = summarizeDistribution({ items, members, heirs, passes: [], claims })
  assert.deepEqual(s.disputed.map(b => [b.item.id, b.name, b.outside, b.reason, b.proposed]), [['v', 'Lars', false, 'Mor ga meg den', 'rejected']])
  assert.deepEqual(s.notEstate.map(b => [b.item.id, b.name, b.outside]), [['n', 'Naboen', true]])
  assert.equal(s.totalKnown, 1000)
  assert.deepEqual(s.pending, [])
  assert.equal(s.complete, false, 'en gjenstand på vent er ikke avklart')
  assert.equal(summarizeDistribution({ items: items.filter(i => i.id !== 'v'), members, heirs, passes: [], claims }).complete, true)
  // Fra et øyeblikksbilde står kravet på gjenstanden selv
  // Ektefellens rett: på vent som andre krav; etter bekreftelsen en vanlig tildeling med metoden i protokollen
  const sp = summarizeDistribution({ items: [it('e', { title: 'Sofa', ownership_status: 'disputed' })], members, heirs, passes: [],
    claims: [{ id: 'c9', item_id: 'e', claimant_heir_id: 'K', reason: 'Innbo', status: 'open', kind: 'spouse_right' }] })
  assert.deepEqual(sp.disputed.map(b => [b.name, b.spouse, b.spouseKind]), [['Kari', true, 'unclear']], 'Kari har ingen ektefellerelasjon på listen: ikke avklart')
  assert.equal(noteText(assignmentNotes([{ id: 1, item_id: 'e', kind: 'assigned', data: { method: 'spouse_right' } }]).get('e')), 'gjenlevende ektefelle eller samboer overtok den (arveloven §§ 113–114 eller husstandsfellesskapsloven § 2, bekreftet av en annen beslutningstaker)')
  const snap = snapshotInput({ items: [{ id: 'n', title: 'Maleri', status: 'active', ownership_status: 'not_estate', claimant_name: 'Naboen', claim_reason: 'Lånt' }], heirs })
  assert.deepEqual(summarizeDistribution(snap).notEstate.map(b => [b.name, b.reason]), [['Naboen', 'Lånt']])
})

test('tidligere gaver står for seg per person og endrer aldri summene eller avviket', () => {
  const items = [it('a', { status: 'assigned', assigned_heir_id: 'K', agreed_value: 1000 }), it('b', { status: 'assigned', assigned_heir_id: 'L', agreed_value: 1000 })]
  const weighted = [{ ...heirs[0], percentage: 50 }, { ...heirs[1], percentage: 50 }]
  const estate = { split_mode: 'custom', shares_confirmed: true }
  const gifts = [{ id: 'g1', heir_id: 'L', description: 'Penger til bolig', given_year: 2015, value_then: 250000, advance: 'written' }]
  const without = summarizeDistribution({ items, members, heirs: weighted, estate })
  const withGifts = summarizeDistribution({ items, members, heirs: weighted, estate, priorGifts: gifts })
  assert.deepEqual(withGifts.priorGifts.map(g => [g.name, g.gifts.map(x => x.id)]), [['Lars', ['g1']]])
  assert.equal(withGifts.totalKnown, without.totalKnown)
  assert.deepEqual(withGifts.perHeir.map(h => [h.sum, h.diff]), without.perHeir.map(h => [h.sum, h.diff]))
  assert.deepEqual(without.priorGifts, [])
})

test('øyeblikksbildet tar med gavene når forslaget har dem, ellers ingen', () => {
  const snap = { items: [], heirs, prior_gifts: [{ id: 'g1', heir_id: 'K', description: 'Bil' }] }
  assert.deepEqual(summarizeDistribution(snapshotInput(snap)).priorGifts.map(g => g.name), ['Kari'])
  assert.deepEqual(summarizeDistribution(snapshotInput({ items: [], heirs })).priorGifts, [])
})
