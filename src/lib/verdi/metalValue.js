// Appens inngang til metallverdien. Selve beregningen ligger i
// `supabase/functions/_shared/verdi/metalValue.ts`, fordi både appen og edge-funksjonen
// `estimate-value` trenger den, og ingen edge-funksjon kan importere fra `src/`. Her
// re-eksporteres den, så komponentene importerer fra `src/lib/verdi/` som ellers, og det
// finnes bare én kilde til utregningen og til spotprisen.
//
// Det som bare hører hjemme i appen, ligger her: `withMetalAnswer` lagrer familiens svar, og
// bruker `withCorrections` fra `../ai/aiCorrections.js`, som er frontend-kode.
export {
  MAX_PRICE_AGE_DAYS,
  STAMP_CHOICES,
  metalValue,
  parseMetal,
  readStructured,
  weightIncludesOther,
} from '../../../supabase/functions/_shared/verdi/metalValue.ts'

import { readStructured } from '../../../supabase/functions/_shared/verdi/metalValue.ts'
import { withCorrections } from '../ai/aiCorrections.js'

// Lagrer familiens svar på «Er det ekte sølv?» begge veier: som teksten i corrections.material (den
// familien leser, og den preciousMetal i valueAdvice.js bygger på), og som tall i corrections.metal
// når de har oppgitt både finhet og vekt. Tallene er fasiten for metallverdien, så vi aldri er
// avhengige av å tolke vår egen tekst.
// corrections.metal er ikke et identifikasjonsfelt: applyCorrections i _shared/ai/analysis.ts leser
// bare de feltene den kjenner og lar resten stå, slik corrections.references alt ligger der.
export function withMetalAnswer(record, { text, kind, fineness, grams }, userId, at = new Date().toISOString()) {
  const next = withCorrections(record, { material: text }, userId, at)
  if (!next) return null
  const fields = readStructured({ kind, fineness, grams })
  if (!fields) {
    // Uten finhet eller vekt: ta bort et eldre talsvar, så det ikke overlever et nytt, vagere svar
    if (!next.corrections?.metal) return next
    const { metal, ...rest } = next.corrections
    return { ...next, corrections: rest }
  }
  return { ...next, corrections: { ...next.corrections, metal: { ...fields, by: userId, at } } }
}
