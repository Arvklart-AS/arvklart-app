# Verdi

- `valueAdvice.js` – hvordan et verdianslag vises: spenn, merknad eller ikke noe beløp (kunst, smykker, sølv …)
- `marketRefs.js` – familiens egne sammenligninger
- `metalValue.js` – lagrer familiens svar på «Er det ekte sølv?», og re-eksporterer utregningen fra
  `supabase/functions/_shared/verdi/metalValue.ts` (delt med `estimate-value`, så det finnes én kilde
  til utregningen og til spotprisen)
