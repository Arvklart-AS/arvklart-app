# Felles komponenter

- `UI.jsx` – `Avatar`, `Card`, `Overline` (overlinjen over sideoverskrifter) og `Modal` (dialog med riktig fokus og Esc)
- `Toast.jsx` – meldinger nederst på skjermen
- `TopBar.jsx` – toppfeltet i den innloggede appen (stegene, navneknappen med statuspanelet), demobanneret og bunnteksten. Lastes ved behov og tar med `appCss.js`
- `Steps.jsx` – fremdriftslinjen med de fire stegene øverst på stegsidene, sidehodet («Steg N», overskrift, innledning), statusikonene og initialene
- `PageErrorBoundary.jsx` – melding når en side ikke kan lastes
- `StoredImage.jsx` – bilder fra Storage med signerte URL-er (bruk alltid denne, aldri `<img src={item.image_url}>`)
- `ItemThumb.jsx` – bildet av gjenstanden ved hver handling, stort ved trykk
- `TextSizeControl.jsx` – valg av tekststørrelse
- `FeedbackWidget.jsx` – tilbakemeldingsknappen
- `AnalyticsConsent.jsx` – samtykke til statistikk på offentlige sider
