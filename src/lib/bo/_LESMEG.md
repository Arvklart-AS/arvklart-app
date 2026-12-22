# Boet

- `estateOverview.js` – oversikten i boet: tallene, «Anbefalt nå» og nedtrekksgruppene
- `estateSteps.js` – de fire stegene (Bo og familie, Gjenstander, Fordel, Godkjenning og avslutting): fremdrift for familien og status for deg
- `estateProgress.js` – hva som gjenstår, og når en gjenstand er avklart (samme regel som i databasen)
- `decisions.js` – «nei takk» (`item_passes`), begrunnelser på ønsker og tallene «Hva gjenstår» trenger
- `answers.js` – svaret ditt på en gjenstand («Vil ha», «Nei takk» eller ikke svart), brukt av gjenstandslisten og gjenstandssiden
- `heirResponses.js` – svar registrert for personer uten konto: lagt inn som ønsker og «nei takk», hvem som kan registrere, og hvem som fortsatt mangler svar (ren logikk)
- `heirResponsesApi.js` – lesing av de registrerte svarene (gjenstandene med svarene lagt inn) og kallet `set_heir_response`
- `reasonDraft.js` – påbegynt begrunnelse, tatt vare på i fanen
- `categories.js` – visningsnavn for kategoriene
- `itemFilters.js` – filtrene i gjenstandslisten (`?vis=…&kategori=…&sok=…`)
- `invite.js` – invitasjonsmeldingen; `joinEstate.js` – bli med i et bo med kode
- `wizardEstate.js` – lagring av arveveiviseren i et bo
