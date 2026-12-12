// De fire stegene i et bo, slik appen viser dem på oversikten, i fremdriftslinjen øverst på stegsidene og i
// statuspanelet bak navneknappen: 01 Bo og familie, 02 Gjenstander, 03 Fordel, 04 Protokoll og godkjenning.
// Ren logikk uten Supabase og React (testet i test/lib/bo/estateSteps.test.js).
//
// Hvert steg har en fremdrift (fill, 0–100) for hele familien og en status for brukeren selv:
// 'todo' (noe venter på deg), 'wait' (du venter på andre) eller 'ok' (ferdig). Steget dere er på (current),
// er det første som ikke er ferdig.
//
// extras er { members, passes, heirs } fra loadStatusExtras(), eller null mens de lastes.
// approval er approvalSummary() fra src/lib/fordeling/approval.js, eller null mens den lastes.
import { ADVISOR_RELATIONSHIPS, decidingMembers, getUndecided, isContested } from './estateProgress.js'
import { L } from '../oversettelse/lang.js'

const norm = e => (e || '').trim().toLowerCase()
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`
const items = n => count(n, L('gjenstand', 'item'), L('gjenstander', 'items'))
const pct = (part, whole) => (whole ? Math.round(part / whole * 100) : 0)

// Adressen til hvert steg i boet
export const stepPath = (estateId, key) => `/estate/${estateId}/${{ family: 'heirs', items: 'gjenstander', distribute: 'conflicts', record: 'fordeling' }[key]}`

// Det som er felles for stegene, regnet ut én gang
export function estateFacts({ userId, items: all = [], extras }) {
  const members = extras?.members || [], passes = extras?.passes || [], heirs = (extras?.heirs || []).filter(h => !h.access_removed_at)
  const open = all.filter(i => i.status !== 'assigned')
  const undecided = extras ? getUndecided(all, members, passes, heirs) : []
  const deciding = extras ? decidingMembers(members, heirs) : []
  const missing = undecided.reduce((s, u) => s + u.items.length, 0)
  const mine = undecided.find(u => u.member.user_id === userId)?.items.length || 0
  const contested = open.filter(isContested)
  const single = open.filter(i => i.interests?.length === 1)
  const unwanted = open.filter(i => !i.interests?.length && !i.disposition)
  const recipients = heirs.filter(h => (h.receives_items ?? !ADVISOR_RELATIONSHIPS.includes(h.relationship)) === true)
  const memberEmails = new Set(members.map(m => norm(m.profiles?.email)).filter(Boolean))
  const invited = heirs.filter(h => h.email)
  const joined = invited.filter(h => h.user_id || memberEmails.has(norm(h.email)))
  return {
    ready: !!extras,
    total: all.length,
    openCount: open.length,
    decisions: deciding.length * open.length,
    missing,
    mine,
    othersMissing: missing - mine,
    allAnswered: !!extras && all.length > 0 && missing === 0,
    contested: contested.length,
    myContested: contested.filter(i => i.interests.some(x => x.user_id === userId)).length,
    single: single.length,
    unwanted: unwanted.length,
    unresolved: contested.length + single.length + unwanted.length,
    recipients: recipients.length,
    invited: invited.length,
    notJoined: invited.length - joined.length,
  }
}

const st = (kind, text, short) => ({ kind, text, short: short || text })

// De fire stegene: [{ key, n, title, short, desc, path, fill, status: { kind, text, short } }]
export function estateSteps({ estateId, userId, items: all = [], extras, approval, isAdmin }) {
  const f = estateFacts({ userId, items: all, extras })
  const loading = st('wait', L('Henter status …', 'Loading status …'), '…')

  // 01 Bo og familie: hvem som kan få gjenstander, og at alle med e-post har blitt med
  const familyFill = !f.recipients ? 0 : f.invited ? pct(f.invited - f.notJoined, f.invited) : 100
  const family = !f.ready ? loading
    : !f.recipients ? (isAdmin ? st('todo', L('Legg inn arvingene', 'Add the heirs')) : st('wait', L('Venter på administrator', 'Waiting for the administrator'), L('Venter', 'Waiting')))
    : f.notJoined ? st(isAdmin ? 'todo' : 'wait', L(`${count(f.notJoined, 'arving', 'arvinger')} har ikke blitt med`, `${count(f.notJoined, 'heir has', 'heirs have')} not joined`), L(`${f.notJoined} ikke med`, `${f.notJoined} not joined`))
    : st('ok', L('Ferdig', 'Done'))

  // 02 Gjenstander: alle legger inn og svarer «Vil ha» eller «Nei takk»
  const itemsFill = !f.total ? 0 : f.decisions ? pct(f.decisions - f.missing, f.decisions) : 100
  const itemsStatus = !f.ready ? loading
    : !f.total ? st('todo', L('Legg inn gjenstandene', 'Add the items'))
    : f.mine ? st('todo', L(`${items(f.mine)} venter på deg`, `${items(f.mine)} waiting for you`), items(f.mine))
    : f.missing ? st('wait', L('Du er ferdig. Venter på andre', 'You are done. Waiting for others'), L('Venter på andre', 'Waiting for others'))
    : st('ok', L('Ferdig', 'Done'))

  // 03 Fordel: det flere ønsker, det én ønsker og det ingen vil ha
  const distFill = f.allAnswered ? pct(f.total - f.unresolved, f.total) : 0
  const dist = !f.ready ? loading
    : !f.allAnswered ? st('wait', L('Starter når alle har svart', 'Starts when everyone has answered'), L('Venter', 'Waiting'))
    : !f.unresolved ? st('ok', L('Ferdig', 'Done'))
    : isAdmin ? st('todo', L(`${f.unresolved} ikke avklart`, `${f.unresolved} not settled`))
    : f.myContested ? st('todo', L(`${f.myContested} ønskes også av andre`, `${f.myContested} also wanted by others`), L(`${f.myContested} ønskes av flere`, `${f.myContested} contested`))
    : st('wait', L(`${f.unresolved} ikke avklart`, `${f.unresolved} not settled`), L('Venter', 'Waiting'))
  const distDone = f.allAnswered && !f.unresolved

  // 04 Protokoll og godkjenning
  const a = approval || null
  const recordFill = a?.state === 'approved' ? 100 : a && ['pending', 'objected', 'not_digitally_approvable'].includes(a.state) ? pct(a.approved, a.total) : 0
  const record = !f.ready || !a ? loading
    : a.state === 'approved' ? st('ok', L('Godkjent', 'Approved'))
    : a.needsMyResponse ? st('todo', L('Du må godkjenne', 'You need to approve'))
    : ['pending', 'objected', 'not_digitally_approvable'].includes(a.state) ? st('wait', a.isDecider ? L('Du har godkjent', 'You have approved') : L('Venter på godkjenning', 'Waiting for approval'))
    : a.state === 'outdated' ? (isAdmin ? st('todo', L('Legg frem på nytt', 'Propose again')) : st('wait', L('Venter på nytt forslag', 'Waiting for a new proposal'), L('Venter', 'Waiting')))
    : distDone ? (isAdmin ? st('todo', L('Klar til å legges frem', 'Ready to be proposed'), L('Klar', 'Ready')) : st('wait', L('Venter på forslaget', 'Waiting for the proposal'), L('Venter', 'Waiting')))
    : st('wait', L('Venter', 'Waiting'))

  return [
    { key: 'family', n: '01', title: L('Bo og familie', 'Estate and family'), short: L('Bo og familie', 'Family'), desc: L('Hvem som arver, hvem som godkjenner, og invitasjoner.', 'Who inherits, who approves, and invitations.'), fill: familyFill, status: family },
    { key: 'items', n: '02', title: L('Gjenstander', 'Items'), short: L('Gjenstander', 'Items'), desc: L('Legg inn alle gjenstandene som skal fordeles, og registrer hva du ønsker deg.', 'Add all the items to be distributed, and register what you would like.'), fill: itemsFill, status: itemsStatus },
    { key: 'distribute', n: '03', title: L('Fordel', 'Distribute'), short: L('Fordel', 'Distribute'), desc: L('Fordel det flere ønsker, og bestem hva som skjer med resten.', 'Distribute what several want, and decide what happens to the rest.'), fill: distFill, status: dist },
    { key: 'record', n: '04', title: L('Protokoll og godkjenning', 'Record and approval'), short: L('Protokoll', 'Record'), desc: L('Alle godkjenner fordelingen, og dere får en protokoll.', 'Everyone approves the distribution, and you get a record.'), fill: recordFill, status: record },
  ].map(s => ({ ...s, path: stepPath(estateId, s.key) }))
}

// Steget dere er på: det første som ikke er ferdig (1–4). Er alt ferdig, er dere på det siste.
export function currentStep(steps) {
  const i = steps.findIndex(s => s.fill < 100)
  return i < 0 ? steps.length : i + 1
}

// Navnet på et steg brukt alene, til hjelpetekster: «Steg 2 av 4»
export const stepLabel = n => L(`Steg ${n}`, `Step ${n}`)
