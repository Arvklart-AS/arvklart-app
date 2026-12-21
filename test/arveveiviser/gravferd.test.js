// Sjanse-sjekken for gravferdsstønad (sections.js) mot reglene på nav.no/gravferd (lest 20.12.2026):
// enslig får ingen behovsprøvd stønad fra 30 898 kr i formue, par fra 61 796 kr samlet, og under 18 år behovsprøves ikke.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pageSections } from '../../public/arveveiviser/sections.js'

const { gsVerdict, GS_QUESTIONS } = pageSections(false)

test('under 18 år: ingen behovsprøving, og sjekken slutter etter første spørsmål', () => {
  const v = gsVerdict({ under18: 'Ja' })
  assert.equal(v.type, 'full')
  assert.match(v.text, /blir ikke gravferdsstønaden behovsprøvd/)
  assert.ok(GS_QUESTIONS[0].endIf({ under18: 'Ja' }))
})

test('formue over grensen gir «Trolig ingen gravferdsstønad», aldri et redusert beløp', () => {
  for (const partner of ['Ja', 'Nei']) {
    for (const forsikring of [undefined, 'Ja', 'Nei', 'Vet ikke']) {
      const v = gsVerdict({ under18: 'Nei', partner, formue: 'Ja', forsikring })
      assert.equal(v.type, 'none')
      assert.match(v.title, /ingen gravferdsstønad/)
      assert.match(v.text, partner === 'Ja' ? /61 796 kr/ : /30 898 kr/)
    }
  }
  assert.ok(GS_QUESTIONS.find(q => q.key === 'formue').endIf({ formue: 'Ja' }))
})

test('spørsmålet om formue bruker grensen for par når avdøde var gift eller samboer', () => {
  const q = GS_QUESTIONS.find(q => q.key === 'formue')
  assert.match(q.text({ partner: 'Ja' }), /til sammen 61 796 kr/)
  assert.match(q.text({ partner: 'Nei' }), /30 898 kr/)
  assert.doesNotMatch(q.text({ partner: 'Nei' }), /61 796/)
})

test('under grensen: forsikring gir redusert beløp, «vet ikke» gir usikkert, ellers trolig stønad', () => {
  assert.equal(gsVerdict({ under18: 'Nei', partner: 'Nei', formue: 'Nei', forsikring: 'Ja' }).type, 'partial')
  assert.equal(gsVerdict({ under18: 'Nei', partner: 'Nei', formue: 'Vet ikke', forsikring: 'Nei' }).type, 'uncertain')
  assert.equal(gsVerdict({ under18: 'Nei', partner: 'Ja', formue: 'Nei', forsikring: 'Vet ikke' }).type, 'uncertain')
  const v = gsVerdict({ under18: 'Nei', partner: 'Nei', formue: 'Nei', forsikring: 'Nei' })
  assert.equal(v.type, 'full')
  assert.match(v.text, /trekkes fra/)
})

test('alle svar som kan gi stønad, nevner søknadsfristen på 6 måneder', () => {
  for (const a of [{ under18: 'Ja' }, { under18: 'Nei', partner: 'Nei', formue: 'Nei', forsikring: 'Ja' }, { under18: 'Nei', partner: 'Ja', formue: 'Vet ikke' }, { under18: 'Nei', partner: 'Ja', formue: 'Nei', forsikring: 'Nei' }]) {
    assert.match(gsVerdict(a).text, /6 måneder fra begravelsen eller bisettelsen/)
  }
})
