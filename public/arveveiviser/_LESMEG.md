# Arveveiviseren

«Hvem arver – og hvor mye?»: spørsmål, beregning etter arveloven, forklaringer og rapport (PDF). Vanlig JavaScript
(moduler), uten React. Vises direkte i siden på `/veiviser` (forhåndsrendret, `src/seo/veiviserHost.js`) og i en
iframe (`ramme.html`) fra et bo og for engelsk.

**Juridisk innhold**
- `questions.js` – spørsmålene, i rekkefølge
- `flow.js` – hvilke spørsmål som gjelder, og opprydding når et svar endres
- `facts.js` – fakta avledet av svarene; `conditions.js` – betingelsene spørsmål og regler bruker
- `heirs.js` – arvefølgen etter loven; `calculate.js` – beregningen (skifte og uskifte); `grunnbelop.js` – G
- `rules.js` – forklaringer, advarsler og neste steg; `sources.js` – kildene reglene peker til
- `engine.js` – samler alt til et forklart resultat; `engine_en.js` – de samme tekstene på engelsk

**Tekst og visning**
- `sections.js` – tidslinjen (fem faser), ordlisten og ressursene; `intro.js` – startkortet
- `glossary.js` – forklaringer på fagord; `text.js` – felles teksthjelpere; `i18n.js` – norsk/engelsk (`tr`, `field`)
- `ui.js` – skjemaet og resultatet; `page.js` – knappene i tidslinje, ordliste og ressurser
- `report.js` – rapporten og data som lagres i boet; `pdf.js` – PDF-en (jsPDF fra cdnjs ved behov)
- `icons.js` – ikonene; `ramme.html` – siden i iframen; `lang-early.js` – setter språket før siden vises

Ny tekst skrives i `sections.js`/`intro.js`/`questions.js`, aldri i HTML-en. Testene ligger i `test/arveveiviser/`,
og `test/testdata/veiviser-tekst.json` er fasiten for teksten på `/veiviser`.
Hva det juridiske innholdet er kontrollert mot, står i `docs/veiviser/kildekontroll-2026-12.md`.
