// Spotpris for rent sølv og gull i NOK per gram, med datoen prisen gjelder. Lages av scripts/metal-price.mjs
// (MetalCharts' API, gratisnivået: kommersiell bruk tillatt mot lenken «Metallpriser fra MetalCharts» ved tallet).
// Ikke skriv inn tall for hånd, og ikke kopier dem fra nettsiden: det er bare API-et vilkårene tillater.
// Uten pris (null), eller med pris eldre enn 60 dager, finnes ingen metallverdi (_shared/verdi/metalValue.ts).
export const METAL_PRICES = {
  date: '2026-12-07',
  currency: 'NOK',
  unit: 'g',
  silver: 14.62,
  gold: 1206.52,
}
