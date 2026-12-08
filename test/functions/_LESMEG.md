# Tester for edge-funksjonene

Tester logikken i `supabase/functions/_shared/` i Node (22.18+ leser TypeScript direkte; eldre Node hopper over).
Samme temamapper som `_shared/`, og testene er oppkalt etter modulen (`verdi/market.ts` → `verdi/market.test.js`).

- `fakeSupabase.js` – enkel Supabase-klient i minnet, brukt av slettetestene
- `demo/demoLoginHandler.test.js` – demoinnloggingen (eneste test i mappen)
