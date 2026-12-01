# Stripe – det som gjenstår

> **Status 2026-11-30:** live. Testet i sandkassen (betaling → webhook → bo opprettet). Supabase bruker live-verdiene: en begrenset live-nøkkel (`rk_live_…`, kan opprette Checkout-økter), prisen `price_1Uhbkp7UYwZLsOnaEYouZdZW` (produktet «Arvklart», 1 990 NOK, engangspris), live-webhooken `we_1UhcfJ7UYwZLsOnapfbd4FK5` og `CHECKOUT_ORIGINS=https://www.arvklart.no`. Forhåndsvisningene kan derfor ikke starte betalinger. Sandkassen («Arvklart AS sandbox») har sin egen pris og webhook, som er klare hvis forhåndsvisningene skal testes igjen: bytt da hemmelighetene tilbake til sandkassen. Det som fortsatt står åpent, er under «Bør avklares før live».

Betaling for nye bo med Stripe Checkout (Stripes egen betalingsside). Et nytt bo koster **1 990 kr** (engangsbeløp per bo). Demoen kan ikke kjøpe, og bo som finnes fra før, er fortsatt gratis. Denne fila er stedet for alt som må gjøres før betalingen virker og før den går live.

## Verdier som må settes

Koden har ingen plassholdere. Nøklene og prisen leses fra hemmelighetene til edge-funksjonene (Supabase secrets), ikke fra `.env`. De er bare for serveren og skal **aldri** ha `VITE_`-prefiks. Appen trenger ingen publiserbar nøkkel (`pk_…`), fordi brukeren sendes videre til Stripes side.

**Filer som leser verdiene:**
- [supabase/functions/estate-checkout/index.ts](../supabase/functions/estate-checkout/index.ts)
- [supabase/functions/stripe-webhook/index.ts](../supabase/functions/stripe-webhook/index.ts)

