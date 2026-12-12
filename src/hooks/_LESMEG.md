# React-hooks

- `useEstateData.js` – henter et bo med gjenstander og kategorier og laster på nytt ved endringer (sanntid). Brukes av oversikten og gjenstandslisten.
- `useEstateStatus.js` – statusen i et bo (de fire stegene og «Anbefalt nå»), hentet én gang og delt av toppfeltet og stegsidene. `refreshEstateStatus` henter på nytt
- `usePlan.jsx` – abonnementslogikken (alle har full tilgang i dag). Skal ikke endres uten diskusjon.
