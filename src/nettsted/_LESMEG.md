# Designsystemet for markedssidene

Layout, seksjoner og CSS for de fire offentlige markedssidene (`/`, `/slik-fungerer-det`, `/om-oss`, `/kontakt`),
etter «designdemo v4» (desember 2026). Sidene selv ligger i `src/pages/offentlig/`. All CSS står i `site.css` og
gjelder bare inne i rotklassen `.ak`. Bakgrunnen står i `docs/ny-offentlig-nettside.md`.

- `SiteLayout.jsx` – rammen: header (`SiteHeader`, brukes også av veiviseren og `/personvern`) med «Bestill her» og «Prøv demo», og bunntekst. Innloggede får samme meny, med «Mine bo» i stedet for «Logg inn»
- `PageHero.jsx` – den mørke sidetoppen på undersidene, med brødsmule
- `Signature.jsx` – filmen på forsiden: stillbildet og «Se video»
- `filmer.js` – filene til de to filmene på norsk og engelsk, og valget mellom 16:9 og 4:5
- `FilmDialog.jsx` – dialogen filmene spilles i (forsiden og «Slik fungerer det»)
- `Rotator.jsx` – ordskiftet i overskriften (én rolig runde) og knappen som stanser det
- `Faq.jsx` – spørsmål og svar
- `icons.jsx` – ikonene
- `useDemo.js` – «Prøv demo»; `useBestill.js` – «Bestill her» (innlogging, så «Nytt bo» og betaling); `useHydrated.js` – sant når React har tatt over
- `site.css` – all CSS for markedssidene
