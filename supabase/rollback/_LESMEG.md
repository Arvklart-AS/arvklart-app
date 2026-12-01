# Tilbakerulling

`<migrering>.down.sql` ruller tilbake migreringen med samme navn i `../migrations/`. Kjøres bare ved feil og etter
godkjenning, og kommentaren øverst i hver fil sier hva som må gjøres først (ofte å rulle tilbake frontend).
