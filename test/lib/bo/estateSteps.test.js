// De fire stegene i boet (src/lib/bo/estateSteps.js): fremdrift for familien, status for brukeren og steget dere er på.
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { estateSteps, currentStep, estateFacts, stepPath } from '../../../src/lib/bo/estateSteps.js'

const anne = { user_id: 'a', role: 'admin', profiles: { display_name: 'Anne', email: 'anne@x.no' } }
const ola = { user_id: 'o', role: 'member', profiles: { display_name: 'Ola', email: 'ola@x.no' } }
const heirs = [
  { id: 'ha', name: 'Anne', email: 'anne@x.no', relationship: 'Barn', receives_items: true },
  { id: 'ho', name: 'Ola', email: 'ola@x.no', relationship: 'Barn', receives_items: true },
]
const want = (...ids) => ids.map(user_id => ({ user_id }))
const pass = (item_id, user_id) => ({ item_id, user_id })
const none = { state: 'none', needsMyResponse: false, approved: 0, total: 0, isDecider: false }
const steps = ({ items, passes = [], userId = 'a', isAdmin = true, approval = none, h = heirs, members = [anne, ola] }) =>
  estateSteps({ estateId: 'e', userId, items, extras: { members, passes, heirs: h }, approval, isAdmin })
const by = (list, key) => list.find(s => s.key === key)

describe('estateSteps', () => {
  test('fire steg i fast rekkefølge, hvert med sin side i boet', () => {
    const s = steps({ items: [] })
    assert.deepEqual(s.map(x => x.key), ['family', 'items', 'distribute', 'record'])
    assert.deepEqual(s.map(x => x.path), ['/estate/e/heirs', '/estate/e/gjenstander', '/estate/e/conflicts', '/estate/e/fordeling'])
    assert.equal(stepPath('e', 'items'), '/estate/e/gjenstander')
  })

  test('bo og familie er ferdig når noen kan få gjenstander og alle med e-post har blitt med', () => {
    assert.equal(by(steps({ items: [] }), 'family').status.kind, 'ok')
    const notJoined = steps({ items: [], members: [anne] })
    assert.equal(by(notJoined, 'family').status.kind, 'todo')
    assert.equal(by(notJoined, 'family').status.text, '1 arving har ikke blitt med')
    assert.equal(by(notJoined, 'family').fill, 50)
    assert.equal(by(steps({ items: [], members: [anne], isAdmin: false, userId: 'o' }), 'family').status.kind, 'wait', 'arvingen venter, administrator inviterer')
    const empty = steps({ items: [], h: [] })
    assert.equal(by(empty, 'family').status.text, 'Legg inn arvingene')
    assert.equal(by(empty, 'family').fill, 0)
  })

  test('en person uten e-post kan ikke bli med, og holder ikke steget tilbake', () => {
    const s = steps({ items: [], h: [...heirs, { id: 'hb', name: 'Bestemor', email: null, relationship: 'Barn', receives_items: true }] })
    assert.equal(by(s, 'family').status.kind, 'ok')
  })

  test('gjenstander: egne svar teller for deg, alle svarene for fremdriften', () => {
    const items = [{ id: '1', interests: [] }, { id: '2', interests: want('o') }]
    const s = steps({ items, passes: [pass('1', 'o')] })
    assert.equal(by(s, 'items').status.kind, 'todo')
    assert.equal(by(s, 'items').status.text, '2 gjenstander venter på deg')
    assert.equal(by(s, 'items').status.short, '2 gjenstander')
    assert.equal(by(s, 'items').fill, 50)
    const done = steps({ items, passes: [pass('1', 'a'), pass('2', 'a')] })
    assert.equal(by(done, 'items').status.kind, 'wait', 'Ola mangler fortsatt ett svar')
    assert.equal(by(done, 'items').fill, 75)
  })

  test('manglende svar er aldri «nei takk»: fordelingen venter til alle har svart', () => {
    const s = steps({ items: [{ id: '1', interests: want('a', 'o') }, { id: '2', interests: [] }], passes: [pass('2', 'a')] })
    assert.equal(by(s, 'distribute').status.kind, 'wait')
    assert.equal(by(s, 'distribute').fill, 0)
    assert.equal(currentStep(s), 2)
  })

  test('fordel: administrator ser hva som ikke er avklart; en arving med omstridte ønsker skal snakke sammen', () => {
    const items = [{ id: '1', interests: want('a', 'o') }, { id: '2', interests: [] }, { id: '3', status: 'assigned', interests: want('a') }]
    const passes = [pass('2', 'a'), pass('2', 'o')]
    const admin = steps({ items, passes })
    assert.equal(by(admin, 'distribute').status.text, '2 ikke avklart')
    assert.equal(by(admin, 'distribute').fill, 33)
    assert.equal(currentStep(admin), 3)
    assert.equal(by(steps({ items, passes, userId: 'o', isAdmin: false }), 'distribute').status.kind, 'todo')
    const disposed = steps({ items: [items[0], { ...items[1], disposition: 'sell' }, items[2]], passes })
    assert.equal(by(disposed, 'distribute').status.text, '1 ikke avklart', 'det ingen vil ha, er avklart når administrator har bestemt')
  })

  test('protokoll: klar til forslag, godkjenning og godkjent', () => {
    const items = [{ id: '1', status: 'assigned', interests: want('a') }]
    assert.equal(by(steps({ items }), 'record').status.text, 'Klar til å legges frem')
    assert.equal(by(steps({ items, userId: 'o', isAdmin: false }), 'record').status.text, 'Venter på forslaget')
    const pending = steps({ items, approval: { state: 'pending', needsMyResponse: true, approved: 1, total: 2, isDecider: true } })
    assert.equal(by(pending, 'record').status.kind, 'todo')
    assert.equal(by(pending, 'record').fill, 50)
    const approved = steps({ items, approval: { state: 'approved', needsMyResponse: false, approved: 2, total: 2, isDecider: true } })
    assert.equal(by(approved, 'record').status.text, 'Godkjent')
    assert.equal(currentStep(approved), 4, 'alt ferdig: dere er på det siste steget')
  })

  test('mens status lastes, sier ingen av stegene noe galt', () => {
    const s = estateSteps({ estateId: 'e', userId: 'a', items: [{ id: '1', interests: [] }], extras: null, approval: null, isAdmin: true })
    assert.ok(s.every(x => x.status.kind === 'wait' && /Henter/.test(x.status.text)))
  })

  test('estateFacts teller det som gjenstår, også for andre', () => {
    const f = estateFacts({ userId: 'a', items: [{ id: '1', interests: [] }], extras: { members: [anne, ola], passes: [pass('1', 'a')], heirs } })
    assert.deepEqual({ mine: f.mine, othersMissing: f.othersMissing, allAnswered: f.allAnswered }, { mine: 0, othersMissing: 1, allAnswered: false })
  })
})
