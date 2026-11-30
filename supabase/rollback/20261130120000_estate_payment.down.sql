-- Tilbakerulling av 20261130120000_estate_payment.sql. Rull tilbake 20261130120100 først (estates_insert).
-- Ordrene slettes ikke (de er grunnlaget for betalinger som er gjennomført); bare funksjonen fjernes.
drop function if exists public.complete_estate_order(uuid, text, text, integer, text);
