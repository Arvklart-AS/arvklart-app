# Bilder og film til markedssidene

Portretter (`t-<navn>-<bredde>.webp`, den største i originalens oppløsning), logomasken (`logo-maske.png`), silkebildet i sidetoppene (`silke.webp`), tre små bilder fra
eksempelboet til de tegnede produktvisningene (`plakat-maleri`, `plakat-vase`, `plakat-servise`) og filmene til
forsiden og «Slik fungerer det», på norsk og engelsk, for PC og mobil, med hvert sitt stillbilde
(`forsidefilm-{no,en}[-mobil]` og `slik-fungerer-det-{no,en}[-mobil]`, listet i `src/nettsted/filmer.js`). Brukes av `src/nettsted/` og sidene i
`src/pages/offentlig/`.

`test/seo/nettsted.test.js` sjekker at hver fil brukes, og at ingen bilder har EXIF/GPS, XMP, IPTC eller kommentarer.
Fjern filen når den ikke lenger brukes. Bakgrunnen for bildene og filmen står i `docs/ny-offentlig-nettside.md`.
