// Betaling for nye bo i appen: adressen Stripe sender tilbake til, venting på boet, og at prisen er den samme overalt.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { ESTATE_PRICE_NOK, checkoutReturn, estatePrice, waitForOrder } from '../../../src/lib/betaling/checkoutFlow.js'

test('prisen i appen er 1 990 kr, og veiviserens tekst sier det samme', () => {
  assert.equal(ESTATE_PRICE_NOK, 1990)
  assert.equal(estatePrice(), '1\u00a0990\u00a0kr')
  const ui = readFileSync(new URL('../../../public/arveveiviser/ui.js', import.meta.url), 'utf8')
  assert.match(ui, /tr\('1 990 kr', 'NOK 1,990'\)/)
})

test('vilkårene og personvernerklæringen nevner prisen og Stripe, og lover ikke lenger at tjenesten er gratis', () => {
  const pages = readFileSync(new URL('../../../src/pages/offentlig/PrivacyPage.jsx', import.meta.url), 'utf8')
  assert.match(pages, /estatePrice\(\)/)
  assert.match(pages, /Stripe Payments Europe/)
  assert.doesNotMatch(pages, /Tjenesten er gratis å bruke/)
})

test('ingen del av appen oppretter bo direkte i databasen (bare serveren etter betaling)', () => {
  for (const f of ['../../../src/pages/bo/EstatesPage.jsx', '../../../src/lib/bo/wizardEstate.js', '../../../src/pages/veiviser/GuidePage.jsx']) {
    const code = readFileSync(new URL(f, import.meta.url), 'utf8')
    assert.doesNotMatch(code, /createEstate\(|from\('estates'\)\.insert/, f)
  }
})

test('checkoutReturn: bare fullfort/avbrutt med en gyldig ordre-ID', () => {
  const id = '0f0f0f0f-0000-4000-8000-000000000001'
  assert.deepEqual(checkoutReturn(`?betaling=fullfort&ordre=${id}`), { status: 'fullfort', order: id })
  assert.deepEqual(checkoutReturn(`?betaling=avbrutt&ordre=${id}`), { status: 'avbrutt', order: id })
  assert.equal(checkoutReturn('?betaling=fullfort'), null)
  assert.equal(checkoutReturn(`?betaling=ok&ordre=${id}`), null)
  assert.equal(checkoutReturn('?betaling=fullfort&ordre=<script>'), null)
  assert.equal(checkoutReturn(''), null)
})

test('waitForEstate: spør til boet er opprettet; gir opp etter forsøkene; ukjent ordre stopper med en gang', async () => {
  const sleep = async () => {}
  let n = 0
  let confirm = async () => (++n < 3 ? { status: 'pending' } : { status: 'completed', estate_id: 'e1' })
  assert.deepEqual(await waitForOrder(confirm, 'o', { sleep }), { status: 'completed', estate_id: 'e1' })
  assert.equal(n, 3)

  n = 0
  confirm = async () => { n++; return { status: 'pending' } }
  assert.equal((await waitForOrder(confirm, 'o', { tries: 4, sleep })).status, 'pending')
  assert.equal(n, 4)

  n = 0
  confirm = async () => { n++; const e = new Error('x'); e.code = 'not_found'; throw e }
  assert.equal((await waitForOrder(confirm, 'o', { sleep })).status, 'failed')
  assert.equal(n, 1)
})
