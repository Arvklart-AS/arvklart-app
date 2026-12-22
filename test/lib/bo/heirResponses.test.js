// Svar registrert for personer uten konto (src/lib/bo/heirResponses.js, 20261225120000_svar_for_andre.sql)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  withHeirResponses, proxyPasses, isCountedWish, wishKey, personOfWish, personWants, responseFor, myProxyAnswer,
  outsideFor, canAnswerFor, registeredByText, proxySummary,
} from '../../../src/lib/bo/heirResponses.js'
import { singleInterestAssignments, equalValueResolutions } from '../../../src/lib/fordeling/distribution.js'
import { interestedPeople, recipientsWithoutAccount } from '../../../src/lib/fordeling/recipients.js'
import { pendingMembersFor, isSettled } from '../../../src/lib/bo/estateProgress.js'
import { summarizeDistribution } from '../../../src/lib/fordeling/distributionSummary.js'
import { eventText } from '../../../src/lib/fordeling/eventText.js'

// Ada (admin) og Ben er med i boet; Cleo og Dag står på listen uten å være med; Rut er advokat
const members = [
  { user_id: 'ua', role: 'admin', profiles: { email: 'a@test.no', display_name: 'Ada' } },
  { user_id: 'ub', role: 'member', profiles: { email: 'b@test.no', display_name: 'Ben' } },
  { user_id: 'ur', role: 'member', profiles: { email: 'r@test.no', display_name: 'Rut' } },
]
const heirs = [
  { id: 'ha', name: 'Ada', email: 'a@test.no', relationship: 'Barn', user_id: 'ua', receives_items: true },
  { id: 'hb', name: 'Ben', email: 'b@test.no', relationship: 'Barn', user_id: 'ub', receives_items: true },
  { id: 'hc', name: 'Cleo', email: 'c@test.no', relationship: 'Barn', user_id: null, receives_items: true },
  { id: 'hd', name: 'Dag', email: null, relationship: 'Barn', user_id: null, receives_items: true },
  { id: 'hr', name: 'Rut', email: 'r@test.no', relationship: 'Advokat', user_id: 'ur', receives_items: false },
]
const resp = (id, item_id, heir_id, response, extra = {}) => ({ id, item_id, heir_id, response, reason: null, registered_by: 'ua', created_at: '2026-12-22', ...extra })

test('«vil ha» legges inn som ønske med personens navn, «nei takk» som pass', () => {
  const items = [{ id: 'i1', interests: [{ user_id: 'ub' }] }, { id: 'i2', interests: [] }]
  const responses = [resp('r1', 'i1', 'hc', 'want', { reason: 'Fra mormor' }), resp('r2', 'i2', 'hd', 'pass')]
  const [i1, i2] = withHeirResponses(items, responses, heirs)
  assert.equal(i1.interests.length, 2)
  assert.deepEqual(i1.interests[1], { id: 'svar-r1', item_id: 'i1', user_id: null, heir_id: 'hc', reason: 'Fra mormor', created_at: '2026-12-22', proxy: true, registered_by: 'ua', profiles: { display_name: 'Cleo' } })
  assert.equal(i2, items[1], 'gjenstander uten registrert ønske er uendret')
  assert.deepEqual(proxyPasses(responses, heirs), [{ item_id: 'i2', user_id: null, heir_id: 'hd', proxy: true, registered_by: 'ua' }])
  assert.equal(withHeirResponses(items, [], heirs), items, 'uten svar returneres listen som den er')
})

test('blir personen med senere, får svaret kontoen, men et eget ønske dobles ikke', () => {
  const joined = heirs.map(h => (h.id === 'hc' ? { ...h, user_id: 'uc' } : h))
  const items = [{ id: 'i1', interests: [{ user_id: 'uc' }] }, { id: 'i2', interests: [] }]
  const out = withHeirResponses(items, [resp('r1', 'i1', 'hc', 'want'), resp('r2', 'i2', 'hc', 'want')], joined)
  assert.equal(out[0].interests.length, 1, 'eget ønske går foran')
  assert.equal(out[1].interests[0].user_id, 'uc')
  assert.deepEqual(myProxyAnswer(out[1], [], 'uc'), { heir_id: 'hc', response: 'want', registered_by: 'ua' })
  assert.equal(myProxyAnswer(out[0], [], 'uc'), null)
  const passes = proxyPasses([resp('r3', 'i3', 'hc', 'pass')], joined)
  assert.deepEqual(myProxyAnswer({ id: 'i3', interests: [] }, passes, 'uc'), { heir_id: 'hc', response: 'pass', registered_by: 'ua' })
  assert.equal(myProxyAnswer({ id: 'i3' }, passes, null), null)
})

