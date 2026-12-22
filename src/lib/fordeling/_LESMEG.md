# Fordelingen

- `assignments.js` – tildeling og angring, bare via databasefunksjonene
- `recipients.js` – hvem som kan få gjenstander (personene på listen, ikke kontoene)
- `bequest.js` – testamenterte gjenstander: hvem de er testamentert til, og at de står utenfor fordelingen
- `priorGifts.js` – tidligere gaver: tekst, gruppering per person, skjemaet og hvem som kan endre (ren logikk)
- `priorGiftsApi.js` – lesing av tidligere gaver og kallene `save_prior_gift` / `delete_prior_gift`
- `distribution.js` – jevn fordeling etter fordelingsverdi, og «Tildel alle som bare én ønsker»
- `disposition.js`, `dispositionLabels.js` – gjenstander ingen vil ha (selge, gi bort, kaste)
- `distributionSummary.js` – oversikten per arving og det som ikke er avklart
- `approval.js` – forslag og godkjenning av fordelingen
- `eventText.js` – tekstene i historikken (fordelingsloggen)
- `distributionPdf.js` – protokollen som PDF

Alle regler håndheves i databasen; her er kallene, beregningene og tekstene.
