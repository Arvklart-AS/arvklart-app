// Stripe uten SDK: skjemakoding, kall mot API-et og kontroll av webhook-signaturen (supabase/functions/_shared/betaling/stripe.ts).
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'

const TS = !!process.features?.typescript
const mod = TS ? await import('../../../supabase/functions/_shared/betaling/stripe.ts') : null
const skip = !TS && 'Node uten TypeScript-støtte'

const SECRET = 'whsec_test_hemmelig'
const sign = (payload, t, secret = SECRET) => crypto.createHmac('sha256', secret).update(`${t}.${payload}`).digest('hex')

describe('stripe', { skip }, () => {
  test('skjemakoding: nestede objekter og lister som Stripe vil ha dem', () => {
    const out = mod.formEncode({ mode: 'payment', line_items: [{ price: 'price_1', quantity: 1 }], metadata: { order_id: 'o1' }, skip: undefined, allow_promotion_codes: false })
    assert.equal(out.toString(), 'mode=payment&line_items%5B0%5D%5Bprice%5D=price_1&line_items%5B0%5D%5Bquantity%5D=1&metadata%5Border_id%5D=o1&allow_promotion_codes=false')
  })

  test('kall: hemmelig nøkkel i Authorization, idempotensnøkkel, og Stripes feilmelding blir en StripeError', async () => {
    const seen = []
    const fetchOk = async (url, init) => { seen.push({ url, init }); return new Response(JSON.stringify({ id: 'cs_1', url: 'https://checkout.stripe.com/c/1' }), { status: 200 }) }
    const s = await mod.stripeClient('sk_test_x', fetchOk).createCheckoutSession({ mode: 'payment' }, 'estate-order-1')
    assert.equal(s.id, 'cs_1')
    assert.equal(seen[0].url, 'https://api.stripe.com/v1/checkout/sessions')
    assert.equal(seen[0].init.headers.Authorization, 'Bearer sk_test_x')
    assert.equal(seen[0].init.headers['Idempotency-Key'], 'estate-order-1')
    assert.equal(seen[0].init.body, 'mode=payment')

    const fetchErr = async () => new Response(JSON.stringify({ error: { message: 'No such price', code: 'resource_missing' } }), { status: 400 })
    await assert.rejects(mod.stripeClient('sk', fetchErr).getCheckoutSession('cs_x'), err => err instanceof mod.StripeError && err.status === 400 && err.code === 'resource_missing')
  })

  test('isPaid: bare fullført og betalt', () => {
    assert.equal(mod.isPaid({ id: 'a', status: 'complete', payment_status: 'paid' }), true)
    assert.equal(mod.isPaid({ id: 'a', status: 'complete', payment_status: 'unpaid' }), false)
    assert.equal(mod.isPaid({ id: 'a', status: 'open', payment_status: 'paid' }), false)
    assert.equal(mod.isPaid(null), false)
  })

  test('signatur: riktig godtas, også med flere v1; feil hemmelighet, endret innhold, gammelt tidsstempel og mangler avvises', async () => {
    const payload = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed' })
    const t = 1_800_000_000
    const ok = `t=${t},v1=${sign(payload, t)}`
    assert.equal(await mod.verifyStripeSignature(payload, ok, SECRET, t), true)
    assert.equal(await mod.verifyStripeSignature(payload, `t=${t},v1=${'0'.repeat(64)},v1=${sign(payload, t)}`, SECRET, t), true)
    assert.equal(await mod.verifyStripeSignature(payload, `t=${t},v1=${sign(payload, t, 'whsec_annen')}`, SECRET, t), false)
    assert.equal(await mod.verifyStripeSignature(payload + ' ', ok, SECRET, t), false)
    assert.equal(await mod.verifyStripeSignature(payload, ok, SECRET, t + 301), false)
    assert.equal(await mod.verifyStripeSignature(payload, `t=${t},v0=${sign(payload, t)}`, SECRET, t), false)
    assert.equal(await mod.verifyStripeSignature(payload, null, SECRET, t), false)
    assert.equal(await mod.verifyStripeSignature(payload, ok, '', t), false)
  })
})
