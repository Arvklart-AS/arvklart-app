# Edge-funksjoner

Deno-funksjoner hos Supabase, én mappe per funksjon med `index.ts`. Logikken ligger i `_shared/`, så den kan
testes i Node (`test/functions/`). Utrulling og flagg står i [supabase/_LESMEG.md](../_LESMEG.md).

| Funksjon | Hva |
|----------|-----|
| `analyze-item` | AI-analyse av bilder av en gjenstand |
| `estimate-value` | Verdianslag: markedsmotoren først, ellers et veiledende AI-anslag |
| `estate-checkout` | Betaling for et nytt bo (Stripe Checkout) |
| `stripe-webhook` | Varsler fra Stripe; oppretter boet når betalingen er bekreftet |
| `demo-login` | «Prøv demo»: nullstiller demoboet og logger inn |
| `delete-account` | Sletter egen konto (GDPR) |
| `founder-delete` | Sletting av bo eller konto fra founder-dashboardet |
| `cleanup-closed-estates` | Sletting av avsluttede bo. **Ikke i drift** |
| `cleanup-orphan-images` | Manuell opprydding av foreldreløse bilder |
| `migrate-legacy-images` | Engangsjobb: flyttet eldre bilder inn i boets mappe |

Funksjoner som koster penger (AI), krever innlogget bruker.
