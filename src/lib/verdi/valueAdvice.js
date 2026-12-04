// Hvordan et verdianslag fra estimate-value vises. Ren funksjon, testes i test/lib/verdi/valueAdvice.test.js.
// Tar hele svaret fra estimate-value eller valuationRecord(svar) (begge har method, estimate, confidence og basis),
// og gjenstandens ai_analysis (AI-vurderingen og familiens rettelser) når den finnes.
//
// Arvklart har ikke tilgang til markedsdata (FINN m.fl. har ikke gitt tilgang), så et AI-anslag er modellens egen
// gjetning. Kalibreringen mot 86 solgte gjenstander (scripts/kalibrering/, 2026-11-30) målte hva regelen er verdt: å holde tilbake
// noe som helst flytter medianbommen blant de viste beløpene fra 1,84× til 1,75×, men å holde tilbake mer enn rundt
// en femtedel kjøper ingenting målbart. Den forrige regelen skjulte 48 % av anslagene, og 32 % av dem bommet under
// 1,5× — de ble skjult unødig. Derfor er regelen smalere nå:
// - 'instead': ren AI-gjetning (ingen sammenligninger fra familien) som er over 10 000 kr, er kunst eller smykker/ur,
//   eller kan være sølv eller gull uten at familien har svart på «Er det ekte sølv?». Beløpet vises ikke og lagres
//   ikke som verdi; familien rådes til å få gjenstanden vurdert, sjekke stempelet eller finne solgte priser selv.
// - 'suggest': beløpet vises (som spenn), med en merknad. Gjelder anslag fra familiens sammenligninger i de samme
//   tilfellene, og gjenstander der familien har bekreftet sølv eller gull.
// - 'none': spennet vises.
//
// Hva som ble tatt ut, og hvorfor:
// - Samleobjekter: den beste kategorien i settet (median bom 1,15×, mot 1,84× samlet). Ingen tallmessig grunn til å
//   skjule dem. Kunst er fortsatt klart verst (2,35×, 68 % mer enn dobbelt feil) og skjules.
// - Edelmetall som familien har bekreftet: delregelen skjulte 12 anslag med median bom 1,63×, og halvparten av dem
//   bommet under 1,5×. Har familien oppgitt finhet og vekt, viser metallverdien (src/lib/verdi/metalValue.js) dem gulvet
//   ved tallet, og 12×-bommen på sølvbestikk fra forrige kalibrering reproduserte ikke: sølv var nå en av de beste
//   kategoriene (1,43×). Er metallet bare AI-ens gjetning, holdes tallet fortsatt tilbake.
import { formatNOK } from '../oversettelse/format.js'
import { L } from '../oversettelse/lang.js'
import { effectiveIdentification } from '../ai/aiCorrections.js'

export const APPRAISE_CATEGORIES = ['art', 'jewelry_watches']
export const APPRAISE_ABOVE_NOK = 10000

const isAppraiseCategory = x => APPRAISE_CATEGORIES.includes(x?.basis?.category_key)
const norm = s => (typeof s === 'string' ? s.toLocaleLowerCase('nb') : '')

// Ikke edelmetall: nysølv og alpakka er nikkellegeringer, farge er ikke materiale, og sølv- eller gullkant er dekor
// (f.eks. porselen med gullkant)
const NOT_METAL = /nysølv|nysolv|alpakka|nickel silver|sølvfarg|sølvgrå|gullfarg|silver[- ]?colou?r|gold[- ]?colou?r|silver[- ]?tone|gold[- ]?tone|(?:sølv|gull)(?:kant|dekor|rand|stripe|glans|maling)|(?:silver|gold)(?:en)?[- ]?(?:rim|trim|edge|decoration|leaf)/g
// Overflatebelegg: et svar fra familien om at det er forsølvet eller forgylt, betyr vanlig bruksvare
const PLATED = /forsølv|forsolv|forgyl|plett|plated|\bepns\b|\bepbm\b/
const SILVER_WORD = /sølv|solv|sylv|silver|sterling/
const GOLD_WORD = /\bgull(?!smed)|\bgold(?!smith)/
// Tallstempler (830S, 925, 14K, 585 …) teller bare i materialet og i stempler, ikke på etiketter og prislapper
const SILVER_NUM = /\b(?:800|830|835|900|925)\s?s?\b/
const GOLD_NUM = /\b(?:8|9|10|14|18|20|21|22|24)\s?(?:k|kt|karat|ct)\b|\b(?:333|375|585|750|916|999)\b/
// Gullsmed og sølvsmed: laget av en som arbeider i edelmetall
const SMITH = /gullsmed|sølvsmed|solvsmed|sylvsmi|goldsmith|silversmith/

