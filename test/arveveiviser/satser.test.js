// Satser som endres hvert år: G (1. mai), gebyrene hos domstolene og gravferdsstønaden (fra 1. januar).
// Testen feiler når en sats er for gammel, så den blir oppdatert. Fristene er satt etter at de nye satsene
// normalt er kjent, så andre endringer ikke stopper i påvente av dem.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { G_TABLE } from '../../public/arveveiviser/grunnbelop.js'

const today = new Date()
const monthsSince = iso => {
  const d = new Date(iso + 'T00:00:00Z')
  return (today.getUTCFullYear() - d.getUTCFullYear()) * 12 + today.getUTCMonth() - d.getUTCMonth()
}
// Etter 1. mars skal satsene for året være lagt inn (gebyrene publiseres i januar).
const yearOfRates = today.getUTCMonth() >= 2 ? today.getUTCFullYear() : today.getUTCFullYear() - 1

test('G: siste beløp er fra trygdeoppgjøret i år eller i fjor (høyst 13 måneder gammelt)', () => {
  const latest = G_TABLE[G_TABLE.length - 1]
  assert.ok(monthsSince(latest.from) <= 13, `G fra ${latest.from} er for gammel. Legg inn nytt grunnbeløp fra nav.no i public/arveveiviser/grunnbelop.js`)
})

test('G-tabellen står i rekkefølge, ett beløp per år', () => {
  for (let i = 1; i < G_TABLE.length; i++) {
    assert.ok(G_TABLE[i].from > G_TABLE[i - 1].from)
    assert.ok(G_TABLE[i].value > G_TABLE[i - 1].value)
  }
})

test('gebyrene hos domstolene er for inneværende år (fra 1. mars)', () => {
  const m = readFileSync('public/arveveiviser/rules.js', 'utf8').match(/Gebyrene gjelder (\d{4})/)
  assert.ok(m, 'merknaden «Gebyrene gjelder <år>» mangler i rules.js')
  assert.ok(Number(m[1]) >= yearOfRates, `Gebyrene er fra ${m[1]}. Kontroller dem på domstol.no og oppdater rules.js`)
})

test('gravferdsstønaden er for inneværende år (fra 1. mars)', () => {
  const src = readFileSync('public/arveveiviser/sections.js', 'utf8')
  for (const name of ['MAKS', 'PAR']) {
    const m = src.match(new RegExp(`GS_${name}_(\\d{4}) = '([\\d ]+) kr'`))
    assert.ok(m, `GS_${name}_<år> mangler i sections.js`)
    assert.ok(Number(m[1]) >= yearOfRates, `Gravferdsstønaden (GS_${name}) er fra ${m[1]}. Kontroller beløpet på nav.no/gravferd og oppdater sections.js`)
  }
})

test('grensen for par er fribeløpet pluss maksbeløpet (nav.no/gravferd)', () => {
  const src = readFileSync('public/arveveiviser/sections.js', 'utf8')
  const kr = name => Number(src.match(new RegExp(`GS_${name}_\\d{4} = '([\\d ]+) kr'`))[1].replace(/ /g, ''))
  assert.equal(kr('PAR'), 2 * kr('MAKS'))
})
