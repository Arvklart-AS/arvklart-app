# Fonter

Bodoni Moda (normal og kursiv, latinsk utvalg) til overskriftene på markedssidene og i appen, selvhostet med
lisensen (`OFL-bodoni-moda.txt`, SIL OFL 1.1). Lastes fra `src/nettsted/site.css` og `src/lib/utseende/estateTheme.js`.
Karla og Fraunces hentes fra Google Fonts (`index.html`); lag ingen lokal `@font-face` for Karla.

Filene er utvalget «latin» fra Google Fonts (med aksene `opsz` og `wght`). «latin-ext» mangler a–z, æøå og tall:
brukes det ved en feil, tegnes overskriftene med Times New Roman uten at noe ser ødelagt ut. `test/e2e/seo.mjs`
sjekker hvilken skrift nettleseren faktisk bruker.
