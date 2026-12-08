# Betaling

- `checkoutFlow.js` – det rene i betalingen (prisen, venting på boet og lesing av tilbakeadressen fra Stripe). Liten med vilje: offentlige sider importerer bare denne
- `estateCheckout.js` – kallene til edge-funksjonen `estate-checkout`; lastes ved behov

Prisen (`ESTATE_PRICE_NOK`) må følge prisen i Stripe. Oppsettet står i `docs/stripe-betaling.md`.
