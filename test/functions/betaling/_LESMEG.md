# Tester for betalingen

- `stripe.test.js` – skjemakoding, kall mot API-et og webhook-signaturen
- `estateCheckout.test.js` – `estate-checkout`: hvem som kan betale, pris og tilbakeadresser
- `stripeWebhook.test.js` – `stripe-webhook`: bare signerte varsler, og boet opprettes når økten er betalt
