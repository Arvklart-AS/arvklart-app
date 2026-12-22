// Oversikt over fordelingen slik den står nå (F5): per arving, gjenstander ingen vil ha og det som ikke er
// avklart. Ren logikk (testes med node --test). Brukes av /estate/:id/fordeling og protokollen (PDF).
//
// Verdiutjevningen er beslutningsstøtte, ikke en juridisk fasit. Den regnes bare av kjente fordelingsverdier;
// gjenstander uten verdi telles for seg og regnes aldri som 0 kr.
import { L } from '../oversettelse/lang.js'
import { formatNOK } from '../oversettelse/format.js'
import { itemValue, confirmedWeights } from './distribution.js'
import { recipientsOf, recipientOf, recipientsWithoutAccount } from './recipients.js'
import { outsideFor, proxySummary } from '../bo/heirResponses.js'
import { pendingMembersFor } from '../bo/estateProgress.js'
import { inPlay, isBequeathed, bequestRecipient } from './bequest.js'
import { giftsByHeir } from './priorGifts.js'
import { isDisputed, isNotEstate, activeClaim, claimant, spouseKind } from './ownership.js'

// passes («nei takk») skiller «alle har sagt nei takk» fra «ikke alle har svart». Uten passes (øyeblikksbildet av et
// forslag lagrer dem ikke) regnes en gjenstand uten ønsker som ubesvart: manglende svar er aldri «nei takk».
// priorGifts (tidligere gaver, priorGifts.js) står for seg per person og endrer aldri summene eller avviket.
// claims (krav på eierskap, ownership.js): gjenstander noen gjør krav på, står på vent og er ikke avklart;
// gjenstander som ikke hører til boet, står for seg. Ingen av dem regnes med i summene.
export function summarizeDistribution({ items = [], members = [], heirs = [], estate = null, passes = null, priorGifts = [], claims = [] }) {
  // Per person på listen som kan få gjenstander (også uten konto). Brukerrollen teller ikke: en administrator
  // vises bare når hen står på listen. Fra eldre data kan en tildeling peke på en konto uten person på
  // listen; den vises da under kontonavnet, så ingenting forsvinner.
  const accountName = id => members.find(m => m.user_id === id)?.profiles?.display_name || L('tidligere medlem', 'former member')
  const people = recipientsOf(heirs)
  const assigned = items.filter(i => i.status === 'assigned')
  const extra = []
  for (const i of assigned) {
    const h = recipientOf(i, heirs)
    if (h && !people.includes(h) && !extra.includes(h)) extra.push(h)
  }
  const orphanAccounts = [...new Set(assigned.filter(i => !recipientOf(i, heirs)).map(i => i.assigned_to || null))]

  const perHeir = [
    ...[...people, ...extra].map(h => {
      const mine = assigned.filter(i => recipientOf(i, heirs)?.id === h.id)
      return { heir_id: h.id, user_id: h.user_id || null, name: h.name, items: mine, receives: people.includes(h) }
    }),
    // Tildelt en konto uten bekreftet person på listen (eldre tildeling, eller kontoen er slettet)
    ...orphanAccounts.map(uid => ({ heir_id: null, user_id: uid, unconfirmed: true,
      name: uid ? accountName(uid) : L('Konto som er slettet', 'Deleted account'),
      items: assigned.filter(i => !recipientOf(i, heirs) && (i.assigned_to || null) === uid), receives: false })),
  ].map(h => {
    const known = h.items.filter(i => itemValue(i) !== null)
    return { ...h, sum: known.reduce((a, i) => a + itemValue(i), 0), unknown: h.items.length - known.length }
  })
  const totalKnown = perHeir.reduce((a, h) => a + h.sum, 0)
  // Avvik regnes bare mot arveandeler administratoren har bekreftet for innbo og løsøre. Uten dem antar vi ikke
  // like andeler (ektefelle, felleseie og testament kan gi helt andre andeler): share, target og diff er null.
  const weights = confirmedWeights(heirs, estate)
  for (const h of perHeir) {
    const share = weights ? (weights[h.heir_id] || 0) : null
    h.share = share
    h.target = share === null ? null : Math.round(totalKnown * share)
    h.diff = share === null ? null : Math.round(h.sum - h.target)
  }

  // Testamenterte gjenstander fordeles ikke og står for seg, utenfor summene (bequest.js)
  const bequeathed = items.filter(i => i.status !== 'assigned' && isBequeathed(i)).map(item => {
    const r = bequestRecipient(item, heirs)
    return { item, name: r.name, outside: r.outside, note: item.bequest_note || null }
  })
  // Krav på eierskap: på vent (ikke avklart) eller hører ikke til boet (avklart, fordeles ikke)
  const claimRow = item => {
    const c = activeClaim(item, claims)
    const who = claimant(c, heirs)
    return { item, name: who?.name || L('ukjent', 'unknown'), outside: !!who?.outside, reason: c?.reason || null,
      proposed: c?.proposed_outcome || null, spouse: c?.kind === 'spouse_right',
      // Ektefelle, samboer eller ikke avklart (relasjonen på listen), bare ved ektefellens rett
      spouseKind: c?.kind === 'spouse_right' ? spouseKind(who?.heir?.relationship) || 'unclear' : null }
  }
  const disputed = items.filter(i => i.status !== 'assigned' && isDisputed(i)).map(claimRow)
  const notEstate = items.filter(i => i.status !== 'assigned' && isNotEstate(i)).map(claimRow)
  const open = items.filter(inPlay)
  const unwanted = open.filter(i => !i.interests?.length)
  const byDisp = d => unwanted.filter(i => (i.disposition || null) === d)
  const pending = open.filter(i => i.interests?.length)
  // Uten disponering: «alle har sagt nei takk» bare når alle medlemmer som skal ta stilling, har sagt det, og ingen
  // mottaker står utenfor boet (de har ikke kunnet svare). Ellers er gjenstanden ubesvart.
  // Bare med dagens medlemmer og svar (passes); øyeblikksbildet har ikke medlemslisten
  // Svar som er registrert for en person uten konto (heirResponses.js), gjelder som personens eget
  const allOutside = Array.isArray(passes) ? recipientsWithoutAccount(members, heirs) : []
  const withoutAccount = Array.isArray(passes) ? outsideFor(allOutside, open, passes) : []
  const allSaidNo = i => Array.isArray(passes) && !outsideFor(allOutside, [i], passes).length && pendingMembersFor(i, members, passes, heirs).length === 0
  const noDecision = byDisp(null)
  const undecided = noDecision.filter(allSaidNo)
  const unanswered = noDecision.filter(i => !allSaidNo(i))
  return {
    perHeir, totalKnown, weighted: !!weights,
    unwanted: { sell: byDisp('sell'), donate: byDisp('donate'), discard: byDisp('discard'), undecided },
    unanswered, // ingen har sagt «vil ha», men ikke alle har svart (eller det er ukjent)
    withoutAccount, // mottakere som ikke er med i boet og ikke har kunnet svare
    // [{ heir_id, name, count, by }]: svar registrert for personer uten konto, og hvem som registrerte dem
    proxyAnswers: Array.isArray(passes) ? proxySummary(items, passes, heirs, members) : [],
    pending, // ønsket av noen, men ikke tildelt ennå
    bequeathed, // [{ item, name, outside, note }]: testamentert, fordeles ikke og regnes ikke med i summene
    disputed, // [{ item, name, outside, reason, proposed }]: noen gjør krav på den, står på vent
    notEstate, // [{ item, name, outside, reason }]: hører ikke til boet ifølge familien, regnes ikke med
    priorGifts: giftsByHeir(priorGifts, heirs), // [{ heir_id, name, gifts }]: opplysninger, trekkes aldri fra
    complete: pending.length === 0 && noDecision.length === 0 && disputed.length === 0,
    hasRecipients: people.length > 0,
    itemCount: items.length,
  }
}

