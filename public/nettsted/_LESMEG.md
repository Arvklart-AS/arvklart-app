# Bilder og film til markedssidene

Skjermbilder fra demoen (`f-`, `i-`, `j-`, `m-`, `p-`), portretter (`t-`), logomasken (`logo-maske.png`) og
produktfilmene med plakatbilder (`forsidefilm-{no,en}[-mobil]`, `produktvideo`). Brukes av `src/nettsted/` og
sidene i `src/pages/offentlig/`.

`test/seo/nettsted.test.js` sjekker at hver fil brukes, og at ingen bilder har EXIF/GPS, XMP, IPTC eller kommentarer.
Fjern filen når den ikke lenger brukes. Bakgrunnen for bildene og filmen står i `docs/ny-offentlig-nettside.md`.
