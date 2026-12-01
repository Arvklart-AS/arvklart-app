# Testdata

Faste data testene leser.

- `settled_cases.json` – tilfellene for «avklart gjenstand», brukt av både `test/lib/bo/settled.test.js` og databasetestene
- `veiviser-tekst.json` – fasiten for teksten på `/veiviser`. Lages på nytt bare når teksten endres med vilje
- `content/guider/` – testguider til e2e-bygget (`ARVKLART_CONTENT_DIR=test/testdata/content`): én publisert og ett utkast
- `content-broken/guider/` – en guide med brutt lenke, for å sjekke at bygget stopper