function metalIn(text, numbers = true) {
  const t = norm(text).replace(NOT_METAL, ' ')
  if (SILVER_WORD.test(t) || (numbers && SILVER_NUM.test(t))) return 'silver'
  if (GOLD_WORD.test(t) || (numbers && GOLD_NUM.test(t))) return 'gold'
  return null
}

export function preciousMetal(record) {
  if (!record || typeof record !== 'object') return null
  const corrections = record.corrections && typeof record.corrections === 'object' ? record.corrections : {}
  const answered = corrections.material !== undefined && corrections.material !== null && typeof corrections.material === 'object'
  const id = effectiveIdentification(record.ai, corrections)
  const material = id.material?.value || ''
  // «Vet ikke» fra familien er ikke et svar om forsølvet: da gjelder rådet om å sjekke stempelet fortsatt
  const unsure = /ukjent|usikker|vet ikke|unknown|not sure/.test(norm(material))
  if (answered && !unsure && PLATED.test(norm(material))) return null
  const fromMaterial = metalIn(material)
  if (fromMaterial) return { kind: fromMaterial, answered }
  if (answered && norm(material).trim()) return null // familien har oppgitt et annet materiale
  const marks = Array.isArray(record.ai?.marks) ? record.ai.marks : []
  for (const m of marks) {
    const kind = metalIn(m?.text, m?.kind === 'hallmark' || m?.kind === 'stamp' || m?.kind === 'engraving')
    if (kind) return { kind, answered }
    if (m?.kind === 'hallmark') return { kind: 'precious', answered }
  }
  const makers = [id.brand, id.manufacturer, id.designer_or_artist, ...marks.map(m => ({ value: m?.text }))]
  if (makers.some(v => SMITH.test(norm(v?.value)))) return { kind: 'precious', answered }
  return null
}

// Mulig sølv eller gull som familien ikke har bekreftet. Da er materialet bare AI-ens gjetning fra bilder, og den
// kan ikke se forskjell på sølv og forsølvet. Har familien svart på «Er det ekte sølv?», regnes metallet som kjent.
const unconfirmedMetal = record => {
  const metal = preciousMetal(record)
  return !!metal && !metal.answered
}

// AI-en gir ikke tall for denne gjenstanden, ut fra vurderingen alene: ubekreftet sølv eller gull, eller kunst og
// smykker/ur. Brukes på gjenstandssiden, så arvingene kan foreslå en verdi selv der AI-tallet holdes tilbake.
export const withheldFor = record =>
  unconfirmedMetal(record) || APPRAISE_CATEGORIES.includes(record?.ai?.suggestion?.category_key)

export function valueAdvice(x, record = null) {
  if (!x || (x.status && x.status !== 'ok')) return 'none'
  const likely = Number(x.estimate?.likely)
  if (!(likely > 0)) return 'none'
  // Eldre svar uten method er AI-anslag; market_sold / market_asking bygger på familiens sammenligninger
  const isModel = !x.method || x.method === 'model'
  const risky = likely > APPRAISE_ABOVE_NOK || isAppraiseCategory(x) || unconfirmedMetal(record)
  if (risky) return isModel ? 'instead' : 'suggest'
  // Familien har bekreftet sølv eller gull: beløpet vises, med merknad om å sammenligne med metallverdien
  if (preciousMetal(record)) return 'suggest'
  return 'none'
}

