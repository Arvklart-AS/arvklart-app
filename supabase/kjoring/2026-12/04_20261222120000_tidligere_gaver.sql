-- Kjøreskript 4 av 8: 20261222120000_tidligere_gaver
-- Laget av scripts/kjoreskript.mjs fra supabase/migrations/20261222120000_tidligere_gaver.sql. Ikke rediger for hånd.
-- Lim inn HELE fila i SQL Editor og kjør. Alt skjer i én transaksjon: feiler noe, er ingenting endret.
-- Kjøres etter 20261221120000. Sier den «Kontroll feilet», stopp og si fra før dere går videre.

begin;
set local lock_timeout = '5s';

-- Rekkefølgen: forrige migrering må være registrert, og denne må ikke være det
do $kjoring$ begin
  if not exists (select 1 from supabase_migrations.schema_migrations where version = '20261221120000') then
    raise exception 'Feil rekkefølge: % er ikke registrert. Kjør forrige skript først.', '20261221120000';
  end if;
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261222120000') then
    raise exception 'Allerede kjørt: % er registrert. Ingenting er endret.', '20261222120000';
  end if;
end $kjoring$;

-- Forslag som venter og er utdatert, før migreringen (skal være det samme etterpå)
create temp table kjoring_for on commit drop as
  select count(*) as utdatert from public.distribution_versions v
  where v.approved_at is null and public.distribution_state_hash(v.estate_id) <> v.state_hash;

-- ── Migreringen, uendret ─────────────────────────────────────────────────────────
-- Tidligere gaver (produktanalysen 18.12.2026, funn 3, andre del; docs/produktanalyse-2026-12-18.md).
--
-- Familien kan registrere det arvelateren ga bort mens hen levde (penger, en bil, en gjenstand): hvem som fikk det,
-- hva det var, året, verdien da og om arvelateren sa at gaven skulle trekkes fra arven. Det er dette arveloven § 75
-- (gaver fra 2021) og gamle arvelov § 38 (gaver før 2021, jf. § 180) handler om.
--
-- Arvklart trekker ingenting fra og vurderer ikke om en gave skal avkortes. Gavene er opplysninger som står for seg
-- ved summen per person og i protokollen; de endrer aldri summen eller avviket fra arveandelen.
--
-- 1. Tabellen prior_gifts, med en person på listen som mottaker (heir_id). Verdien kan mangle (ukjent er aldri 0 kr).
--    advance: arvelaterens beskjed om å trekke fra: written (skriftlig), oral (muntlig), no (sa nei), unknown (vet ikke).
-- 2. Alle medlemmer i boet kan registrere en gave, også til andre (like muligheter for alle arvingene). Den som
--    registrerte gaven, og administrator, kan endre eller fjerne den. Alt går gjennom save_prior_gift() og
--    delete_prior_gift(), som logger (gift_added / gift_changed / gift_removed) – klientene kan bare lese tabellen.
--    Demokontoene og demoboet kan ikke registrere gaver.
-- 3. En person med registrerte gaver kan ikke fjernes fra listen fra appen (fjern gavene først).
-- 4. Fordelingens innholdsavtrykk (distribution_state) tar med gavene – bare i bo som har gaver, så avtrykket for alle
--    andre bo er uendret og ingen forslag blir utdatert av migreringen. Registreres, endres eller fjernes en gave
--    etterpå, blir forslaget utdatert, fordi protokollen viser gavene og de andre bør se dem før de godkjenner.
--
-- Avhenger av 20261221120000_testamenterte_gjenstander.sql (distribution_state bygger på den; kjøres etter den).
-- Rekkefølge: kan kjøres før eller etter frontenden; en eldre frontend viser bare ikke gavene.
-- Kan kjøres flere ganger. Tilbakerulling: rollback/20261222120000_tidligere_gaver.down.sql

-- ── 1. Tabellen ─────────────────────────────────────────────────────────────────

create table if not exists public.prior_gifts (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id) on delete cascade,
  heir_id uuid not null references public.heirs(id) on delete cascade,
  description text not null check (char_length(description) between 1 and 300),
  given_year smallint check (given_year between 1900 and 2100),
  value_then numeric(14, 2) check (value_then > 0),
  advance text not null default 'unknown' check (advance in ('written', 'oral', 'no', 'unknown')),
  note text check (note is null or char_length(note) <= 1000),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz
);
create index if not exists prior_gifts_estate_idx on public.prior_gifts (estate_id);
create index if not exists prior_gifts_heir_idx on public.prior_gifts (heir_id);

alter table public.prior_gifts enable row level security;
drop policy if exists "prior_gifts_select" on public.prior_gifts;
create policy "prior_gifts_select" on public.prior_gifts for select using (public.is_estate_member(estate_id));
revoke all on public.prior_gifts from anon, authenticated;
grant select on public.prior_gifts to authenticated;

-- ── 2. Sperre på listen ─────────────────────────────────────────────────────────

