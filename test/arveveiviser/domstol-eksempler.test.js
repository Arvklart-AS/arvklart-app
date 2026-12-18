// Domstolenes regneeksempler («Eksempler på utregning av arv», domstol.no, lest 18.12.2026), regnet med motoren.
// Eksemplene bruker G = 106 399 kr (fra 1. mai 2021); her settes dødsdatoen slik at veiviseren bruker samme G.
// Domstolene skriver at grunnbeløpet endres hvert år, så beløpene i eksemplene er bare riktige med den G-en.
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { child, sibling, married, single, run, byRelation } from './helpers.js'

const DEATH = '2021-06-01'
const G2021 = 106399

describe('Domstolenes eksempler: ektefelle og særkullsbarn (skifte)', () => {
  const kari = total => married({
    deathDate: DEATH, hasChildren: 'yes', children: [child({ name: 'Anne', common: 'no' }), child({ name: 'Pål', common: 'no' })],
    assets: { bank: String(total), funeral: '60000' },
  })
  test('formue 865 000: Kari arver alt (372 500) som minstearv', () => {
    const r = run(kari(865000))
    assert.equal(r.G.value, G2021)
    assert.equal(r.skifte.E, 372500)
    assert.equal(r.skifte.partner.amount, 372500)
    assert.ok(byRelation(r, 'Barn').every(p => p.amount === 0) || byRelation(r, 'Barn').length === 0)
  })
  test('formue 1 000 000: Kari får 4 G (425 596), barna 7 202 hver', () => {
    const r = run(kari(1000000))
    assert.equal(r.skifte.E, 440000)
    assert.equal(r.skifte.partner.amount, 425596)
    assert.deepEqual(byRelation(r, 'Barn').map(p => p.amount), [7202, 7202])
  })
  test('formue 4 000 000: Kari får 1/4 (485 000), barna 727 500 hver', () => {
    const r = run(kari(4000000))
    assert.equal(r.skifte.partner.amount, 485000)
    assert.deepEqual(byRelation(r, 'Barn').map(p => p.amount), [727500, 727500])
  })
})

describe('Domstolenes eksempler: ektefelle uten barn', () => {
  test('Per arver alt fordi 440 000 er mindre enn 6 G (638 394)', () => {
    const r = run(married({ deathDate: DEATH, hasChildren: 'no', parents: 'none', hasSiblings: 'yes', siblings: [sibling(), sibling()], assets: { bank: '1000000', funeral: '60000' } }))
    assert.equal(r.skifte.E, 440000)
    assert.equal(r.skifte.partner.amount, 440000)
    assert.ok(r.skifte.partnerTakesAll)
  })
})

describe('Domstolenes eksempler: søsken og nevøer', () => {
  test('Åse får 1 200 000, Gerds sønner 600 000 hver, Karin (død uten barn) ingenting', () => {
    const r = run(single({
      deathDate: DEATH, hasChildren: 'no', parents: 'none', hasSiblings: 'yes',
      siblings: [sibling({ name: 'Karin', alive: 'no', children: '0' }), sibling({ name: 'Gerd', alive: 'no', children: '2' }), sibling({ name: 'Åse' })],
      deeperSiblingDescendants: 'no',
      assets: { bank: '2650000', funeral: '250000' },
    }))
    assert.equal(r.skifte.E, 2400000)
    assert.deepEqual(byRelation(r, 'Søsken').map(p => p.amount), [1200000])
    assert.deepEqual(byRelation(r, 'Nevø/niese').map(p => p.amount), [600000, 600000])
  })
})
