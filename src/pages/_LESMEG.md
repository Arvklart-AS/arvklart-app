# Sider

Én fil per side, ordnet etter del av tjenesten. Rutene står i `src/App.jsx` (og i tabellen i CLAUDE.md).
Offentlige sider importeres direkte i `App.jsx`; sidene i den innloggede appen lastes ved behov (`src/appPages.js`).

| Mappe | Sider |
|-------|-------|
| `offentlig/` | Synlige uten innlogging: forsiden, «Slik fungerer det», om oss, kontakt, guidene og personvern |
| `konto/` | Innlogging, nytt passord, profil, invitasjonslenken og «Min konto» |
| `bo/` | Inne i et bo: mine bo, oversikten, arvinger, administrasjon og det praktiske |
| `veiviser/` | `GuidePage.jsx` – arveveiviseren (`/veiviser` og `/estate/:id/guide`) |
| `founder/` | `FounderPage.jsx` – founder-dashboardet (`/founder`) |
