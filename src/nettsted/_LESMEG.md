# Designsystemet for markedssidene

Layout, seksjoner og CSS for de fire offentlige markedssidene (`/`, `/slik-fungerer-det`, `/om-oss`, `/kontakt`).
Sidene selv ligger i `src/pages/offentlig/`. All CSS står i `site.css` og gjelder bare inne i rotklassen `.ak`.
Bakgrunnen står i `docs/ny-offentlig-nettside.md`.

- `SiteLayout.jsx` – rammen: header (`SiteHeader`, brukes også av veiviseren) og bunntekst
- `PageHero.jsx` – sidetoppen på undersidene
- `Signature.jsx` – overgangen fra mørkt til lyst, med produktfilmen
- `Journey.jsx` – produktreisen i fire steg (uten JavaScript)
- `Rotator.jsx` – ordskiftet i overskriften
- `Faq.jsx` – spørsmål og svar
- `MobileDock.jsx` – den faste demoknappen på mobil
- `Shot.jsx` – skjermbilder med etikett (`Img`, `Cap`)
- `icons.jsx` – ikonene og pil-lenken
- `useDemo.js` – «Prøv demo»; `useHydrated.js` – sant når React har tatt over
- `site.css` – all CSS for markedssidene