// «ca. 4 000 kr mer enn sin andel» – bare som beslutningsstøtte, og bare med bekreftede andeler (ellers null).
// Små avvik (under 2 % av totalen eller 100 kr) regnes som på linje.
export function diffText(h, { totalKnown }) {
  if (h.diff === null || h.diff === undefined) return null
  const of = L('sin andel', 'their share')
  const tolerance = Math.max(100, totalKnown * 0.02)
  if (Math.abs(h.diff) <= tolerance) return L(`på linje med ${of}`, `in line with ${of}`)
  const amount = formatNOK(Math.abs(h.diff))
  return h.diff > 0 ? L(`ca. ${amount} mer enn ${of}`, `about ${amount} more than ${of}`) : L(`ca. ${amount} mindre enn ${of}`, `about ${amount} less than ${of}`)
}

// Et godkjent forslag lagrer tilstanden (distribution_versions.snapshot). Dette gjør den om til samme
// form som summarizeDistribution bruker, så protokollen lages fra det som faktisk ble godkjent.
export function snapshotInput(snapshot = {}) {
  // Nye øyeblikksbilder har personene (heirs) og assigned_heir_id. Eldre har kontonavn (member_names) og
  // assigned_to; de brukes bare som reserve for tildelinger som ikke kan kobles til en person.
  const names = snapshot.member_names || {}
  return {
    items: (snapshot.items || []).map(i => ({ ...i, interests: Array.from({ length: i.wanted_by || 0 }, () => ({})) })),
    members: Object.entries(names).map(([user_id, display_name]) => ({ user_id, profiles: { display_name } })),
    heirs: snapshot.heirs || [],
    estate: { shares_confirmed: snapshot.shares_confirmed, split_mode: snapshot.split_mode },
    priorGifts: snapshot.prior_gifts || [], // bare i forslag fra bo med gaver (20261222120000)
  }
}

