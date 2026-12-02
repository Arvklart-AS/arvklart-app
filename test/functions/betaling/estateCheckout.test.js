// estate-checkout: betaling for nye bo. Bare innloggede (ikke demo), prisen fra STRIPE_PRICE_ID, bare tillatte
// tilbakeadresser, boet opprettes bare når Stripe sier betalt, og ingen ser andres ordre.
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'

const TS = !!process.features?.typescript
const mod = TS ? await import('../../../supabase/functions/_shared/betaling/estateCheckout.ts') : null
const skip = !TS && 'Node uten TypeScript-støtte'

const json = (body, status = 200) => new Response(JSON.stringify(body), { status })
const preflight = req => (req.method === 'OPTIONS' ? new Response('ok') : null)
const ORDER = '0f0f0f0f-0000-4000-8000-000000000001'
const USER = { id: 'u1', email: 'kari@test.no', app_metadata: {} }
const MONA = { id: 'u-mona', email: 'mona.demo@arvklart.no', app_metadata: { arvklart_demo: 'mona' } }

function setup({ user = USER, priceId = 'price_bo', stripe = 'ok', session = {}, order = null, origins = ['https://www.arvklart.no', 'https://arvklart-*.vercel.app'] } = {}) {
  const calls = []
  const deps = {
    preflight, json,
    getUser: async () => user,
    isDemo: u => !!u?.app_metadata?.arvklart_demo,
    priceId,
    allowedOrigins: origins,
    stripe: stripe === null ? null : {
      createCheckoutSession: async (params, key) => {
        calls.push(['create', params, key])
        if (stripe === 'fail') throw new Error('No such price: price_bo')
        return { id: 'cs_1', url: 'https://checkout.stripe.com/c/cs_1', amount_total: 199000, currency: 'NOK' }
      },
      getCheckoutSession: async id => { calls.push(['get', id]); return { id, status: 'complete', payment_status: 'paid', amount_total: 199000, currency: 'nok', ...session } },
    },
    createOrder: async o => { calls.push(['order', o]); return { id: ORDER } },
    attachSession: async (id, s) => { calls.push(['attach', id, s]); return true },
    getOrder: async id => { calls.push(['getOrder', id]); return order },
    completeOrder: async (id, s) => { calls.push(['complete', id, s.id]); return 'estate-1' },
    closeOrder: async (id, sid, status) => { calls.push(['close', id, sid, status]) },
    log: () => {},
  }
  return { deps, calls }
}
const post = (body, origin = 'https://www.arvklart.no') =>
  new Request('https://x/functions/v1/estate-checkout', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const create = (extra = {}) => ({ action: 'create', name: '  Boet etter mormor ', description: 'Huset i Bergen', source: 'app', lang: 'nb', ...extra })
const pending = (extra = {}) => ({ id: ORDER, user_id: 'u1', status: 'pending', source: 'app', stripe_session_id: 'cs_1', estate_id: null, ...extra })

describe('estate-checkout', { skip }, () => {
  test('create: ordre, Checkout-økt med prisen fra Stripe og tilbake til samme adresse; beløpet lagres på ordren', async () => {
    const { deps, calls } = setup()
    const res = await mod.handleEstateCheckout(post(create()), deps)
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { url: 'https://checkout.stripe.com/c/cs_1', order_id: ORDER })
    assert.deepEqual(calls[0], ['order', { user_id: 'u1', estate_name: 'Boet etter mormor', estate_description: 'Huset i Bergen', source: 'app' }])
    const [, params, key] = calls.find(c => c[0] === 'create')
    assert.equal(key, `estate-order-${ORDER}`)
    assert.equal(params.mode, 'payment')
    assert.deepEqual(params.line_items, [{ price: 'price_bo', quantity: 1 }])
    assert.equal(params.success_url, `https://www.arvklart.no/app?betaling=fullfort&ordre=${ORDER}`)
    assert.equal(params.cancel_url, `https://www.arvklart.no/app?betaling=avbrutt&ordre=${ORDER}`)
    assert.equal(params.client_reference_id, ORDER)
    assert.equal(params.customer_email, 'kari@test.no')
    // Parameterne fra Checkout Studio (docs/stripe-betaling.md)
    for (const [k, v] of Object.entries({ ui_mode: 'hosted_page', billing_address_collection: 'auto', allow_promotion_codes: false, submit_type: 'auto', integration_identifier: 'hosted_web_0002', origin_context: 'web' })) assert.equal(params[k], v, k)
    assert.deepEqual(params.phone_number_collection, { enabled: false })
    assert.deepEqual(params.automatic_tax, { enabled: false })
    assert.equal(params.payment_method_collection, undefined, 'payment_method_collection gjelder bare abonnement')
    // Boets navn og beskrivelse sendes ikke til Stripe
    assert.ok(!JSON.stringify(params).includes('mormor') && !JSON.stringify(params).includes('Bergen'))
    assert.deepEqual(calls.find(c => c[0] === 'attach'), ['attach', ORDER, { session_id: 'cs_1', amount: 199000, currency: 'nok' }])
  })

  test('create fra veiviseren på en forhåndsvisning: tilbake til /veiviser på samme adresse, engelsk betalingsside', async () => {
    const { deps, calls } = setup()
    const res = await mod.handleEstateCheckout(post(create({ source: 'veiviser', lang: 'en' }), 'https://arvklart-git-orjan-stripe.vercel.app'), deps)
    assert.equal(res.status, 200)
    const [, params] = calls.find(c => c[0] === 'create')
    assert.ok(params.success_url.startsWith('https://arvklart-git-orjan-stripe.vercel.app/veiviser?betaling=fullfort'))
    assert.equal(params.locale, 'en')
  })

  test('avvist: ikke innlogget, demokonto, ukjent adresse, tomt eller for langt navn – uten ordre og uten Stripe', async () => {
    for (const [opts, body, origin, status, code] of [
      [{ user: null }, create(), undefined, 401, 'not_logged_in'],
      [{ user: MONA }, create(), undefined, 403, 'demo'],
      [{}, create(), 'https://evil.example', 400, 'bad_origin'],
      [{}, create(), 'https://arvklart-x.vercel.app.evil.example', 400, 'bad_origin'],
      [{}, create(), 'https://arvklart-a.b.vercel.app', 400, 'bad_origin'],
      [{}, create({ name: '   ' }), undefined, 400, 'bad_input'],
      [{}, create({ name: 'x'.repeat(201) }), undefined, 400, 'bad_input'],
      [{}, create({ description: 'x'.repeat(501) }), undefined, 400, 'bad_input'],
    ]) {
      const { deps, calls } = setup(opts)
      const res = await mod.handleEstateCheckout(post(body, origin), deps)
      assert.equal(res.status, status, `${code} ${origin}`)
      assert.equal((await res.json()).code, code)
      assert.ok(!calls.some(c => c[0] === 'order' || c[0] === 'create'), `${code}: ordre eller Stripe-kall`)
    }
  })

  test('uten nøkkel eller pris: betaling er ikke tilgjengelig (503)', async () => {
    for (const opts of [{ stripe: null }, { priceId: '' }]) {
      const { deps } = setup(opts)
      const res = await mod.handleEstateCheckout(post(create()), deps)
      assert.equal(res.status, 503)
      assert.equal((await res.json()).code, 'payment_unavailable')
    }
  })

  test('Stripe feiler: ordren markeres som feilet, og Stripes melding sendes ikke til nettleseren', async () => {
    const { deps, calls } = setup({ stripe: 'fail' })
    const res = await mod.handleEstateCheckout(post(create()), deps)
    assert.equal(res.status, 502)
    const body = await res.json()
    assert.deepEqual(body, { code: 'stripe_error' })
    assert.deepEqual(calls.find(c => c[0] === 'close'), ['close', ORDER, null, 'failed'])
  })

  test('confirm: betalt økt oppretter boet; allerede opprettet gir samme bo uten Stripe-kall', async () => {
    let { deps, calls } = setup({ order: pending() })
    let res = await mod.handleEstateCheckout(post({ action: 'confirm', order_id: ORDER }), deps)
    assert.deepEqual(await res.json(), { status: 'completed', estate_id: 'estate-1', source: 'app' })
    assert.deepEqual(calls.find(c => c[0] === 'complete'), ['complete', ORDER, 'cs_1'])

    ;({ deps, calls } = setup({ order: pending({ status: 'completed', estate_id: 'estate-9' }) }))
    res = await mod.handleEstateCheckout(post({ action: 'confirm', order_id: ORDER }), deps)
    assert.deepEqual(await res.json(), { status: 'completed', estate_id: 'estate-9', source: 'app' })
    assert.ok(!calls.some(c => c[0] === 'get' || c[0] === 'complete'))
  })

  test('confirm: ikke betalt gir pending uten bo; utløpt økt lukker ordren', async () => {
    let { deps, calls } = setup({ order: pending(), session: { status: 'open', payment_status: 'unpaid' } })
    let res = await mod.handleEstateCheckout(post({ action: 'confirm', order_id: ORDER }), deps)
    assert.equal((await res.json()).status, 'pending')
    assert.ok(!calls.some(c => c[0] === 'complete'))

    ;({ deps, calls } = setup({ order: pending(), session: { status: 'complete', payment_status: 'unpaid' } }))
    res = await mod.handleEstateCheckout(post({ action: 'confirm', order_id: ORDER }), deps)
    assert.equal((await res.json()).status, 'pending')
    assert.ok(!calls.some(c => c[0] === 'complete'))

    ;({ deps, calls } = setup({ order: pending(), session: { status: 'expired', payment_status: 'unpaid' } }))
    res = await mod.handleEstateCheckout(post({ action: 'confirm', order_id: ORDER }), deps)
    assert.equal((await res.json()).status, 'expired')
    assert.deepEqual(calls.find(c => c[0] === 'close'), ['close', ORDER, 'cs_1', 'expired'])
  })

  test('confirm: en annen brukers ordre, ukjent ordre og ugyldig id gir ingenting', async () => {
    let { deps, calls } = setup({ order: pending({ user_id: 'u2' }) })
    let res = await mod.handleEstateCheckout(post({ action: 'confirm', order_id: ORDER }), deps)
    assert.equal(res.status, 404)
    assert.ok(!calls.some(c => c[0] === 'get' || c[0] === 'complete'))

    ;({ deps } = setup({ order: null }))
    res = await mod.handleEstateCheckout(post({ action: 'confirm', order_id: ORDER }), deps)
    assert.equal(res.status, 404)

    ;({ deps, calls } = setup({ order: pending() }))
    res = await mod.handleEstateCheckout(post({ action: 'confirm', order_id: "x' or 1=1" }), deps)
    assert.equal(res.status, 400)
    assert.ok(!calls.some(c => c[0] === 'getOrder'))
  })

  test('originAllowed: eksakt adresse, og stjerne bare for ett ledd uten punktum', () => {
    const list = ['https://www.arvklart.no', 'https://arvklart-*.vercel.app']
    assert.equal(mod.originAllowed('https://www.arvklart.no', list), true)
    assert.equal(mod.originAllowed('https://arvklart.no', list), false)
    assert.equal(mod.originAllowed('https://arvklart-abc123-team.vercel.app', list), true)
    assert.equal(mod.originAllowed('https://arvklart-x.evil.vercel.app', list), false)
    assert.equal(mod.originAllowed('https://evil.no', list), false)
    assert.equal(mod.originAllowed(null, list), false)
  })
})