-- En person med registrerte gaver kan ikke fjernes fra listen (gavene ville forsvunnet uten spor i appen)
create or replace function public.guard_heir_gifts()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Bare fra appen; sletting av et helt bo (service_role) tar gavene med i samme operasjon
  if coalesce(auth.role(), '') <> 'authenticated' then return old; end if;
  if exists (select 1 from prior_gifts where heir_id = old.id) then
    raise exception '% har registrerte tidligere gaver og kan ikke fjernes. Fjern gavene først.', old.name
      using errcode = '42501';
  end if;
  return old;
end;
$$;
drop trigger if exists guard_heir_gifts on public.heirs;
create trigger guard_heir_gifts before delete on public.heirs
  for each row execute function public.guard_heir_gifts();

-- ── 3. save_prior_gift og delete_prior_gift ─────────────────────────────────────

-- Ny gave (p_gift null, i boet p_estate) eller endring av en (p_gift). Alle medlemmer kan registrere; den som
-- registrerte, og administrator, kan endre. Ikke demo. Logges.
create or replace function public.save_prior_gift(
  p_estate uuid, p_gift uuid, p_heir uuid, p_description text,
  p_year int default null, p_value numeric default null, p_advance text default 'unknown', p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  g prior_gifts%rowtype;
  v_estate uuid := p_estate;
  v_heir heirs%rowtype;
  v_desc text := nullif(btrim(coalesce(p_description, ''), E' \t\n\r'), '');
  v_note text := nullif(btrim(coalesce(p_note, ''), E' \t\n\r'), '');
  v_advance text := coalesce(nullif(p_advance, ''), 'unknown');
  v_id uuid;
  v_new jsonb;
  v_prev jsonb;
begin
  if p_gift is not null then
    select * into g from prior_gifts where id = p_gift for update;
    if not found or not public.is_estate_member(g.estate_id) or (p_estate is not null and p_estate <> g.estate_id) then
      raise exception 'Fant ikke gaven' using errcode = '42501';
    end if;
    v_estate := g.estate_id;
    if g.created_by is distinct from auth.uid() and not public.is_estate_admin(v_estate) then
      raise exception 'Bare den som registrerte gaven, eller administrator, kan endre den' using errcode = '42501';
    end if;
  elsif v_estate is null or not public.is_estate_member(v_estate) then
    raise exception 'Fant ikke boet' using errcode = '42501';
  end if;
  if public.is_demo_user() or v_estate = 'deed0001-0000-0000-0000-000000000001'::uuid then
    raise exception 'Demoen kan ikke registrere tidligere gaver' using errcode = '42501';
  end if;

  if v_desc is null then raise exception 'Skriv hva gaven var' using errcode = '22023'; end if;
  if char_length(v_desc) > 300 then raise exception 'Beskrivelsen er for lang' using errcode = '22023'; end if;
  if char_length(coalesce(v_note, '')) > 1000 then raise exception 'Merknaden er for lang' using errcode = '22023'; end if;
  if p_year is not null and (p_year < 1900 or p_year > extract(year from current_date)::int) then
    raise exception 'Året er ikke gyldig' using errcode = '22023';
  end if;
  if p_value is not null and (p_value <= 0 or p_value >= 1e12) then
    raise exception 'Verdien må være over 0 kr. La feltet stå tomt hvis den er ukjent.' using errcode = '22023';
  end if;
  if v_advance not in ('written', 'oral', 'no', 'unknown') then raise exception 'Ugyldig svar om fradrag' using errcode = '22023'; end if;
  select * into v_heir from heirs where id = p_heir and estate_id = v_estate;
  if not found then raise exception 'Personen står ikke på listen i boet' using errcode = '22023'; end if;

  v_new := jsonb_build_object('heir_id', p_heir, 'name', v_heir.name, 'description', v_desc, 'year', p_year,
    'value', round(p_value, 2), 'advance', v_advance, 'note', v_note);

  if p_gift is null then
    insert into prior_gifts (estate_id, heir_id, description, given_year, value_then, advance, note, created_by)
    values (v_estate, p_heir, v_desc, p_year, round(p_value, 2), v_advance, v_note, auth.uid())
    returning id into v_id;
    perform public.log_estate_event(v_estate, null, 'gift_added', v_new || jsonb_build_object('gift_id', v_id));
    return jsonb_build_object('changed', true, 'id', v_id);
  end if;

  if g.heir_id = p_heir and g.description = v_desc and g.given_year is not distinct from p_year
     and g.value_then is not distinct from round(p_value, 2) and g.advance = v_advance and g.note is not distinct from v_note then
    return jsonb_build_object('changed', false, 'id', g.id);
  end if;
  v_prev := jsonb_build_object('heir_id', g.heir_id, 'description', g.description, 'year', g.given_year,
    'value', g.value_then, 'advance', g.advance, 'note', g.note);
  update prior_gifts set heir_id = p_heir, description = v_desc, given_year = p_year, value_then = round(p_value, 2),
    advance = v_advance, note = v_note, updated_by = auth.uid(), updated_at = now()
  where id = g.id;
  perform public.log_estate_event(v_estate, null, 'gift_changed', v_new || jsonb_build_object('gift_id', g.id, 'previous', v_prev));
  return jsonb_build_object('changed', true, 'id', g.id);
end;
$$;

create or replace function public.delete_prior_gift(p_gift uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  g prior_gifts%rowtype;
begin
  select * into g from prior_gifts where id = p_gift for update;
  if not found or not public.is_estate_member(g.estate_id) then raise exception 'Fant ikke gaven' using errcode = '42501'; end if;
  if g.created_by is distinct from auth.uid() and not public.is_estate_admin(g.estate_id) then
    raise exception 'Bare den som registrerte gaven, eller administrator, kan fjerne den' using errcode = '42501';
  end if;
  if public.is_demo_user() then raise exception 'Demoen kan ikke endre tidligere gaver' using errcode = '42501'; end if;
  delete from prior_gifts where id = g.id;
  perform public.log_estate_event(g.estate_id, null, 'gift_removed', jsonb_build_object('gift_id', g.id,
    'previous', jsonb_build_object('heir_id', g.heir_id, 'name', (select name from heirs where id = g.heir_id),
      'description', g.description, 'year', g.given_year, 'value', g.value_then, 'advance', g.advance, 'note', g.note)));
  return jsonb_build_object('changed', true);
end;
$$;

-- ── 4. Innholdsavtrykket ────────────────────────────────────────────────────────

-- Som i 20261221120000, med de tidligere gavene bare i bo som har noen (avtrykket er uendret for alle andre)
create or replace function public.distribution_state(p_estate uuid)
returns jsonb language sql security definer stable set search_path = public as $$
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'title', i.title, 'status', coalesce(i.status, 'active'),
        'assigned_heir_id', i.assigned_heir_id, 'agreed_value', i.agreed_value, 'disposition', i.disposition)
        || case when i.bequest_heir_id is not null or i.bequest_name is not null
             then jsonb_build_object('bequest_heir_id', i.bequest_heir_id, 'bequest_name', i.bequest_name, 'bequest_note', i.bequest_note)
             else '{}'::jsonb end
        order by i.id)
      from items i where i.estate_id = p_estate), '[]'::jsonb),
    'heirs', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'name', h.name, 'percentage', h.percentage,
        'must_approve', h.must_approve, 'receives_items', h.receives_items) order by h.id) from heirs h where h.estate_id = p_estate), '[]'::jsonb),
    'shares_confirmed', (select shares_confirmed from estates where id = p_estate),
    'split_mode', (select split_mode from estates where id = p_estate)
  )
  || case when exists (select 1 from prior_gifts g where g.estate_id = p_estate)
       then jsonb_build_object('prior_gifts', (select jsonb_agg(jsonb_build_object('id', g.id, 'heir_id', g.heir_id,
              'description', g.description, 'given_year', g.given_year, 'value_then', g.value_then, 'advance', g.advance,
              'note', g.note) order by g.id) from prior_gifts g where g.estate_id = p_estate))
       else '{}'::jsonb end
