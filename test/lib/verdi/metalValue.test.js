// Lagring av familiens svar på «Er det ekte sølv?» (src/lib/verdi/metalValue.js). Selve utregningen
// ligger i supabase/functions/_shared/verdi/metalValue.ts og testes i test/functions/verdi/metalValue.test.js.
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { metalValue, withMetalAnswer, STAMP_CHOICES, parseMetal } from '../../../src/lib/verdi/metalValue.js'

const prices = { date: '2026-11-20', currency: 'NOK', unit: 'g', silver: 10, gold: 1000 }
const today = new Date('2026-11-23T12:00:00Z')

describe('withMetalAnswer: svaret lagres som tekst og som tall', () => {
  const rec = { v: 2, ai: { identification: { material: { value: 'Forsølvet metall', basis: 'probable' } } }, corrections: {} }

  test('finhet og vekt lagres som tall ved siden av teksten', () => {
    const next = withMetalAnswer(rec, { text: 'Sølv 830S, 166 g', kind: 'silver', fineness: 830, grams: 166 }, 'u1', '2026-11-30T00:00:00Z')
    assert.equal(next.corrections.material.value, 'Sølv 830S, 166 g')
    assert.deepEqual(next.corrections.metal, { kind: 'silver', fineness: 830, grams: 166, by: 'u1', at: '2026-11-30T00:00:00Z' })
    assert.equal(metalValue(next, { prices, today }).value, 1380)
  })

  test('uten finhet eller vekt lagres bare teksten', () => {
    const next = withMetalAnswer(rec, { text: 'Sølv med stempel' }, 'u1')
    assert.equal(next.corrections.material.value, 'Sølv med stempel')
    assert.equal(next.corrections.metal, undefined)
    assert.equal(metalValue(next, { prices, today }), null)
  })

  test('et vagere svar fjerner et tidligere talsvar, så det ikke blir stående', () => {
    const answered = withMetalAnswer(rec, { text: 'Sølv 830S, 166 g', kind: 'silver', fineness: 830, grams: 166 }, 'u1')
    const plated = withMetalAnswer(answered, { text: 'Forsølvet (plett)' }, 'u1')
    assert.equal(plated.corrections.metal, undefined, 'gammel metallverdi skal ikke overleve «forsølvet»')
    assert.equal(metalValue(plated, { prices, today }), null)
  })

  test('uendret svar gir ingen ny lagring', () => {
    const once = withMetalAnswer(rec, { text: 'Forsølvet (plett)' }, 'u1', '2026-11-30T00:00:00Z')
    assert.equal(withMetalAnswer(once, { text: 'Forsølvet (plett)' }, 'u1', '2026-11-30T00:00:00Z'), null)
  })

  test('stemplene familien kan velge, gir alle en finhet metalValue godtar', () => {
    for (const [kind, choices] of Object.entries(STAMP_CHOICES)) {
      for (const c of choices) {
        const next = withMetalAnswer(rec, { text: `${kind} ${c.stamp}, 10 g`, kind, fineness: c.fineness, grams: 10 }, 'u1')
        assert.ok(metalValue(next, { prices, today }), `${kind} ${c.stamp}`)
      }
    }
    // Stemplene skal også kunne leses ut av teksten, for svar lagret før denne endringen
    assert.equal(parseMetal('Sølv 830S, 10 g').fineness, 830)
    assert.equal(parseMetal('Gull 14K, 10 g').fineness, 585)
  })
})
