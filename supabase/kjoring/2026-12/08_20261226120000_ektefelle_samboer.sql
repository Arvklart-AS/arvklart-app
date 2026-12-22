-- Kjøreskript 8 av 8: 20261226120000_ektefelle_samboer
-- Laget av scripts/kjoreskript.mjs fra supabase/migrations/20261226120000_ektefelle_samboer.sql. Ikke rediger for hånd.
-- Lim inn HELE fila i SQL Editor og kjør. Alt skjer i én transaksjon: feiler noe, er ingenting endret.
-- Kjøres etter 20261225120000. Sier den «Kontroll feilet», stopp og si fra før dere går videre.

begin;
set local lock_timeout = '5s';

-- Rekkefølgen: forrige migrering må være registrert, og denne må ikke være det
do $kjoring$ begin
  if not exists (select 1 from supabase_migrations.schema_migrations where version = '20261225120000') then
    raise exception 'Feil rekkefølge: % er ikke registrert. Kjør forrige skript først.', '20261225120000';
  end if;
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261226120000') then
    raise exception 'Allerede kjørt: % er registrert. Ingenting er endret.', '20261226120000';
  end if;
end $kjoring$;

-- Forslag som venter og er utdatert, før migreringen (skal være det samme etterpå)
create temp table kjoring_for on commit drop as
  select count(*) as utdatert from public.distribution_versions v
  where v.approved_at is null and public.distribution_state_hash(v.estate_id) <> v.state_hash;

-- ── Migreringen, uendret ─────────────────────────────────────────────────────────
-- Ektefelle og samboer skilles (produktanalysen 18.12.2026; docs/produktanalyse-2026-12-18.md, punkt 6).
--
-- Til nå er ektefelle, registrert partner og samboer lagret med samme relasjon («Ektefelle / Partner»), så appen kunne
-- ikke si om arveloven §§ 113–114 (ektefelle) eller husstandsfellesskapsloven § 2 (samboer) gjelder. Fra nå kan
-- relasjonen være «Ektefelle / registrert partner» eller «Samboer». Den eldre verdien står uendret i dataene (ingen rad
-- skrives om) og vises som «Ektefelle eller samboer – ikke avklart», så administrator kan velge.
--
-- heirs.relationship er en vanlig tekstkolonne som administrator kan endre (RLS heirs_update), så det trengs ingen ny
-- kolonne. Endringen logges som før (heir_changed) og gjør et forslag som venter, utdatert, som andre endringer i listen.
--
-- add_spouse_claim() godtar de tre verdiene. claim_party() tar med relasjonen i hendelsene om ektefellens rett
-- (claim_added, claim_outcome_proposed, claim_confirmed, claim_withdrawn), så historikken kan nevne riktig lov.
-- Signaturen, rettighetene og alt annet er uendret. Kan kjøres flere ganger.
-- Etter kjøring: has_function_privilege('authenticated', 'public.add_spouse_claim(uuid, uuid, text)', 'EXECUTE') er true.
-- Kjøres etter 20261224120000_ektefellens_rett.sql. Tilbakerulling: rollback/20261226120000_ektefelle_samboer.down.sql

-- Partene i et krav til loggen; ved ektefellens rett også relasjonen på listen
create or replace function public.claim_party(c public.ownership_claims)
returns jsonb language sql security definer stable set search_path = public as $$
  select jsonb_build_object('claim_id', c.id, 'heir_id', c.claimant_heir_id,
    'name', coalesce((select name from heirs where id = c.claimant_heir_id), c.claimant_name),
    'outside', c.claimant_heir_id is null)
    || case when c.kind = 'spouse_right' then jsonb_build_object('kind', c.kind,
         'relationship', (select relationship from heirs where id = c.claimant_heir_id)) else '{}'::jsonb end
$$;

