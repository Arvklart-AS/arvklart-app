# Fordelingen

- `assignments.js` – tildeling og angring, bare via databasefunksjonene
- `recipients.js` – hvem som kan få gjenstander (personene på listen, ikke kontoene)
- `bequest.js` – testamenterte gjenstander: hvem de er testamentert til, og at de står utenfor fordelingen
- `distribution.js` – jevn fordeling etter fordelingsverdi, og «Tildel alle som bare én ønsker»
- `disposition.js`, `dispositionLabels.js` – gjenstander ingen vil ha (selge, gi bort, kaste)
- `distributionSummary.js` – oversikten per arving og det som ikke er avklart
- `approval.js` – forslag og godkjenning av fordelingen
- `eventText.js` – tekstene i historikken (fordelingsloggen)
- `distributionPdf.js` – protokollen som PDF

Alle regler håndheves i databasen; her er kallene, beregningene og tekstene.
