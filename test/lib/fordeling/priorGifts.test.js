// Tidligere gaver (src/lib/fordeling/priorGifts.js): tekst, gruppering, skjema og hvem som kan endre
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { advanceText, advanceLabel, giftDetails, giftsByHeir, givenBefore2021, priorGiftDisclaimer, readGiftForm, giftForm, canEditGift } from '../../../src/lib/fordeling/priorGifts.js'

const heirs = [{ id: 'K', name: 'Kari' }, { id: 'L', name: 'Lars' }]
const nbsp = s => s.replace(/\u00a0/g, ' ')

test('detaljene sier år, verdi da og arvelaterens beskjed; ukjent sies med ord, aldri 0 kr', () => {
  assert.equal(nbsp(giftDetails({ given_year: 2015, value_then: 250000, advance: 'written' })), '2015 · 250 000 kr da · arvelateren sa skriftlig at den skal trekkes fra arven')
  assert.equal(giftDetails({ given_year: null, value_then: null, advance: 'unknown' }), 'år ukjent · verdi ukjent · ukjent om den skal trekkes fra')
  assert.equal(giftDetails({ given_year: 2022, value_then: 0, advance: 'no' }), '2022 · verdi ukjent · arvelateren sa at den ikke skal trekkes fra')
  assert.equal(advanceText('oral'), 'arvelateren sa muntlig at den skal trekkes fra arven')
  assert.equal(advanceText('noe annet'), 'ukjent om den skal trekkes fra')
  assert.deepEqual(['written', 'oral', 'no', 'unknown'].map(advanceLabel), ['Ja, skriftlig', 'Ja, muntlig', 'Nei', 'Vet ikke'])
})

test('gruppert per person i listens rekkefølge; gaver til en som er fjernet, kommer til slutt', () => {
  const gifts = [{ id: 1, heir_id: 'L', description: 'Bil' }, { id: 2, heir_id: 'K', description: 'Penger' }, { id: 3, heir_id: 'X', description: 'Klokke' }, { id: 4, heir_id: 'L', description: 'Hytteandel' }]
  const groups = giftsByHeir(gifts, heirs)
  assert.deepEqual(groups.map(g => [g.name, g.gifts.map(x => x.id)]), [['Kari', [2]], ['Lars', [1, 4]], ['Person som er fjernet fra listen', [3]]])
  assert.deepEqual(giftsByHeir([], heirs), [])
})

test('gaver før 2021 kjennes igjen (andre regler, arveloven § 180)', () => {
  assert.equal(givenBefore2021({ given_year: 2020 }), true)
  assert.equal(givenBefore2021({ given_year: 2021 }), false)
  assert.equal(givenBefore2021({ given_year: null }), false)
})

test('forbeholdet sier at ingenting trekkes fra, at det avhenger av arvelaterens beskjed og tidspunktet, og råder til juridisk hjelp', () => {
  const t = priorGiftDisclaimer()
  for (const s of ['trekker ingenting fra', 'hva arvelateren bestemte', 'før 2021', 'juridisk råd']) assert.ok(t.includes(s), `mangler «${s}»`)
})

test('skjemaet: person og beskrivelse kreves; år og verdi er valgfrie, men må være gyldige; 0 kr godtas ikke', () => {
  const base = { heirId: 'K', description: '  Penger til bolig ', year: '', value: '', advance: 'oral', note: ' ' }
  assert.deepEqual(readGiftForm(base, { thisYear: 2026 }), { ok: true, value: { heirId: 'K', description: 'Penger til bolig', year: null, value: null, advance: 'oral', note: null } })
  assert.deepEqual(readGiftForm({ ...base, year: '2015', value: '250 000 kr', note: 'Brev' }, { thisYear: 2026 }).value, { heirId: 'K', description: 'Penger til bolig', year: 2015, value: 250000, advance: 'oral', note: 'Brev' })
  assert.equal(readGiftForm({ ...base, heirId: '' }).ok, false)
  assert.equal(readGiftForm({ ...base, description: '   ' }).ok, false)
  assert.equal(readGiftForm({ ...base, year: '15' }, { thisYear: 2026 }).ok, false)
  assert.equal(readGiftForm({ ...base, year: '2027' }, { thisYear: 2026 }).ok, false)
  assert.equal(readGiftForm({ ...base, year: '1899' }, { thisYear: 2026 }).ok, false)
  assert.equal(readGiftForm({ ...base, value: '0' }).ok, false)
  assert.equal(readGiftForm({ ...base, value: 'mye' }).ok, false)
  assert.equal(readGiftForm({ ...base, advance: 'kanskje' }).value.advance, 'unknown')
  assert.equal(readGiftForm({ ...base, description: 'x'.repeat(301) }).ok, false)
})

test('skjemaet fylles ut fra en lagret gave, og en tom gave gir et tomt skjema', () => {
  assert.deepEqual(giftForm({ heir_id: 'L', description: 'Bil', given_year: 2019, value_then: 80000.4, advance: 'no', note: null }),
    { heirId: 'L', description: 'Bil', year: '2019', value: '80000', advance: 'no', note: '' })
  assert.deepEqual(giftForm(), { heirId: '', description: '', year: '', value: '', advance: 'unknown', note: '' })
})

test('den som registrerte gaven, og administrator, kan endre den; ingen i demoen', () => {
  const g = { created_by: 'u1' }
  assert.equal(canEditGift(g, { userId: 'u1', isAdmin: false, isDemo: false }), true)
  assert.equal(canEditGift(g, { userId: 'u2', isAdmin: false, isDemo: false }), false)
  assert.equal(canEditGift(g, { userId: 'u2', isAdmin: true, isDemo: false }), true)
  assert.equal(canEditGift(g, { userId: 'u1', isAdmin: true, isDemo: true }), false)
  assert.equal(canEditGift({ created_by: null }, { userId: null, isAdmin: false, isDemo: false }), false)
})
