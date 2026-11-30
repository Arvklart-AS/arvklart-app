// Fremdriften på oversikten (progressSteps i src/lib/estateOverview.js): fem deler av arbeidet, hver med en
// status som bare bygger på data som allerede hentes. Testene låser at statusen aldri påstår mer enn dataene viser.
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { progressSteps, progressLabel } from '../../src/lib/estateOverview.js'

const admin = { user_id: 'a', role: 'admin', profiles: { email: 'anne@x.no' } }
const ola = { user_id: 'o', role: 'member', profiles: { email: 'ola@x.no' } }
const heir = (id, email, extra = {}) => ({ id, name: id, email, relationship: 'Barn', ...extra })
const want = (...ids) => ids.map(user_id => ({ user_id }))
const pass = (item_id, user_id) => ({ item_id, user_id })
const extras = (passes = [], heirs = [heir('ha', 'anne@x.no'), heir('ho', 'ola@x.no')], members = [admin, ola]) => ({ members, passes, heirs, tasks: [] })
const steps = (o) => Object.fromEntries(progressSteps({ estateId: 'e', userId: 'a', isAdmin: true, proposal: { state: 'none' }, ...o }).map(s => [s.key, s]))

describe('progressSteps', () => {
  test('fem steg i fast rekkefølge, ingen prosent noe sted', () => {
    const s = progressSteps({ estateId: 'e', items: [], userId: 'a', extras: extras(), proposal: null, isAdmin: true })
    assert.deepEqual(s.map(x => x.key), ['familie', 'gjenstander', 'onsker', 'fordeling', 'dokumentasjon'])
    assert.ok(!JSON.stringify(s).includes('%'))
  })

  test('mens dataene lastes, vises ingen status for det som avhenger av dem', () => {
    const s = steps({ items: [{ id: '1', interests: [] }], extras: null, proposal: null })
    assert.equal(s.familie.status, null)
    assert.equal(s.onsker.status, null)
    assert.equal(s.dokumentasjon.status, null)
    assert.equal(s.gjenstander.status, 'lopende')
  })

  test('gjenstandene blir aldri «ferdig»: nye kan legges inn underveis', () => {
    const s = steps({ items: [{ id: '1', status: 'assigned', interests: want('a') }], extras: extras() })
    assert.equal(s.gjenstander.status, 'lopende')
    assert.equal(steps({ items: [], extras: extras() }).gjenstander.status, 'ikke')
  })

  test('et manglende svar er ikke ferdig, og egne ubesvarte telles', () => {
    const items = [{ id: '1', interests: want('o') }, { id: '2', interests: [] }]
    const s = steps({ items, extras: extras([pass('2', 'o')]) })
    assert.equal(s.onsker.status, 'pagar')
    assert.match(s.onsker.detail, /1 av 2 har svart på alt/)
    assert.equal(s.onsker.mine, 2)
    assert.equal(s.onsker.path, '/estate/e/swipe')
  })

  test('ønskene er ferdige først når alle som skal ta stilling, har svart på alt', () => {
    const items = [{ id: '1', interests: want('a', 'o') }, { id: '2', interests: [] }]
    const s = steps({ items, extras: extras([pass('2', 'a'), pass('2', 'o')]) })
    assert.equal(s.onsker.status, 'ferdig')
    assert.equal(s.onsker.mine, 0)
  })

  test('rådgivere teller ikke med blant dem som skal ta stilling', () => {
    const adv = { user_id: 'r', profiles: { email: 'adv@x.no' } }
    const items = [{ id: '1', interests: want('a', 'o') }]
    const s = steps({ items, extras: extras([], [heir('ha', 'anne@x.no'), heir('ho', 'ola@x.no'), heir('hr', 'adv@x.no', { relationship: 'Advokat' })], [admin, ola, adv]) })
    assert.equal(s.onsker.status, 'ferdig')
  })

  test('fordelingen er ferdig når hver gjenstand er tildelt eller har et vedtak, ellers vises tall uten prosent', () => {
    const done = steps({ items: [{ id: '1', status: 'assigned', interests: want('a') }, { id: '2', disposition: 'donate', interests: [] }], extras: extras() })
    assert.equal(done.fordeling.status, 'ferdig')
    const some = steps({ items: [{ id: '1', status: 'assigned', interests: want('a') }, { id: '2', interests: want('a', 'o') }], extras: extras() })
    assert.equal(some.fordeling.status, 'pagar')
    assert.match(some.fordeling.detail, /1 av 2 tildelt · 1 ønskes av flere/)
    assert.equal(steps({ items: [{ id: '1', interests: [] }], extras: extras() }).fordeling.status, 'ikke')
  })

  test('arvingen får en merknad om at administrator fordeler, og lenken går til fordelingen', () => {
    const s = Object.fromEntries(progressSteps({ estateId: 'e', userId: 'o', isAdmin: false, proposal: null, extras: extras(), items: [{ id: '1', interests: want('a', 'o') }] }).map(x => [x.key, x]))
    assert.match(s.fordeling.note, /Administrator fordeler/)
    assert.equal(s.fordeling.path, '/estate/e/fordeling')
  })

  test('familien: ferdig bare når alle på listen er med', () => {
    assert.equal(steps({ items: [], extras: extras() }).familie.status, 'ferdig')
    const s = steps({ items: [], extras: extras([], [heir('ha', 'anne@x.no'), heir('ho', 'ola@x.no'), heir('hk', 'kari@x.no')]) })
    assert.equal(s.familie.status, 'pagar')
    assert.match(s.familie.detail, /2 av 3 på listen er med/)
  })

  test('dokumentasjonen følger tilstanden til siste forslag', () => {
    const d = state => steps({ items: [{ id: '1', interests: [] }], extras: extras(), proposal: state && { state } }).dokumentasjon
    assert.equal(d('none').status, 'ikke')
    assert.equal(d('pending').status, 'pagar')
    assert.equal(d('outdated').status, 'pagar')
    assert.match(d('outdated').detail, /utdatert/)
    assert.equal(d('approved').status, 'ferdig')
    assert.doesNotMatch(d('approved').detail, /BankID|signert|bindende/i)
    assert.equal(d(null).status, null)
  })

  test('statusene har tekst', () => {
    for (const st of ['ferdig', 'pagar', 'lopende', 'ikke']) assert.ok(progressLabel(st).length > 3)
  })
})