| Felt | Verdi nå | Hva som skal settes |
|------|----------|---------------------|
| `mode` | `payment` | Riktig for et engangsbeløp. Endres bare hvis det blir abonnement. |
| `line_items[].price` | hemmeligheten `STRIPE_PRICE_ID` (ikke satt) | Pris-ID-en (`price_…`) for «Arvklart – ett bo», **1 990 NOK, engangspris** (ikke gjentakende), fra [Stripe → Produkter](https://dashboard.stripe.com/test/products). Testmodus og livemodus har hver sin pris-ID. |
| `success_url` | `<adressen brukeren kom fra>/app?betaling=fullfort&ordre=<id>` (eller `/veiviser?…`) | Ingenting. Adressen bygges av koden, men bare for adresser i `CHECKOUT_ORIGINS`. |
| `cancel_url` | `<adressen brukeren kom fra>/app?betaling=avbrutt&ordre=<id>` (eller `/veiviser?…`) | Ingenting, som over. |
| `STRIPE_SECRET_KEY` | ikke satt | `sk_test_…` fra [API-nøkler i testmodus](https://dashboard.stripe.com/test/apikeys); `sk_live_…` når det går live. Bruk gjerne en begrenset nøkkel (`rk_…`) med skrivetilgang bare til Checkout Sessions. |
| `STRIPE_WEBHOOK_SECRET` | ikke satt | `whsec_…` fra webhooken (se steg 4 under). |
| `CHECKOUT_ORIGINS` | `https://www.arvklart.no` (standard) | Legg til forhåndsvisningene mens det testes, se steg 3. |

Prisen som vises i appen, vilkårene og veiviseren, står i `ESTATE_PRICE_NOK` i [src/lib/betaling/checkoutFlow.js](../src/lib/betaling/checkoutFlow.js) og i [public/arveveiviser/ui.js](../public/arveveiviser/ui.js). Stripe-prisen er den som faktisk trekkes. Endres prisen i Stripe, må disse endres i samme slengen (testen `test/lib/betaling/estateCheckout.test.js` sjekker at appen og veiviseren er like).

## Parametere fra Checkout Studio

Satt slik de er valgt i Checkout Studio.

**Fil:** [supabase/functions/_shared/betaling/estateCheckout.ts](../supabase/functions/_shared/betaling/estateCheckout.ts) (kallet til `createCheckoutSession`)

| Parameter | Verdi |
|-----------|-------|
| `ui_mode` | `hosted_page` |
| `billing_address_collection` | `auto` |
| `phone_number_collection` | `{ enabled: false }` |
| `automatic_tax` | `{ enabled: false }` |
| `allow_promotion_codes` | `false` |
| `submit_type` | `auto` |
| `integration_identifier` | `hosted_web_0002` |
| `origin_context` | `web` |

`payment_method_collection` (`always`) er utelatt, fordi den bare gjelder abonnement.

Integrasjonen bruker Stripes REST-API direkte, uten Stripe-SDK, og sender ikke `Stripe-Version`. Da gjelder API-versjonen kontoen står på. `ui_mode: 'hosted_page'`, `integration_identifier` og `origin_context` krever en ny API-versjon. Avviser Stripe dem, står feilen i loggen til `estate-checkout` (`Stripe: …`), og appen sier «Vi fikk ikke startet betalingen». Da settes `ui_mode` til `hosted`, eller kontoens API-versjon oppdateres i dashbordet.

Disse er lagt til i tillegg, og trengs for at flyten virker:

| Parameter | Hvorfor |
|-----------|---------|
| `client_reference_id`, `metadata.order_id`, `payment_intent_data.metadata.order_id` | Ordre-ID-en webhooken bruker for å finne hvilket bo som er betalt |
| `customer_email` | Fylt ut med e-posten brukeren er logget inn med |
| `locale` | Betalingssiden på norsk eller engelsk, som appen |

Navnet og beskrivelsen av boet sendes **ikke** til Stripe, bare til vår database.

## Oppsett, steg for steg (testmodus)

Forhåndsvisningene og produksjonen bruker **samme Supabase-prosjekt**. Rekkefølgen under gjør at betalingen kan testes i forhåndsvisningen uten at noe endres for dem som bruker arvklart.no i dag.

1. **Pris i Stripe (testmodus):** lag produktet «Arvklart – ett bo» med en engangspris på 1 990 NOK, og kopier pris-ID-en.
2. **Database:** kjør [20261130120000_estate_payment.sql](../supabase/migrations/20261130120000_estate_payment.sql) i SQL Editor, og registrer den i `schema_migrations`. Den lager bare ordretabellen og funksjonen, og endrer ingenting for appen i drift. Oppdater [supabase/APPLIED.md](../supabase/APPLIED.md). **Ikke** kjør `20261130120100` ennå.
3. **Hemmeligheter og funksjoner** (se også [supabase/_LESMEG.md](../supabase/_LESMEG.md)):
   ```bash
   supabase secrets set STRIPE_SECRET_KEY='sk_test_…' STRIPE_PRICE_ID='price_…'
   supabase secrets set CHECKOUT_ORIGINS='https://www.arvklart.no,https://arvklart-*-arvklart.vercel.app,https://arvklart-git-*-rinntelligences-projects.vercel.app'
   supabase functions deploy estate-checkout --use-api
   supabase functions deploy stripe-webhook --no-verify-jwt --use-api
   ```
   Stjernen dekker bare ett ledd uten punktum, så den kan ikke peke til et annet domene.
4. **Webhook i Stripe (testmodus):** [Workbench → Webhooks](https://dashboard.stripe.com/test/workbench/webhooks) → nytt endepunkt `https://<prosjekt-ref>.supabase.co/functions/v1/stripe-webhook` med hendelsene `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed` og `checkout.session.expired`. Kopier signeringshemmeligheten:
   ```bash
   supabase secrets set STRIPE_WEBHOOK_SECRET='whsec_…'
   ```
5. **Test i forhåndsvisningen** av PR-en, med en vanlig testkonto (ikke demoen):
   - «+ Nytt bo» på `/app` → kryss av for vilkårene → «Gå til betaling (1 990 kr)» → betal med testkort → du kommer tilbake, og boet åpnes.
   - Avbryt på Stripe-siden → «Betalingen ble avbrutt», og intet bo er opprettet.
   - Veiviseren (`/veiviser`) → «Lagre i et bo» → nytt bo → betal → resultatet er lagret i det nye boet.
   - I Stripe-dashbordet: webhooken har svart 200. I databasen: ordren står som `completed` med `estate_id`.

### Testkort

| Kort | Resultat |
|------|----------|
| `4242 4242 4242 4242` | Betaling godkjent |
| `4000 0025 0000 3155` | Krever 3D Secure (godkjenn i vinduet) |
| `4000 0000 0000 9995` | Avvist (ikke nok dekning) |

Bruk en hvilken som helst fremtidig utløpsdato, CVC og postnummer. Flere finnes på [docs.stripe.com/testing](https://docs.stripe.com/testing).

## Live

1. Aktiver Stripe-kontoen for Arvklart AS (org.nr., bankkonto, og om selskapet er mva-registrert).
2. Lag prisen i **livemodus** og en webhook i livemodus mot samme adresse. Sett `STRIPE_SECRET_KEY` (`sk_live_…`), `STRIPE_PRICE_ID` og `STRIPE_WEBHOOK_SECRET` til liveverdiene. Fra da av trekker også forhåndsvisningene ekte penger, så ta forhåndsvisningene ut av `CHECKOUT_ORIGINS`.
3. Slå PR-en sammen til `main`.
4. Kjør [20261130120100_estates_insert_paid_only.sql](../supabase/migrations/20261130120100_estates_insert_paid_only.sql). Først nå kan ingen opprette bo uten å betale. Oppdater APPLIED.md.
5. Gjør et ekte kjøp, og refunder det i Stripe-dashbordet.

## Hvordan det virker

1. Brukeren fyller inn navnet på boet, godtar vilkårene og trykker «Gå til betaling». Appen kaller `estate-checkout` (`create`), som lager en ordre i `estate_orders` og en Checkout-økt, og sender brukeren til Stripe.
2. Brukeren betaler hos Stripe og sendes tilbake til `/app?betaling=fullfort&ordre=…` (eller `/veiviser?…`).
3. Stripe varsler `stripe-webhook` (signaturen sjekkes), som kaller `complete_estate_order()`. Den oppretter boet med kjøperen som eier og administrator, og bare én gang per ordre. Det samme skjer om appen spør `estate-checkout` (`confirm`) før varselet har kommet. Boet opprettes bare når økten er betalt med beløpet ordren ble laget med.
4. Appen åpner boet. Fra veiviseren lagres resultatet i det nye boet.

Nye filer: `supabase/functions/estate-checkout/`, `supabase/functions/stripe-webhook/`, `supabase/functions/_shared/{stripe,estateCheckout,stripeWebhook,estateOrders}.ts`, `src/lib/{estateCheckout,checkoutFlow}.js`, de to migreringene med tilbakerulling, og testene i `test/functions/`, `test/lib/betaling/estateCheckout.test.js`, `test/db/rls.sql` og `test/e2e/`.

## Bør avklares før live

- **Angrerett:** vilkårene sier nå 14 dagers angrerett med full refusjon på e-post (admin@arvklart.no). Det er det enkleste og tryggeste, men det bør leses av noen med juridisk kompetanse. Refusjon gjøres for hånd i Stripe-dashbordet; boet blir stående.
- **Kvittering og mva:** slå på e-postkvitteringer i Stripe (Settings → Emails). Avklar om Arvklart AS er mva-registrert, og om kvitteringen oppfyller bokføringsreglene (salgsdokument med org.nr.). Eventuelt kan `invoice_creation` slås på i Checkout.
- **Prisen på nettstedet:** forsiden og «Slik fungerer det» nevner ikke prisen ennå. Prisen står i vilkårene, i «Nytt bo» og i veiviseren før betalingen.
- **Feil som må følges opp:** feil beløp, demokonto eller ukjent ordre i webhooken logges med «FØLG OPP» i loggen til `stripe-webhook`. Brukeren har da betalt uten å få et bo, og må få det opprettet eller pengene tilbake.
- **Dataeksporten** under «Min konto» tar ikke med ordrene ennå.

## Ressurser

- Stripe-støtte: https://support.stripe.com
- Stripe MCP (for Claude): https://docs.stripe.com/mcp
- Checkout: https://docs.stripe.com/payments/checkout
- Webhooks og signaturkontroll: https://docs.stripe.com/webhooks
