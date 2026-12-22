// Tekst for fordelingsloggen (src/lib/fordeling/eventText.js)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DELETED_USER, eventText, makeNameOf } from '../../../src/lib/fordeling/eventText.js'

const nameOf = makeNameOf([{ user_id: 'a', profiles: { display_name: 'Kari' } }, { user_id: 'b', profiles: { display_name: 'Lars' } }])

test('tildeling, angring og loddtrekning med navn og metode', () => {
  assert.equal(eventText({ kind: 'assigned', actor: 'b', data: { to: 'a', method: 'lottery' } }, nameOf), 'Lars tildelte gjenstanden til Kari (etter loddtrekning)')
  assert.equal(eventText({ kind: 'unassigned', actor: 'b', data: { from: 'a' } }, nameOf), 'Lars angret tildelingen til Kari')
  assert.equal(eventText({ kind: 'lottery_draw', actor: 'b', data: { candidates: ['a', 'b'], winner: 'a', draw_no: 2 } }, nameOf), 'Loddtrekning nr. 2 blant Kari, Lars: Kari ble trukket')
})

test('tildeling til personen på listen: navnet fra listen, også uten konto og etter kontosletting', () => {
  assert.equal(eventText({ kind: 'assigned', actor: 'b', data: { to: null, heir_id: 'g', name: 'Gunn', method: 'manual' } }, nameOf), 'Lars tildelte gjenstanden til Gunn (valgt av administrator)')
  assert.equal(eventText({ kind: 'unassigned', actor: 'b', data: { from: null, heir_id: 'g', name: 'Gunn' } }, nameOf), 'Lars angret tildelingen til Gunn')
  assert.equal(eventText({ kind: 'lottery_draw', actor: 'b', data: { candidates: ['a', 'b'], winner: DELETED_USER, winner_name: 'Kari', draw_no: 1 } }, nameOf), 'Loddtrekning nr. 1 blant Kari, Lars: Kari ble trukket')
  assert.equal(eventText({ kind: 'heir_receives_set', actor: 'b', data: { name: 'Advokat Rolf', value: true } }, nameOf), 'Lars registrerte at Advokat Rolf kan få gjenstander')
})

test('ønsker og nei takk; ukjente og slettede brukere får en fast tekst', () => {
  assert.equal(eventText({ kind: 'wish_added', actor: 'a', data: { user_id: 'a' } }, nameOf), 'Kari ønsker denne')
  assert.equal(eventText({ kind: 'pass_added', actor: 'x', data: { user_id: 'x' } }, nameOf), 'tidligere medlem sa nei takk')
  assert.equal(eventText({ kind: 'wish_removed', actor: null, data: { user_id: DELETED_USER } }, nameOf), 'slettet bruker trakk ønsket sitt')
})

test('fordelingsverdi og arveandeler', () => {
  assert.match(eventText({ kind: 'agreed_value_set', actor: 'b', data: { value: 1200, source: 'ai' } }, nameOf), /^Lars satte fordelingsverdi .*1.?200.* fra AI-anslaget$/)
  assert.equal(eventText({ kind: 'agreed_value_set', actor: 'b', data: { value: null } }, nameOf), 'Lars fjernet fordelingsverdien')
  assert.equal(eventText({ kind: 'shares_unconfirmed', actor: null, data: { reason: 'heirs_changed' } }, nameOf), 'Bekreftelsen av arveandelene ble nullstilt fordi arvelisten ble endret')
})

test('tildeling før alle hadde svart (20261023): antallet som ikke hadde svart, aldri «nei takk» eller «samtykke»', () => {
  const t = eventText({ kind: 'assigned', actor: 'b', data: { name: 'Gunn', method: 'manual', pending_responses: ['a', 'x'] } }, nameOf)
  assert.equal(t, 'Lars tildelte gjenstanden til Gunn (valgt av administrator) før alle hadde svart (2 hadde ikke svart)')
  assert.doesNotMatch(t, /nei takk|samtykke|godtatt/)
  assert.equal(eventText({ kind: 'assigned', actor: 'b', data: { name: 'Gunn', method: 'single', pending_responses: [] } }, nameOf), 'Lars tildelte gjenstanden til Gunn (den eneste som ønsket den)')
})

test('fjerning av medlem og tilgang igjen (20261202120000): navnet fra arvelisten, siden den fjernede ikke er medlem lenger', () => {
  assert.equal(eventText({ kind: 'member_removed', actor: 'b', data: { user_id: 'x', heirs: [{ heir_id: 'g', name: 'Gunn' }] } }, nameOf),
    'Lars fjernet Gunn fra boet. Gunn kan ikke bli med igjen før tilgangen gis tilbake')
  assert.equal(eventText({ kind: 'member_removed', actor: 'b', data: { user_id: 'a', heirs: [] } }, nameOf), 'Lars fjernet Kari fra boet')
  assert.equal(eventText({ kind: 'member_access_restored', actor: 'b', data: { heir_id: 'g', name: 'Gunn' } }, nameOf),
    'Lars ga Gunn tilgang igjen; personen kan bli med via invitasjonen')
})

