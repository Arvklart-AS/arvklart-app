# Betaling

- `stripe.ts` – Stripe uten SDK: kall mot API-et og kontroll av webhook-signaturen
- `estateCheckout.ts` – `estate-checkout`: oppretter ordren og Checkout-økten, og bekrefter når brukeren er tilbake
- `stripeWebhook.ts` – `stripe-webhook`: varsler om betalt, utløpt eller feilet økt
- `estateOrders.ts` – ordrene i databasen, og opprettelsen av boet når ordren er betalt

Oppsettet står i `docs/stripe-betaling.md`.
