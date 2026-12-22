# Fordelingen

- `assignments.js` – tildeling og angring, bare via databasefunksjonene
- `recipients.js` – hvem som kan få gjenstander (personene på listen, ikke kontoene)
- `bequest.js` – testamenterte gjenstander: hvem de er testamentert til, og at de står utenfor fordelingen
- `priorGifts.js` – tidligere gaver: tekst, gruppering per person, skjemaet og hvem som kan endre (ren logikk)
- `priorGiftsApi.js` – lesing av tidligere gaver og kallene `save_prior_gift` / `delete_prior_gift`
- `ownership.js` – omstridt eierskap: på vent eller hører ikke til boet, hvem som gjør krav, tekst og hvem som kan foreslå, bekrefte og trekke (ren logikk)
- `ownershipApi.js` – lesing av krav og kallene `add_ownership_claim` / `propose_claim_outcome` / `confirm_claim_outcome` / `withdraw_ownership_claim`
- `distribution.js` – jevn fordeling etter fordelingsverdi, og «Tildel alle som bare én ønsker»
- `disposition.js`, `dispositionLabels.js` – gjenstander ingen vil ha (selge, gi bort, kaste)
- `distributionSummary.js` – oversikten per arving og det som ikke er avklart
- `approval.js` – forslag og godkjenning av fordelingen
- `eventText.js` – tekstene i historikken (fordelingsloggen)
- `distributionPdf.js` – protokollen som PDF

Alle regler håndheves i databasen; her er kallene, beregningene og tekstene.
