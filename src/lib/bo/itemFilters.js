// Filtrene i gjenstandslisten (EstateItemsPage): «Vis»-valget, kategori og søk.
// Valget står i adressen (?vis=…&kategori=…&sok=…), slik at lenker som «Mine ønsker» åpner riktig utvalg,
// og utvalget er det samme når man går tilbake fra en gjenstand. Ren logikk, testes med node --test.
import { isContested } from './estateProgress.js'
import { categoryLabel } from './categories.js'
import { L } from '../oversettelse/lang.js'
import { inPlay, isBequeathed } from '../fordeling/bequest.js'
import { hasClaim } from '../fordeling/ownership.js'

const wantedBy = (item, userId) => !!item.interests?.some(x => x.user_id === userId)

// Ikke tildelt, testamentert eller omstridt, og du har verken sagt «vil ha» eller «nei takk» (passes: alle «nei takk» i boet)
const waitingFor = (item, userId, passes = []) => inPlay(item) && !wantedBy(item, userId)
  && !passes.some(p => p.item_id === item.id && p.user_id === userId)

// Rekkefølgen er rekkefølgen i nedtrekkslisten. key er verdien i adressen. «Venter på deg», «Alle» og
// «Mine ønsker» er fanene i gjenstandslisten; resten velges i listen ved siden av.
export const ITEM_FILTERS = [
  { key: 'alle', label: () => L('Alle gjenstander', 'All items'), test: () => true },
  { key: 'venter', label: () => L('Venter på deg', 'Waiting for you'), test: waitingFor },
  { key: 'mine', label: () => L('Mine ønsker', 'My wishes'), test: (i, userId) => wantedBy(i, userId) },
  { key: 'ettertraktede', label: () => L('Ettertraktede', 'Contested'), test: i => isContested(i) },
  { key: 'noen-vil-ha', label: () => L('Noen vil ha', 'Wanted'), test: i => !isBequeathed(i) && !hasClaim(i) && (i.interests?.length || 0) > 0 },
  // Uten ønsker: både det alle har sagt nei takk til og det som ikke er besvart. Navnet sier ikke «ingen vil ha»,
  // fordi manglende svar aldri er «nei takk». Nøkkelen er uendret, så gamle lenker virker.
  { key: 'ingen-vil-ha', label: () => L('Ingen ønsker ennå', 'No wishes yet'), test: i => inPlay(i) && !i.interests?.length },
  { key: 'tildelt', label: () => L('Tildelt', 'Assigned'), test: i => i.status === 'assigned' },
  { key: 'testamentert', label: () => L('Testamentert', 'Left by will'), test: i => isBequeathed(i) },
  // Noen gjør krav på den (på vent) eller den hører ikke til boet (ownership.js)
  { key: 'eierskap', label: () => L('Eierskap omstridt eller avklart', 'Ownership claimed'), test: i => hasClaim(i) },
]

// Ukjent eller manglende verdi i adressen gir «alle»
export const filterByKey = key => ITEM_FILTERS.find(f => f.key === key) || ITEM_FILTERS[0]

// Søk i navn, beskrivelse og kategori (både lagret norsk navn og det oversatte)
export const matchesSearch = (item, query) => {
  const q = (query || '').trim().toLocaleLowerCase('nb')
  if (!q) return true
  return [item.title, item.description, item.categories?.label, item.categories && categoryLabel(item.categories.label)]
    .some(t => t && String(t).toLocaleLowerCase('nb').includes(q))
}

// Gjenstandene som passer valget. category er en kategori-id eller 'alle'.
export function filterItems(items, { vis, category = 'alle', query = '' }, userId, passes = []) {
  const f = filterByKey(vis)
  return items.filter(i => f.test(i, userId, passes)
    && (category === 'alle' || i.category_id === category)
    && matchesSearch(i, query))
}

// Antall gjenstander per filter (uten kategori og søk), til nedtrekkslisten
export const filterCounts = (items, userId, passes = []) =>
  Object.fromEntries(ITEM_FILTERS.map(f => [f.key, items.filter(i => f.test(i, userId, passes)).length]))