test('hvem ønsket er fra, og om det teller', () => {
  const memberIds = new Set(['ua', 'ub'])
  const proxy = { proxy: true, heir_id: 'hc', user_id: null }
  assert.equal(isCountedWish(proxy, memberIds), true)
  assert.equal(isCountedWish({ user_id: 'ub' }, memberIds), true)
  assert.equal(isCountedWish({ user_id: 'tidligere' }, memberIds), false)
  assert.equal(wishKey(proxy), 'h:hc')
  assert.equal(wishKey({ user_id: 'ub' }), 'u:ub')
  assert.equal(personOfWish(proxy, heirs).name, 'Cleo')
  assert.equal(personOfWish({ user_id: 'ub' }, heirs).name, 'Ben')
  assert.equal(personOfWish({ user_id: 'ukjent' }, heirs), null)
  const item = { id: 'i', interests: [proxy, { user_id: 'ub' }] }
  assert.equal(personWants(item, heirs[2]), true)
  assert.equal(personWants(item, heirs[1]), true)
  assert.equal(personWants(item, heirs[3]), false, 'Dag har ingen konto og ikke noe registrert ønske')
  assert.equal(personWants(item, null), false)
  assert.deepEqual(interestedPeople(item, heirs).map(p => p.id), ['hc', 'hb'])
})

test('svaret for en person, og hvem som fortsatt mangler svar på gjenstandene', () => {
  const items = withHeirResponses([{ id: 'i1', interests: [] }, { id: 'i2', interests: [] }], [resp('r1', 'i1', 'hc', 'want')], heirs)
  const passes = proxyPasses([resp('r2', 'i2', 'hc', 'pass'), resp('r3', 'i1', 'hd', 'pass')], heirs)
  assert.equal(responseFor(items[0], 'hc', passes), 'want')
  assert.equal(responseFor(items[1], 'hc', passes), 'pass')
  assert.equal(responseFor(items[1], 'hd', passes), null)
  const outside = recipientsWithoutAccount(members, heirs)
  assert.deepEqual(outside.map(h => h.id), ['hc', 'hd'])
  assert.deepEqual(outsideFor(outside, [items[0]], passes).map(h => h.id), [], 'begge har svart på i1')
  assert.deepEqual(outsideFor(outside, items, passes).map(h => h.id), ['hd'], 'Dag mangler svar på i2')
})

test('administrator og en bekreftet representant kan svare for personen, ingen andre', () => {
  const reps = [
    { heir_id: 'hc', user_id: 'ur', verified_at: '2026-12-01', revoked_at: null },
    { heir_id: 'hd', user_id: 'ub', verified_at: null, revoked_at: null },
    { heir_id: 'hd', user_id: 'ur', verified_at: '2026-12-01', revoked_at: '2026-12-10' },
  ]
  assert.equal(canAnswerFor(heirs[2], { isAdmin: true }), true)
  assert.equal(canAnswerFor(heirs[2], { userId: 'ur', representatives: reps }), true)
  assert.equal(canAnswerFor(heirs[3], { userId: 'ub', representatives: reps }), false, 'ikke bekreftet')
  assert.equal(canAnswerFor(heirs[3], { userId: 'ur', representatives: reps }), false, 'trukket tilbake')
  assert.equal(canAnswerFor(heirs[2], { userId: 'ub', representatives: reps }), false)
})

test('det står hvem som registrerte svaret', () => {
  assert.equal(registeredByText('ua', members, 'ua'), 'registrert av deg')
  assert.equal(registeredByText('ua', members, 'ub'), 'registrert av Ada')
  assert.equal(registeredByText(null, members, 'ub'), 'registrert for personen')
})

test('et registrert svar avklarer gjenstanden når personen blir med, slik databasen gjør', () => {
  const joinedHeirs = heirs.map(h => (h.id === 'hc' ? { ...h, user_id: 'uc' } : h))
  const joinedMembers = [...members, { user_id: 'uc', role: 'member', profiles: { email: 'c@test.no', display_name: 'Cleo' } }]
  const item = { id: 'i1', status: 'active', interests: [{ user_id: 'ua' }] }
  const passes = [{ item_id: 'i1', user_id: 'ub' }]
  assert.deepEqual(pendingMembersFor(item, joinedMembers, passes, joinedHeirs).map(m => m.user_id), ['uc'])
  const withProxy = [...passes, ...proxyPasses([resp('r1', 'i1', 'hc', 'pass')], joinedHeirs)]
  assert.equal(isSettled(item, joinedMembers, withProxy, joinedHeirs), true)
})