$$;
revoke all on function public.distribution_state(uuid) from public, anon, authenticated;

-- ── Rettigheter ─────────────────────────────────────────────────────────────────

revoke all on function public.guard_heir_gifts() from public, anon, authenticated;

insert into public.client_functions (signature, reason) values
  ('public.save_prior_gift(uuid, uuid, uuid, text, integer, numeric, text, text)', 'rpc'),
  ('public.delete_prior_gift(uuid)', 'rpc')
on conflict do nothing;
do $$ begin
  if to_regprocedure('public.apply_function_grants()') is not null then perform public.apply_function_grants(); end if;
end $$;

notify pgrst, 'reload schema';
-- ── Slutt på migreringen ─────────────────────────────────────────────────────────

-- Kontroller (fra supabase/APPLIED.md)
do $kjoring$ begin
  if not (has_function_privilege('authenticated', 'public.save_prior_gift(uuid, uuid, uuid, text, integer, numeric, text, text)', 'EXECUTE')) then raise exception 'Kontroll feilet: %', 'save_prior_gift kan kalles av innloggede'; end if;
  if not (not has_table_privilege('authenticated', 'public.prior_gifts', 'INSERT')) then raise exception 'Kontroll feilet: %', 'prior_gifts kan ikke skrives direkte'; end if;
  if (select count(*) from public.distribution_versions v
      where v.approved_at is null and public.distribution_state_hash(v.estate_id) <> v.state_hash)
     <> (select utdatert from kjoring_for) then
    raise exception 'Kontroll feilet: %', 'et forslag som venter, ble utdatert av migreringen';
  end if;
end $kjoring$;

insert into supabase_migrations.schema_migrations (version, name) values ('20261222120000', 'tidligere_gaver');

commit;

select '20261222120000' as kjort, 'tidligere_gaver' as navn, 'OK' as status;
