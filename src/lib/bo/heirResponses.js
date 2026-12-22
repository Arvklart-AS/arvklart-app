// Svar registrert for personer på listen som ikke er med i boet (20261225120000_svar_for_andre.sql).
// Ren logikk (testes med node --test); kallene mot databasen ligger i heirResponsesApi.js.
//
// Administrator, eller en bekreftet representant (fullmakt/verge), kan registrere «vil ha» eller «nei takk» for en
// person som kan få gjenstander, men ikke er med i boet. Svaret gjelder som personens eget i alle metodene.
// For at resten av appen skal bruke dem uten egne regler, legges svarene inn der ønsker og «nei takk» ligger:
//   • «vil ha» som et ønske i item.interests: { heir_id, user_id (kontoen, hvis personen senere er blitt med),
//     reason, proxy: true, registered_by, profiles: { display_name: personens navn } }
//   • «nei takk» i listen over «nei takk» (passes): { item_id, heir_id, user_id, proxy: true, registered_by }
// Svarer personen selv etter at hen er blitt med, fjerner databasen svaret som var registrert for hen.
import { L } from '../oversettelse/lang.js'

const byId = (heirs = []) => new Map(heirs.map(h => [h.id, h]))

export const proxyWish = (r, heir) => ({
  id: `svar-${r.id}`, item_id: r.item_id, user_id: heir?.user_id || null, heir_id: r.heir_id, reason: r.reason || null,
  created_at: r.created_at, proxy: true, registered_by: r.registered_by || null, profiles: { display_name: heir?.name || '' },
})

export const proxyPass = (r, heir) => ({
  item_id: r.item_id, user_id: heir?.user_id || null, heir_id: r.heir_id, proxy: true, registered_by: r.registered_by || null,
})

// Gjenstandene med de registrerte «vil ha» lagt til i interests
export function withHeirResponses(items = [], responses = [], heirs = []) {
  const wants = responses.filter(r => r.response === 'want')
  if (!wants.length) return items
  const people = byId(heirs)
  return items.map(i => {
    const mine = wants.filter(r => r.item_id === i.id)
    if (!mine.length) return i
    const own = new Set((i.interests || []).map(x => x.user_id).filter(Boolean))
    const extra = mine.map(r => proxyWish(r, people.get(r.heir_id))).filter(x => !(x.user_id && own.has(x.user_id)))
    return { ...i, interests: [...(i.interests || []), ...extra] }
  })
}

// De registrerte «nei takk», i samme form som item_passes
export const proxyPasses = (responses = [], heirs = []) => {
  const people = byId(heirs)
  return responses.filter(r => r.response === 'pass').map(r => proxyPass(r, people.get(r.heir_id)))
}

// Et ønske teller når det er fra et nåværende medlem, eller er registrert for en person (proxy)
export const isCountedWish = (x, memberIds) => !!x?.proxy || memberIds.has(x?.user_id)

// Nøkkel for hvem ønsket er fra (konto eller person), til sammenligning av ønskelister
export const wishKey = x => (x?.proxy ? `h:${x.heir_id}` : `u:${x?.user_id}`)

// Personen på listen ønsket er fra: registrert for personen, eller kontoen som er koblet til personen
export const personOfWish = (x, people = []) =>
  (x?.heir_id ? people.find(p => p.id === x.heir_id) : x?.user_id ? people.find(p => p.user_id === x.user_id) : null) || null

// Om personen ønsker gjenstanden (eget ønske via kontoen, eller registrert for personen)
export const personWants = (item, person) => !!person && !!(item?.interests || []).some(x =>
  (x.proxy && x.heir_id === person.id) || (!x.proxy && person.user_id && x.user_id === person.user_id))

// Det registrerte svaret for personen på gjenstanden: 'want' | 'pass' | null
export function responseFor(item, heirId, passes = []) {
  if ((item?.interests || []).some(x => x.proxy && x.heir_id === heirId)) return 'want'
  if (passes.some(p => p.proxy && p.item_id === item?.id && p.heir_id === heirId)) return 'pass'
  return null
}

// Svaret som er registrert for meg (etter at jeg ble med): { heir_id, response, registered_by } eller null
export function myProxyAnswer(item, passes = [], userId) {
  if (!userId) return null
  const w = (item?.interests || []).find(x => x.proxy && x.user_id === userId)
  if (w) return { heir_id: w.heir_id, response: 'want', registered_by: w.registered_by }
  const p = passes.find(x => x.proxy && x.item_id === item?.id && x.user_id === userId)
  return p ? { heir_id: p.heir_id, response: 'pass', registered_by: p.registered_by } : null
}

// Personene utenfor boet (recipientsWithoutAccount) som mangler et registrert svar på minst én av gjenstandene.
// Bare de gir varselet «har ikke kunnet svare» (samme regel som item_heirs_without_response i databasen).
export const outsideFor = (outside = [], items = [], passes = []) =>
  outside.filter(h => items.some(i => responseFor(i, h.id, passes) === null))

// Kan brukeren registrere svar for personen? Administrator, eller en bekreftet representant for hen.
export const canAnswerFor = (heir, { isAdmin = false, userId = null, representatives = [] } = {}) =>
  isAdmin || representatives.some(r => r.heir_id === heir?.id && r.user_id === userId && r.verified_at && !r.revoked_at)

// «registrert av Rut» (eller «registrert av deg»)
export function registeredByText(registeredBy, members = [], userId = null) {
  if (registeredBy && registeredBy === userId) return L('registrert av deg', 'registered by you')
  const name = members.find(m => m.user_id === registeredBy)?.profiles?.display_name
  return name ? L(`registrert av ${name}`, `registered by ${name}`) : L('registrert for personen', 'registered for them')
}

// Til protokollen: hvem det er registrert svar for, hvor mange, og av hvem
export function proxySummary(items = [], passes = [], heirs = [], members = []) {
  const rows = new Map()
  const add = (heirId, by) => {
    const h = heirs.find(x => x.id === heirId)
    if (!h) return
    const row = rows.get(heirId) || { heir_id: heirId, name: h.name, count: 0, by: new Set() }
    row.count++
    const who = members.find(m => m.user_id === by)?.profiles?.display_name
    if (who) row.by.add(who)
    rows.set(heirId, row)
  }
  for (const i of items) for (const x of i.interests || []) if (x.proxy) add(x.heir_id, x.registered_by)
  const ids = new Set(items.map(i => i.id))
  for (const p of passes) if (p.proxy && ids.has(p.item_id)) add(p.heir_id, p.registered_by)
  return [...rows.values()].map(r => ({ ...r, by: [...r.by] }))
}