// Teksten når beløpet ikke vises ('instead'): overskrift og forklaring
export function appraiseText(x, record = null) {
  const metal = preciousMetal(record)
  if (metal) {
    return metal.kind === 'gold'
      ? {
          title: L('Gull eller forgylt? Det avgjør verdien', 'Gold or gold-plated? That decides the value'),
          body: L(
            'Se etter et stempel som 14K, 18K, 585 eller 750, gjerne på innsiden eller baksiden. Gull har en metallverdi i tillegg til bruksverdien, og et AI-anslag ut fra bilder bommer ofte med mye. Få gjenstanden vurdert av en gullsmed, eller finn hva tilsvarende faktisk er solgt for.',
            'Look for a stamp such as 14K, 18K, 585 or 750, often on the inside or the back. Gold has a metal value on top of its use value, and an AI estimate from photos is often far off. Have the item assessed by a goldsmith, or find out what similar items have actually sold for.',
          ),
        }
      : {
          title: L('Sølv eller forsølvet? Det avgjør verdien', 'Silver or silver-plated? That decides the value'),
          body: L(
            'Se etter et stempel som 830S, 925S eller «Sterling», gjerne på baksiden eller undersiden. Ekte sølv har en metallverdi i tillegg til bruksverdien, og AI-en kan ikke se forskjell på bilder. Få gjenstanden vurdert av en gullsmed, eller finn hva tilsvarende faktisk er solgt for.',
            'Look for a stamp such as 830S, 925S or «Sterling», often on the back or underside. Real silver has a metal value on top of its use value, and the AI cannot tell the difference from photos. Have the item assessed by a goldsmith, or find out what similar items have actually sold for.',
          ),
        }
  }
  return isAppraiseCategory(x)
    ? {
        title: L('Kan ha reell verdi – få den vurdert', 'May have real value – get it appraised'),
        body: L(
          'For kunst, smykker og ur avgjør signatur, ekthet, materiale og etterspørsel prisen, og et AI-anslag kan bomme med mye, også når merket er kjent. Få gjenstanden vurdert av en takstmann eller et auksjonshus, eller finn hva tilsvarende faktisk er solgt for.',
          'For art, jewellery and watches the price depends on signature, authenticity, material and demand, and an AI estimate can be far off, even when the maker is known. Have the item appraised by a valuer or an auction house, or find out what similar items have actually sold for.',
        ),
      }
    : {
        title: L('Kan være verdt mye – sjekk før dere bruker et tall', 'May be worth a lot – check before you use a number'),
        body: L(
          'Dette kan være verdt mer enn 10 000 kr, og da kan et AI-anslag bomme med mye. Finn hva tilsvarende faktisk er solgt for, eller få gjenstanden vurdert av en fagperson.',
          'This may be worth more than NOK 10,000, and then an AI estimate can be far off. Find out what similar items have actually sold for, or have the item assessed by an expert.',
        ),
      }
}

// Merkelappen over beløpet når anslaget er modellens egen gjetning. Sto ordrett i både
// MarketCompare.jsx og AddItemsPage.jsx; ett sted, så de to ikke driver fra hverandre.
// Må være en funksjon, ikke en konstant: L() leser språket når den kalles.
export const modelEstimateLabel = () =>
  L('Veiledende AI-anslag, ikke en dokumentert markedsverdi', 'Indicative AI estimate, not a documented market value')

// Merknaden når beløpet vises, men en takst kan gi et sikrere tall ('suggest')
export function suggestText(x, record = null) {
  const metal = preciousMetal(record)
  if (metal) {
    return metal.answered
      ? L('Dere har oppgitt ekte sølv eller gull. Sammenlign beløpet med metallverdien, og få det gjerne bekreftet av en gullsmed.',
          'You have stated solid silver or gold. Compare the amount with the metal value, and consider having it confirmed by a goldsmith.')
      : L('Sølv og gull: sjekk stempelet, og få det gjerne vurdert av en gullsmed.', 'Silver and gold: check the stamp, and consider having it assessed by a goldsmith.')
  }
  return isAppraiseCategory(x)
    ? L('For kunst, smykker og ur kan en takst gi et sikrere tall.', 'For art, jewellery and watches an appraisal can give a more reliable figure.')
    : L('Over 10 000 kr lønner det seg å få en takst før dere fordeler.', 'Above NOK 10,000 it pays to get an appraisal before you share things out.')
}

// Spennet som tekst, f.eks. «kr 300–kr 800». Ett beløp hvis lav og høy er like.
export function formatRange(low, high) {
  if (!(low > 0) || !(high > 0)) return ''
  return low === high ? formatNOK(low) : `${formatNOK(low)}–${formatNOK(high)}`
}
