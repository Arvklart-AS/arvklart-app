// «Bestill her»: ønsket om et nytt bo huskes fra nettsiden til innloggingen er ferdig (src/lib/betaling/checkoutFlow.js)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BESTILL_APP, BESTILL_LOGIN, clearOrderIntent, hasOrderParam, rememberOrderIntent, takeOrderIntent } from '../../../src/lib/betaling/checkoutFlow.js'

const store = () => {
  const m = new Map()
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), size: () => m.size }
}

test('adressene: innloggingen med ?bestill=1 og «Mine bo» med ?nytt=1', () => {
  assert.equal(BESTILL_LOGIN, '/logg-inn?bestill=1')
  assert.equal(BESTILL_APP, '/app?nytt=1')
  assert.equal(hasOrderParam('?bestill=1', 'bestill'), true)
  assert.equal(hasOrderParam('?nytt=1&x=2', 'nytt'), true)
  assert.equal(hasOrderParam('?bestill=0', 'bestill'), false)
  assert.equal(hasOrderParam('', 'nytt'), false)
  assert.equal(hasOrderParam(undefined, 'nytt'), false)
})

test('ønsket gjelder én gang, og bare det siste døgnet', () => {
  const s = store()
  rememberOrderIntent(s, 1000)
  assert.equal(takeOrderIntent(s, 2000), true)
  assert.equal(takeOrderIntent(s, 3000), false, 'brukt opp')
  rememberOrderIntent(s, 0)
  assert.equal(takeOrderIntent(s, 24 * 3600 * 1000 + 1), false, 'for gammelt')
  assert.equal(s.size(), 0, 'et gammelt ønske fjernes også')
})

test('utlogging fjerner ønsket, og en ødelagt verdi eller et utilgjengelig lager gir ingen bestilling', () => {
  const s = store()
  rememberOrderIntent(s, 1000)
  clearOrderIntent(s)
  assert.equal(takeOrderIntent(s, 2000), false)
  s.setItem('arvklart_bestill', 'tull')
  assert.equal(takeOrderIntent(s, 2000), false)
  const stengt = { getItem: () => { throw new Error('privat') }, setItem: () => { throw new Error('privat') }, removeItem: () => { throw new Error('privat') } }
  assert.doesNotThrow(() => rememberOrderIntent(stengt))
  assert.equal(takeOrderIntent(stengt), false)
  assert.equal(takeOrderIntent(null), false)
})