test('«bare én ønsker»: et registrert ønske teller, også alene og mot et medlems ønske', () => {
  const outsideResp = [resp('r1', 'solo', 'hc', 'want'), resp('r2', 'mot', 'hc', 'want'), resp('r3', 'solo', 'hd', 'pass'), resp('r4', 'mot', 'hd', 'pass')]
  const items = withHeirResponses([
    { id: 'solo', status: 'active', interests: [] },
    { id: 'mot', status: 'active', interests: [{ user_id: 'ub' }] },
  ], outsideResp, heirs)
  const passes = [{ item_id: 'solo', user_id: 'ua' }, { item_id: 'solo', user_id: 'ub' }, { item_id: 'mot', user_id: 'ua' }, ...proxyPasses(outsideResp, heirs)]
  const r = singleInterestAssignments(items, members, passes, heirs)
  assert.deepEqual(r.ready.map(x => [x.item.id, x.heir.id]), [['solo', 'hc']])
  assert.deepEqual(r.waiting, [])
})

test('jevn fordeling gir gjenstanden til personen uten konto når et ønske er registrert for hen', () => {
  const items = withHeirResponses([{ id: 'a', agreed_value: 1000, interests: [{ user_id: 'ua' }] }], [resp('r1', 'a', 'hc', 'want')], heirs)
  const people = heirs.filter(h => h.receives_items)
  // Ada har fått noe fra før, så Cleo (som ønsker den) har lavest sum
  assert.deepEqual(equalValueResolutions(items, people, [{ id: 'x', agreed_value: 500, assigned_heir_id: 'ha' }]), { a: 'hc' })
})

test('protokollen: svar registrert for andre, og «alle har sagt nei takk» per gjenstand', () => {
  const responses = [resp('r1', 'i1', 'hc', 'pass'), resp('r2', 'i1', 'hd', 'pass'), resp('r3', 'i2', 'hc', 'want', { registered_by: 'ur' })]
  const items = withHeirResponses([
    { id: 'i1', title: 'Lampe', status: 'active', interests: [] },
    { id: 'i2', title: 'Klokke', status: 'active', interests: [] },
  ], responses, heirs)
  const passes = [{ item_id: 'i1', user_id: 'ua' }, { item_id: 'i1', user_id: 'ub' }, ...proxyPasses(responses, heirs)]
  const s = summarizeDistribution({ items, members, heirs, passes })
  assert.deepEqual(s.unwanted.undecided.map(i => i.id), ['i1'], 'alle har sagt nei takk, også de uten konto')
  assert.deepEqual(s.pending.map(i => i.id), ['i2'])
  assert.deepEqual(s.withoutAccount.map(h => h.id), ['hd'], 'Dag mangler svar på klokken')
  assert.deepEqual(s.proxyAnswers, [
    { heir_id: 'hc', name: 'Cleo', count: 2, by: ['Rut', 'Ada'] },
    { heir_id: 'hd', name: 'Dag', count: 1, by: ['Ada'] },
  ])
  assert.deepEqual(proxySummary(items, [], heirs, []), [{ heir_id: 'hc', name: 'Cleo', count: 1, by: [] }])
})

test('historikken sier hvem som registrerte svaret for hvem', () => {
  const nameOf = id => ({ ua: 'Ada' }[id] || 'tidligere medlem')
  const ev = data => eventText({ kind: 'proxy_response', actor: 'ua', data }, nameOf)
  assert.equal(ev({ name: 'Cleo', response: 'want' }), 'Ada registrerte at Cleo vil ha gjenstanden')
  assert.equal(ev({ name: 'Cleo', response: 'pass' }), 'Ada registrerte at Cleo sier nei takk')
  assert.equal(ev({ name: 'Cleo', response: null, previous: 'want' }), 'Ada fjernet svaret som var registrert for Cleo')
  assert.equal(ev({ name: 'Cleo', response: null, replaced_by_own: true }), 'Cleo svarte selv, og svaret som var registrert for Cleo, ble erstattet')
})
