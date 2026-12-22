// Protokollen som PDF (src/lib/fordeling/distributionPdf.js): riktig status, delvis fordeling og vannmerke
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildDistributionPdf } from '../../../src/lib/fordeling/distributionPdf.js'
import { summarizeDistribution } from '../../../src/lib/fordeling/distributionSummary.js'

const members = [{ user_id: 'k', profiles: { display_name: 'Kari' } }, { user_id: 'l', profiles: { display_name: 'Lars' } }]
const heirs = [{ id: 'K', name: 'Kari', user_id: 'k' }, { id: 'L', name: 'Lars', user_id: 'l' }]
const items = [
  { id: 'a', title: 'Gyngestol', status: 'assigned', assigned_heir_id: 'K', agreed_value: 3000, interests: [] },
  { id: 'b', title: 'Symaskin', disposition: 'donate', interests: [] },
  { id: 'c', title: 'Maleri', interests: [{ user_id: 'k' }, { user_id: 'l' }] },
]
const textOf = doc => doc.output()

test('utkast: vannmerke, delvis fordeling og det som ikke er avklart står for seg', () => {
  const pdf = textOf(buildDistributionPdf({ estateName: 'Testbo', summary: summarizeDistribution({ items, members, heirs }), kind: 'draft' }))
  for (const s of ['UTKAST', 'Delvis fordeling', 'Ikke avklart', 'Gyngestol', 'Gis bort', 'Maleri', 'BankID', 'kontrollert dem', 'Kari']) assert.ok(pdf.includes(s), `mangler «${s}»`)
})

test('papirversjon har signaturfelt; endelig versjon sier registrert godkjenning', () => {
  const summary = summarizeDistribution({ items: items.slice(0, 2), members, heirs })
  const paper = textOf(buildDistributionPdf({ estateName: 'Testbo', summary, kind: 'paper', deciders: [{ name: 'Kari' }, { name: 'Lars' }] }))
  assert.ok(paper.includes('Ikke godkjent digitalt') && paper.includes('Signatur og dato'))
  assert.ok(!paper.includes('Delvis fordeling'))
  const final = textOf(buildDistributionPdf({ estateName: 'Testbo', summary, kind: 'final', deciders: [{ name: 'Kari', statusText: 'Godkjent' }] }))
  assert.ok(final.includes('registrert sin godkjenning i Arvklart') && !final.includes('UTKAST') && !/elektronisk(e)? signatur/.test(final))
})

test('ubesvart står som ubesvart, aldri som «ingen ønsker den»', () => {
  const list = [...items, { id: 'd', title: 'Lampe', interests: [] }, { id: 'e', title: 'Kommode', interests: [] }]
  const passes = [{ item_id: 'e', user_id: 'k' }, { item_id: 'e', user_id: 'l' }]
  const pdf = textOf(buildDistributionPdf({ estateName: 'Testbo', summary: summarizeDistribution({ items: list, members, heirs, passes }), kind: 'draft' }))
  // Tankestreken kommer ikke med i PDF-teksten, derfor \s+.?
  assert.match(pdf, /Lampe\s+.?\s*ingen har meldt ønske ennå; ikke alle har svart/)
  assert.match(pdf, /Kommode\s+.?\s*alle har sagt nei takk; ikke bestemt/)
  assert.ok(!pdf.includes('ingen ønsker den'))
})

test('personer på listen som ikke er med i boet, nevnes i utkastet, men ikke fra øyeblikksbildet', async () => {
  const { snapshotInput } = await import('../../../src/lib/fordeling/distributionSummary.js')
  const hs = [...heirs, { id: 'G', name: 'Gunn', email: 'gunn@x', relationship: 'Barn' }]
  const live = textOf(buildDistributionPdf({ estateName: 'Testbo', summary: summarizeDistribution({ items, members, heirs: hs, passes: [] }), kind: 'draft' }))
  assert.match(live, /Gunn står på listen, men er ikke med i boet i Arvklart/)
  const snap = textOf(buildDistributionPdf({ estateName: 'Testbo', summary: summarizeDistribution(snapshotInput({ heirs: hs, items: [] })), kind: 'final' }))
  assert.doesNotMatch(snap, /ikke med i boet/)
})

test('protokollen viser metoden, antall loddtrekninger og tildeling til seg selv, fra loggen', async () => {
  const { assignmentNotes } = await import('../../../src/lib/fordeling/distributionSummary.js')
  const events = [
    { id: 1, item_id: 'a', kind: 'lottery_draw', created_at: '2026-12-01T10:00:00Z', data: {} },
    { id: 2, item_id: 'a', kind: 'lottery_draw', created_at: '2026-12-01T10:01:00Z', data: {} },
    { id: 3, item_id: 'a', kind: 'assigned', actor: 'k', created_at: '2026-12-01T10:02:00Z', data: { method: 'lottery', to: 'k' } },
    // Etter at forslaget ble lagt frem: tas ikke med i protokollen fra øyeblikksbildet
    { id: 4, item_id: 'a', kind: 'lottery_draw', created_at: '2026-12-05T10:00:00Z', data: {} },
  ]
  const notes = assignmentNotes(events, { before: '2026-12-02T00:00:00Z' })
  assert.deepEqual(notes.get('a'), { method: 'lottery', draws: 2, self: true, warnings: [] })
  assert.equal(assignmentNotes(events).get('a').draws, 3)
  const pdf = textOf(buildDistributionPdf({ estateName: 'Testbo', summary: summarizeDistribution({ items, members, heirs }), kind: 'draft', notes }))
  assert.ok(pdf.includes('loddtrekning, trukket 2 ganger, tildelt av mottakeren selv'))
  // Uten logg (eldre tildelinger) står gjenstanden som før
  const plain = textOf(buildDistributionPdf({ estateName: 'Testbo', summary: summarizeDistribution({ items, members, heirs }), kind: 'draft' }))
  assert.doesNotMatch(plain, /loddtrekning, trukket/)
})

