# Bilder og film til markedssidene

Portretter (`t-<navn>-<bredde>.webp`, den største i originalens oppløsning), logomasken (`logo-maske.png`), silkebildet i sidetoppene (`silke.webp`), tre små bilder fra
eksempelboet til de tegnede produktvisningene (`plakat-maleri`, `plakat-vase`, `plakat-servise`) og produktfilmene
med plakatbilder (`forsidefilm-{no,en}[-mobil]`, `produktvideo`). Brukes av `src/nettsted/` og sidene i
`src/pages/offentlig/`.

`test/seo/nettsted.test.js` sjekker at hver fil brukes, og at ingen bilder har EXIF/GPS, XMP, IPTC eller kommentarer.
Fjern filen når den ikke lenger brukes. Bakgrunnen for bildene og filmen står i `docs/ny-offentlig-nettside.md`.
