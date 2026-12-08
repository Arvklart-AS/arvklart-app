// stripe-webhook: bare signerte varsler, betalt økt oppretter boet, varige feil gir 200 (ingen nye forsøk),
// forbigående feil gir 500 (Stripe prøver igjen).
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'

const TS = !!process.features?.typescript
const mod = TS ? await import('../../../supabase/functions/_shared/betaling/stripeWebhook.ts') : null
const skip = !TS && 'Node uten TypeScript-støtte'

const json = (body, status = 200) => new Response(JSON.stringify(body), { status })
const ORDER = '0f0f0f0f-0000-4000-8000-000000000001'
const event = (type, object = {}) => ({ id: 'evt_1', type, data: { object: { id: 'cs_1', client_reference_id: ORDER, status: 'complete', payment_status: 'paid', amount_total: 199000, currency: 'nok', ...object } } })

function setup({ secret = 'whsec_x', valid = true, completeError = null } = {}) {
  const calls = []
  const deps = {
    json, secret,
    verify: async (payload, header) => { calls.push(['verify', header]); return valid },
    completeOrder: async (id, s) => { calls.push(['complete', id, s.id]); if (completeError) throw new Error(completeError); return 'estate-1' },
    closeOrder: async (id, sid, status) => { calls.push(['close', id, sid, status]) },
    log: line => calls.push(['log', line]),
  }
  return { deps, calls }
}
const post = body => new Request('https://x/functions/v1/stripe-webhook', { method: 'POST', headers: { 'Stripe-Signature': 't=1,v1=abc' }, body: JSON.stringify(body) })

describe('stripe-webhook', { skip }, () => {
  test('betalt økt (completed og async_payment_succeeded) oppretter boet for ordren', async () => {
    for (const type of ['checkout.session.completed', 'checkout.session.async_payment_succeeded']) {
      const { deps, calls } = setup()
      const res = await mod.handleStripeWebhook(post(event(type)), deps)
      assert.equal(res.status, 200)
      assert.deepEqual(calls.find(c => c[0] === 'complete'), ['complete', ORDER, 'cs_1'])
      assert.equal(calls.find(c => c[0] === 'verify')[1], 't=1,v1=abc')
    }
  })

  test('ugyldig signatur eller manglende hemmelighet: avvist uten at noe gjøres', async () => {
    let { deps, calls } = setup({ valid: false })
    let res = await mod.handleStripeWebhook(post(event('checkout.session.completed')), deps)
    assert.equal(res.status, 400)
    assert.ok(!calls.some(c => c[0] === 'complete'))

    ;({ deps, calls } = setup({ secret: '' }))
    res = await mod.handleStripeWebhook(post(event('checkout.session.completed')), deps)
    assert.equal(res.status, 503)
    assert.ok(!calls.some(c => c[0] === 'verify' || c[0] === 'complete'))
  })

  test('ikke betalt ennå, eller ikke et bo (ingen eller ugyldig ordre-ID): ingen bo', async () => {
    for (const obj of [{ payment_status: 'unpaid' }, { client_reference_id: null }, { client_reference_id: 'annet-salg-42' }]) {
      const { deps, calls } = setup()
      const res = await mod.handleStripeWebhook(post(event('checkout.session.completed', obj)), deps)
      assert.equal(res.status, 200)
      assert.ok(!calls.some(c => c[0] === 'complete'), JSON.stringify(obj))
    }
  })

  test('utløpt og feilet betaling lukker ordren; andre hendelser ignoreres', async () => {
    let { deps, calls } = setup()
    await mod.handleStripeWebhook(post(event('checkout.session.expired', { status: 'expired', payment_status: 'unpaid' })), deps)
    assert.deepEqual(calls.find(c => c[0] === 'close'), ['close', ORDER, 'cs_1', 'expired'])

    ;({ deps, calls } = setup())
    await mod.handleStripeWebhook(post(event('checkout.session.async_payment_failed', { payment_status: 'unpaid' })), deps)
    assert.deepEqual(calls.find(c => c[0] === 'close'), ['close', ORDER, 'cs_1', 'failed'])

    ;({ deps, calls } = setup())
    const res = await mod.handleStripeWebhook(post(event('charge.refunded')), deps)
    assert.equal(res.status, 200)
    assert.ok(!calls.some(c => c[0] === 'complete' || c[0] === 'close'))
  })

  test('varig feil (feil beløp, demokonto, ukjent ordre) gir 200 og logges for oppfølging; annen feil gir 500', async () => {
    for (const code of ['amount_mismatch', 'demo_user', 'order_not_found', 'session_mismatch']) {
      const { deps, calls } = setup({ completeError: code })
      const res = await mod.handleStripeWebhook(post(event('checkout.session.completed')), deps)
      assert.equal(res.status, 200, code)
      assert.ok(calls.some(c => c[0] === 'log' && c[1].includes(code) && c[1].includes('FØLG OPP')), code)
    }
    const { deps } = setup({ completeError: 'connection refused' })
    const res = await mod.handleStripeWebhook(post(event('checkout.session.completed')), deps)
    assert.equal(res.status, 500)
  })
})
