# Komponenter for fordelingen

- `ReasonEditor.jsx` – begrunnelsen på eget ønske («Si hvorfor»)
- `TalkFirstList.jsx` – «Snakk sammen først»: radene på «Fordel» med begrunnelsene som sitater, «Trekk ønsket mitt» og plass til administratorens handling
- `ApprovalPanel.jsx` – forslag og godkjenning av fordelingen (på `/fordeling`)
- `FordelTabs.jsx` – fanene på steg 3 «Fordel» («Ønskes av flere», «Ingen vil ha», «Hvem får hva») og innledningen
- `MethodBand.jsx` – de tre fordelingsmetodene, med «Slik fordeles det» og valg av metode for administrator
- `OverviewTable.jsx` – «Hvem får hva»: per arving det som er tildelt, verdien og forskjellen mot andelen (tabell, liste på mobil)
- `SingleAssign.jsx` – «Tildel det bare én ønsker» på «Fordel» (administrator)
- `BequestPanel.jsx` – «Testament» på gjenstandssiden: hvem gjenstanden er testamentert til; administrator registrerer og fjerner det

Logikken står i `src/lib/fordeling/`; reglene håndheves i databasen.
