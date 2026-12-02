// Metallverdien av sølv og gull ut fra familiens svar på «Er det ekte sølv?»
// (src/components/verdi/MetalQuestion.jsx), f.eks. «Sølv 830S, 166 g»: vekt × finhet × spotpris.
// Ren modul uten runtime-importer, testes i Node (test/functions/verdi/metalValue.test.js).
//
// Hvorfor den ligger her og ikke i src/: både appen og `estimate-value` trenger den, og ingen
// edge-funksjon kan importere fra src/. `src/lib/verdi/metalValue.js` re-eksporterer herfra, så
// det finnes én kilde — viktig fordi spotprisen må fornyes omtrent hver måned.
//
// Hvorfor i det hele tatt: i kalibreringen mot 86 solgte FINN-gjenstander (scripts/kalibrering/,
// 2026-11-30) lå AI-anslaget under ren skrapverdi i 7 av 8 tilfeller, mens salgsprisen lå over
// metallverdien i 7 av 8 (median 1,21×). Metallverdien er altså et gulv familien kan regne med
// uten AI: gjenstanden kan være verdt mer (design, produsent, etterspørsel), men en gullsmed som
// kjøper inn for omsmelting, betaler ofte mindre enn spotprisen.
//
// Regnes bare når familien selv har oppgitt både finhet og vekt (aldri ut fra AI-ens gjetning
// eller et stempel AI-en har lest), og bare med en pris som er høyst 60 dager gammel.
import { METAL_PRICES } from './metalPrices.ts'

export const MAX_PRICE_AGE_DAYS = 60

export type MetalKind = 'silver' | 'gold'
export type MetalFacts = { kind: MetalKind; fineness: number | null; grams: number | null }
export type MetalPrices = { date: string | null; currency?: string; unit?: string; silver: number | null; gold: number | null }
export type MetalValue = {
  kind: MetalKind; fineness: number; grams: number
  value: number; perGram: number; date: string; bound: 'floor' | 'ceiling'
}

// Gull: karat og tusendeler (14K = 585); sølv: tusendeler (830S, 925S, Sterling = 925)
const GOLD_KARAT: Record<string, number> = { 8: 333, 9: 375, 10: 417, 14: 585, 18: 750, 20: 833, 21: 875, 22: 916, 23: 958, 24: 999 }
const GOLD_FINE = [333, 375, 417, 585, 750, 833, 875, 916, 958, 999]
const SILVER_FINE = [800, 813, 826, 830, 835, 875, 900, 925, 935, 958, 999]
const MAX_GRAMS = 100_000

// Stemplene familien får velge mellom i «Er det ekte sølv?» (src/components/verdi/MetalQuestion.jsx).
// Før dette var stempelet et fritekstfelt som de fleste lot stå tomt, og uten finhet regnes ingen
// metallverdi. I kalibreringen slo det ut på nettopp sølvbestikk: annonsen oppga «166 g sølv» uten
// finhet, og gjenstanden fikk derfor ingen metallverdi i det hele tatt.
export const STAMP_CHOICES: Record<MetalKind, { stamp: string; fineness: number }[]> = {
  silver: [{ stamp: '830S', fineness: 830 }, { stamp: '925S', fineness: 925 }, { stamp: 'Sterling', fineness: 925 }, { stamp: '800S', fineness: 800 }],
  gold: [{ stamp: '14K', fineness: 585 }, { stamp: '18K', fineness: 750 }, { stamp: '9K', fineness: 375 }, { stamp: '21K', fineness: 875 }],
}

const FINE: Record<MetalKind, number[]> = { silver: SILVER_FINE, gold: GOLD_FINE }

// Familiens svar lagret som tall, ikke som tekst vi må tolke på nytt: { kind, fineness, grams }.
// Valideres også her, ikke bare i appen: klienten kan sende `corrections` fritt til estimate-value.
export function readStructured(m: unknown): { kind: MetalKind; fineness: number; grams: number } | null {
  if (!m || typeof m !== 'object') return null
  const x = m as Record<string, unknown>
  const kind = x.kind === 'gold' || x.kind === 'silver' ? x.kind as MetalKind : null
  const fineness = Number(x.fineness)
  const grams = Number(x.grams)
  if (!kind || !FINE[kind].includes(fineness) || !(grams > 0 && grams < MAX_GRAMS)) return null
  return { kind, fineness, grams }
}

const norm = (s: unknown) => (typeof s === 'string' ? s.toLocaleLowerCase('nb') : '')
// Svar som ikke er ekte metall, eller der familien ikke vet
const NOT_SOLID = /forsølv|forsolv|forgyl|plett|plated|nysølv|alpakka|ukjent|usikker|vet ikke|unknown|not sure/
const GRAMS = /(\d{1,5}(?:[.,]\d{1,2})?)\s?(?:g|gr|gram)\b/

