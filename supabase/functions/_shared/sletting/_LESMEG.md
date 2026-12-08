# Sletting

- `deleteAccount.ts`, `deleteAccountHandler.ts` – sletting av egen konto (`delete-account`)
- `founderDelete.ts` – sletting av et bo eller en konto fra founder-dashboardet (`founder-delete`)
- `estateFiles.ts` – finner og sletter filene til et bo (aldri filer et annet bo også bruker)
- `closedEstates.ts` – sletting av avsluttede bo. **Ikke i drift**
- `cleanup.ts` – felles for vedlikeholdsjobbene: tilgang med `x-cron-secret` og kjøreloggen `cleanup_runs`

Rutinen står i `docs/sletting-av-bo.md`.
