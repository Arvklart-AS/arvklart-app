# E-postmaler

Malene Supabase Auth sender, på norsk eller engelsk etter `user_metadata.lang`:

- `confirmation.html` – bekreft registrering
- `recovery.html` – nytt passord
- `magic_link.html` – innloggingslenke
- `email_change.html` – bekreft ny e-postadresse

De legges inn i Supabase-dashbordet for hånd (se [supabase/_LESMEG.md](../_LESMEG.md)). `test/e-postmaler/render.go`
sjekker at de kan tolkes, og at språket blir riktig.
