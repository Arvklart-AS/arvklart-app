-- Bo opprettes bare etter betaling (se 20261130120000_estate_payment.sql): policyen estates_insert fjernes, så
-- klienten ikke kan opprette bo selv. Bo lages da bare av complete_estate_order() (service role, etter at Stripe har
-- bekreftet betalingen). Bo som finnes, berøres ikke.
--
-- Kjøres når frontenden med betaling er i drift; før det bruker «Nytt bo» i produksjon fortsatt direkte innsetting.
-- Kjøres 20261007_security_hardening.sql på nytt, kommer estates_insert tilbake; kjør da denne fila etterpå.
drop policy if exists "estates_insert" on public.estates;