// Hvordan hver gjenstand ble tildelt, fra fordelingsloggen (estate_events: 'assigned' og 'lottery_draw'), til
// protokollen: metoden i siste tildeling, hvor mange ganger det er trukket lodd, og om den som tildelte, selv er
// mottakeren. before (ISO-tid) tar bare med hendelser fram til forslaget ble lagt frem (øyeblikksbildet).
export function assignmentNotes(events = [], { before = null } = {}) {
  const notes = new Map()
  const upTo = e => !before || !e.created_at || e.created_at <= before
  const ordered = [...events].filter(upTo).sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')) || (a.id || 0) - (b.id || 0))
  for (const e of ordered) {
    if (!e.item_id) continue
    const n = notes.get(e.item_id) || { method: null, draws: 0, self: false, warnings: [] }
    if (e.kind === 'lottery_draw') n.draws += 1
    if (e.kind === 'assigned') {
      n.method = e.data?.method || null
      n.self = !!e.actor && !!e.data?.to && e.actor === e.data.to
      // Varslene administrator bekreftet (20261220120000); eldre tildelinger har ingen
      n.warnings = Array.isArray(e.data?.warnings) ? e.data.warnings : []
    }
    notes.set(e.item_id, n)
  }
  return notes
}

const METHOD_TEXT = {
  manual: () => L('tildelt manuelt', 'assigned manually'),
  single: () => L('bare én ønsket den', 'only one person wanted it'),
  lottery: () => L('loddtrekning', 'lottery'),
  snake: () => L('vekslende runder', 'alternating rounds'),
  equal: () => L('jevn verdifordeling', 'even value split'),
  spouse_right: () => L('gjenlevende ektefelle eller samboer overtok den (arveloven §§ 113–114 eller husstandsfellesskapsloven § 2, bekreftet av en annen beslutningstaker)', 'the surviving spouse or cohabitant took it over (Inheritance Act sections 113–114 or Joint Household Act section 2, confirmed by another decision-maker)'),
}

// «loddtrekning, trukket 3 ganger» – eller null når loggen ikke sier noe (eldre tildelinger)
export function noteText(n) {
  if (!n) return null
  const parts = []
  if (n.method && METHOD_TEXT[n.method]) parts.push(METHOD_TEXT[n.method]())
  if (n.draws > 1) parts.push(L(`trukket ${n.draws} ganger`, `drawn ${n.draws} times`))
  if (n.self) parts.push(L('tildelt av mottakeren selv', 'assigned by the recipient themselves'))
  const w = n.warnings || []
  if (w.includes('others_want')) parts.push(L('andre ønsket den også', 'others wanted it too'))
  if (w.includes('pending')) parts.push(L('før alle hadde svart', 'before everyone had answered'))
  if (w.includes('outside')) parts.push(L('bekreftet uten svar fra personer utenfor boet', 'confirmed without answers from people outside the estate'))
  return parts.length ? parts.join(', ') : null
}