// Gjenstander der vekten ofte omfatter annet enn edelmetallet: lysestaker er gjerne fylt med gips,
// sand eller bek for å stå støtt, og kniver har blad og skaftfyll i stål. Da er metallverdien et tak,
// ikke et gulv. Det ene unntaket i kalibreringen var nettopp en liten lysestake: solgt for 220 kr mot
// 550 kr i metall. Gulvet i estimate-value brukes derfor bare når bound er 'floor'.
const WEIGHT_INCLUDES_OTHER = /lysestake|kandelaber|lysholder|candlestick|candelabr|kniv|knife|knives/

// Hva sier vurderingen at gjenstanden er? AI-ens objekttype og tittel (object_type kan familien ikke rette)
const typeTextOf = (record: unknown) => {
  const r = record as { ai?: { identification?: { object_type?: { value?: unknown } }; suggestion?: { title?: unknown } } } | null
  return [r?.ai?.identification?.object_type?.value, r?.ai?.suggestion?.title]
    .filter(v => typeof v === 'string').join(' ')
}

// true når vekten familien oppgir, trolig omfatter mer enn edelmetallet, slik at metallverdien er et tak
export const weightIncludesOther = (record: unknown) => WEIGHT_INCLUDES_OTHER.test(norm(typeTextOf(record)))

// { kind, fineness, grams } eller null når teksten ikke er ekte sølv eller gull
export function parseMetal(text: unknown): MetalFacts | null {
  const t = norm(text)
  if (!t.trim() || NOT_SOLID.test(t)) return null
  const kind: MetalKind | null = /gull|gold/.test(t) ? 'gold' : /sølv|solv|sylv|silver|sterling/.test(t) ? 'silver' : null
  if (!kind) return null
  const g = t.match(GRAMS)
  const grams = g ? Number(g[1].replace(',', '.')) : null
  const rest = g ? t.replace(g[0], ' ') : t // vekten skal ikke leses som finhet
  let fineness: number | null = null
  if (kind === 'gold') {
    const k = rest.match(/\b(8|9|10|14|18|20|21|22|23|24)\s?(?:k|kt|karat|ct)\b/)
    const n = rest.match(/\b(\d{3})\b/)
    fineness = k ? GOLD_KARAT[k[1]] : n && GOLD_FINE.includes(Number(n[1])) ? Number(n[1]) : null
  } else {
    const n = rest.match(/\b(\d{3})\s?s?\b/)
    fineness = n && SILVER_FINE.includes(Number(n[1])) ? Number(n[1]) : /sterling/.test(rest) ? 925 : null
  }
  return { kind, fineness, grams: grams !== null && grams > 0 && grams < MAX_GRAMS ? grams : null }
}

const daysBetween = (from: string, to: Date) => (to.getTime() - Date.parse(`${from}T00:00:00Z`)) / 86_400_000

// Metallverdien, eller null når den ikke kan regnes ut.
// bound: 'floor' når verdien er et gulv for prisen, 'ceiling' når vekten trolig omfatter annet enn metallet.
export function metalValue(
  record: unknown,
  { prices = METAL_PRICES as MetalPrices, today = new Date() }: { prices?: MetalPrices; today?: Date } = {},
): MetalValue | null {
  const r = record as { corrections?: Record<string, unknown> } | null
  const answer = r?.corrections?.material as { value?: unknown } | undefined
  if (!answer || typeof answer !== 'object' || typeof answer.value !== 'string') return null
  // Familiens svar som tall når det finnes (corrections.metal, fra MetalQuestion), ellers tolkes
  // teksten. Eldre svar har bare teksten, og skal fortsatt virke.
  const m = readStructured(r?.corrections?.metal) || parseMetal(answer.value)
  if (!m?.fineness || !m.grams) return null
  const perGram = Number(prices?.[m.kind])
  if (!(perGram > 0) || !prices?.date || !/^\d{4}-\d{2}-\d{2}$/.test(prices.date)) return null
  const age = daysBetween(prices.date, today)
  if (!(age >= -1 && age <= MAX_PRICE_AGE_DAYS)) return null
  const raw = m.grams * (m.fineness / 1000) * perGram
  return {
    kind: m.kind, fineness: m.fineness, grams: m.grams,
    value: Math.max(10, Math.round(raw / 10) * 10), perGram, date: prices.date,
    bound: weightIncludesOther(record) ? 'ceiling' : 'floor',
  }
}