create or replace function public.add_spouse_claim(p_item uuid, p_heir uuid, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_item items%rowtype;
  v_heir heirs%rowtype;
  v_reason text := nullif(btrim(coalesce(p_reason, ''), E' \t\n\r'), '');
  c ownership_claims%rowtype;
begin
  select * into v_item from items where id = p_item for update;
  if not found or not public.is_estate_member(v_item.estate_id) then raise exception 'Fant ikke gjenstanden' using errcode = '42501'; end if;
  if public.is_demo_user() or v_item.estate_id = 'deed0001-0000-0000-0000-000000000001'::uuid then
    raise exception 'Demoen kan ikke registrere ektefellens rett' using errcode = '42501';
  end if;
  select * into v_heir from heirs where id = p_heir and estate_id = v_item.estate_id;
  if not found then raise exception 'Personen står ikke på listen i boet' using errcode = '22023'; end if;
  -- Ektefelle/registrert partner (arveloven §§ 113–114), samboer (husstandsfellesskapsloven § 2) eller den eldre verdien
  -- som ikke skiller dem
  if v_heir.relationship is null or v_heir.relationship not in ('Ektefelle / registrert partner', 'Samboer', 'Ektefelle / Partner') then
    raise exception 'Bare en ektefelle, registrert partner eller samboer på listen kan overta innbo etter arveloven §§ 113–114 eller husstandsfellesskapsloven § 2' using errcode = '22023';
  end if;
  if v_heir.receives_items is false then
    raise exception 'Personen er registrert som ikke mottaker av gjenstander' using errcode = '22023';
  end if;
  if v_reason is null then raise exception 'Skriv hva det bygger på' using errcode = '22023'; end if;
  if char_length(v_reason) > 1000 then raise exception 'Begrunnelsen er for lang' using errcode = '22023'; end if;
  if v_item.ownership_status is not null then
    raise exception 'Noen gjør allerede krav på gjenstanden' using errcode = '22023';
  end if;
  if coalesce(v_item.status, 'active') = 'assigned' then
    raise exception 'Gjenstanden er tildelt. Angre tildelingen først.' using errcode = '22023';
  end if;
  if v_item.bequest_heir_id is not null or v_item.bequest_name is not null then
    raise exception 'Gjenstanden er registrert som testamentert. Fjern det først.' using errcode = '22023';
  end if;
  if v_item.disposition is not null then
    raise exception 'Gjenstanden har et valg under «Ingen vil ha». Fjern valget først.' using errcode = '22023';
  end if;
  insert into ownership_claims (estate_id, item_id, claimant_heir_id, reason, kind, created_by)
  values (v_item.estate_id, v_item.id, v_heir.id, v_reason, 'spouse_right', auth.uid())
  returning * into c;
  update items set ownership_status = 'disputed' where id = v_item.id;
  perform public.log_estate_event(v_item.estate_id, v_item.id, 'claim_added', public.claim_party(c) || jsonb_build_object('reason', v_reason));
  return jsonb_build_object('changed', true, 'id', c.id);
end;
$$;

notify pgrst, 'reload schema';
-- ── Slutt på migreringen ─────────────────────────────────────────────────────────

-- Kontroller (fra supabase/APPLIED.md)
do $kjoring$ begin
  if not (has_function_privilege('authenticated', 'public.add_spouse_claim(uuid, uuid, text)', 'EXECUTE')) then raise exception 'Kontroll feilet: %', 'add_spouse_claim kan fortsatt kalles av innloggede'; end if;
  if not (not has_function_privilege('authenticated', 'public.claim_party(public.ownership_claims)', 'EXECUTE')) then raise exception 'Kontroll feilet: %', 'claim_party er intern'; end if;
  if (select count(*) from public.distribution_versions v
      where v.approved_at is null and public.distribution_state_hash(v.estate_id) <> v.state_hash)
     <> (select utdatert from kjoring_for) then
    raise exception 'Kontroll feilet: %', 'et forslag som venter, ble utdatert av migreringen';
  end if;
end $kjoring$;

insert into supabase_migrations.schema_migrations (version, name) values ('20261226120000', 'ektefelle_samboer');

commit;

select '20261226120000' as kjort, 'ektefelle_samboer' as navn, 'OK' as status;