test('historikken sier hvilke varsler som ble bekreftet ved tildelingen (20261220120000)', () => {
  const nameOf = id => ({ a: 'Kari', b: 'Lars' })[id] || 'en arving'
  const t = eventText({ kind: 'assigned', actor: 'b', data: { to: 'b', name: 'Lars', method: 'manual', warnings: ['others_want', 'outside', 'self'] } }, nameOf)
  assert.match(t, /selv om andre også ønsket den/)
  assert.match(t, /bekreftet at personer på listen som ikke er med i boet, er spurt/)
})

test('testament registrert, endret og fjernet', () => {
  assert.equal(eventText({ kind: 'bequest_set', actor: 'a', data: { name: 'Lars', outside: false, previous: null } }, nameOf), 'Kari registrerte at gjenstanden er testamentert til Lars')
  assert.equal(eventText({ kind: 'bequest_set', actor: 'a', data: { name: 'Kirkens Bymisjon', outside: true, previous: { heir_id: 'x' } } }, nameOf), 'Kari endret testamentet: gjenstanden er testamentert til Kirkens Bymisjon (står ikke på listen)')
  assert.equal(eventText({ kind: 'bequest_cleared', actor: 'b', data: {} }, nameOf), 'Lars fjernet merket om at gjenstanden er testamentert')
  // Krav på eierskap (20261223120000)
  assert.equal(eventText({ kind: 'claim_added', actor: 'a', data: { name: 'Naboen', outside: true, reason: 'Lånt' } }, nameOf), 'Kari registrerte at Naboen (står ikke på listen) gjør krav på gjenstanden: «Lånt». Den står på vent.')
  assert.equal(eventText({ kind: 'claim_outcome_proposed', actor: 'a', data: { name: 'Lars', outcome: 'accepted' } }, nameOf), 'Kari foreslo at kravet fra Lars godtas: gjenstanden hører ikke til boet')
  assert.equal(eventText({ kind: 'claim_confirmed', actor: 'b', data: { name: 'Lars', outcome: 'rejected' } }, nameOf), 'Lars bekreftet at kravet fra Lars avvises: gjenstanden fordeles som før')
  assert.equal(eventText({ kind: 'claim_withdrawn', actor: 'b', data: { name: 'Lars' } }, nameOf), 'Lars trakk kravet fra Lars. Gjenstanden fordeles som før.')
  // Ektefellens rett (20261224120000); fra 20261226120000 står relasjonen i hendelsen, eldre hendelser har den ikke
  assert.equal(eventText({ kind: 'claim_added', actor: 'a', data: { name: 'Siv', kind: 'spouse_right', reason: 'Innbo', relationship: 'Ektefelle / registrert partner' } }, nameOf), 'Kari registrerte at Siv (ektefelle) vil overta gjenstanden etter arveloven §§ 113–114: «Innbo». Den står på vent.')
  assert.equal(eventText({ kind: 'claim_added', actor: 'a', data: { name: 'Vera', kind: 'spouse_right', reason: 'Innbo', relationship: 'Samboer' } }, nameOf), 'Kari registrerte at Vera (samboer) vil overta gjenstanden etter husstandsfellesskapsloven § 2: «Innbo». Den står på vent.')
  assert.equal(eventText({ kind: 'claim_added', actor: 'a', data: { name: 'Siv', kind: 'spouse_right', reason: 'Innbo' } }, nameOf), 'Kari registrerte at Siv (ektefelle eller samboer) vil overta gjenstanden etter arveloven §§ 113–114 eller husstandsfellesskapsloven § 2: «Innbo». Den står på vent.')
  assert.equal(eventText({ kind: 'claim_confirmed', actor: 'b', data: { name: 'Vera', kind: 'spouse_right', outcome: 'accepted', relationship: 'Samboer' } }, nameOf), 'Lars bekreftet at Vera (samboer) overtar gjenstanden')
  assert.equal(eventText({ kind: 'assigned', actor: 'b', data: { name: 'Siv', method: 'spouse_right' } }, nameOf), 'Lars tildelte gjenstanden til Siv (gjenlevende ektefelle eller samboer overtar (arveloven §§ 113–114 eller husstandsfellesskapsloven § 2))')
})

test('tidligere gave registrert, endret og fjernet', () => {
  assert.equal(eventText({ kind: 'gift_added', actor: 'a', data: { name: 'Lars', description: 'Bil' } }, nameOf), 'Kari registrerte en tidligere gave til Lars: Bil')
  assert.equal(eventText({ kind: 'gift_changed', actor: 'b', data: { name: 'Lars', description: 'Bil' } }, nameOf), 'Lars endret en tidligere gave til Lars: Bil')
  assert.equal(eventText({ kind: 'gift_removed', actor: 'a', data: { previous: { name: 'Lars', description: 'Bil' } } }, nameOf), 'Kari fjernet en tidligere gave til Lars: Bil')
})
