# Felles kode for edge-funksjonene

Logikken bak edge-funksjonene, ordnet etter tema. De fleste filene er rene moduler uten runtime-importer, så de
testes i Node (`test/functions/`, med de samme temamappene).

| Mappe eller fil | Innhold |
|-----------------|---------|
| `http.ts` | Felles for alle: CORS, JSON-svar og innlogget bruker |
| `ai/` | Kallet mot Claude og bruksgrensene, den rene kjernen og bildeanalysen |
| `verdi/` | Verdianslaget: markedsmotoren, automatiske markedskilder og det veiledende AI-anslaget |
| `betaling/` | Stripe (API og signatur), Checkout for nye bo, webhooken og ordrene |
| `sletting/` | Kontosletting, sletting fra founder-dashboardet, filene til et bo og slettingen av avsluttede bo |
| `bilder/` | Engangsflyttingen av eldre bilder og oppryddingen av foreldreløse bilder |
| `demo/` | Hvem som er demokonto, og demoinnloggingen |