test('protokollen viser varslene administrator bekreftet ved tildelingen (20261220120000)', async () => {
  const { assignmentNotes, noteText } = await import('../../../src/lib/fordeling/distributionSummary.js')
  const notes = assignmentNotes([{ id: 1, item_id: 'a', kind: 'assigned', actor: 'k', created_at: '2026-12-01T10:00:00Z',
    data: { method: 'manual', to: 'k', warnings: ['pending', 'others_want', 'self', 'outside'] } }])
  assert.equal(noteText(notes.get('a')),
    'tildelt manuelt, tildelt av mottakeren selv, andre ønsket den også, før alle hadde svart, bekreftet uten svar fra personer utenfor boet')
  // Eldre tildelinger uten varsler: bare metoden
  assert.equal(noteText(assignmentNotes([{ id: 1, item_id: 'b', kind: 'assigned', data: { method: 'single' } }]).get('b')), 'bare én ønsket den')
})

test('testamenterte gjenstander: egen del med mottaker og merknad, og forbeholdet', () => {
  const list = [...items, { id: 't', title: 'Lommeur', status: 'active', bequest_name: 'Ola Nordmann', bequest_note: 'Testament punkt 2', agreed_value: 2000, interests: [] }]
  const pdf = textOf(buildDistributionPdf({ estateName: 'Testbo', summary: summarizeDistribution({ items: list, members, heirs }), kind: 'draft' }))
  assert.match(pdf, /Testamenterte gjenstander/)
  assert.match(pdf, /Lommeur/)
  assert.match(pdf, /Ola Nordmann \\\(står ikke på listen\\\)/)
  assert.match(pdf, /Testament punkt 2/)
  assert.match(pdf, /Arvklart vurderer ikke testamentet/)
  const without = textOf(buildDistributionPdf({ estateName: 'Testbo', summary: summarizeDistribution({ items, members, heirs }), kind: 'draft' }))
  assert.doesNotMatch(without, /Testamenterte gjenstander/)
})

test('krav på eierskap: egen del med på vent og hører ikke til boet, begrunnelse og forbeholdet', () => {
  const list = [...items,
    { id: 'v', title: 'Lommeur', status: 'active', ownership_status: 'disputed', interests: [] },
    { id: 'n', title: 'Speil', status: 'active', ownership_status: 'not_estate', interests: [] }]
  const claims = [{ id: 'c1', item_id: 'v', claimant_heir_id: 'L', reason: 'Mor ga meg det', status: 'open', proposed_outcome: 'accepted' },
    { id: 'c2', item_id: 'n', claimant_name: 'Naboen', reason: 'Lånt', status: 'accepted' }]
  const pdf = textOf(buildDistributionPdf({ estateName: 'Testbo', summary: summarizeDistribution({ items: list, members, heirs, claims }), kind: 'draft' }))
  for (const s of ['Krav på eierskap', 'På vent, ikke avklart', 'Lommeur', 'Mor ga meg det', 'Foreslått, ikke bekreftet', 'Hører ikke til boet', 'Speil', 'vurderer ikke hvem som eier'])
    assert.ok(pdf.includes(s), `mangler «${s}»`)
  assert.match(pdf, /Naboen \\\(står ikke på listen\\\)/)
  const without = textOf(buildDistributionPdf({ estateName: 'Testbo', summary: summarizeDistribution({ items, members, heirs }), kind: 'draft' }))
  assert.ok(!without.includes('Krav på eierskap'))
})

test('tidligere gaver: egen del per person med detaljer, merknad og forbeholdet', () => {
  const gifts = [{ id: 'g1', heir_id: 'L', description: 'Penger til bolig', given_year: 2015, value_then: null, advance: 'oral', note: 'Brev fra mor' }]
  const pdf = textOf(buildDistributionPdf({ estateName: 'Testbo', summary: summarizeDistribution({ items, members, heirs, priorGifts: gifts }), kind: 'draft' }))
  for (const s of ['Tidligere gaver', 'Penger til bolig', 'verdi ukjent', 'arvelateren sa muntlig', 'Brev fra mor', 'trekker ingenting fra']) assert.ok(pdf.includes(s), `mangler «${s}»`)
  const without = textOf(buildDistributionPdf({ estateName: 'Testbo', summary: summarizeDistribution({ items, members, heirs }), kind: 'draft' }))
  assert.ok(!without.includes('Tidligere gaver'))
})
