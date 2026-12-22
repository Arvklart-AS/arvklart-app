-- Kjøreskript 3 av 8: 20261221120000_testamenterte_gjenstander
-- Laget av scripts/kjoreskript.mjs fra supabase/migrations/20261221120000_testamenterte_gjenstander.sql. Ikke rediger for hånd.
-- Lim inn HELE fila i SQL Editor og kjør. Alt skjer i én transaksjon: feiler noe, er ingenting endret.
-- Kjøres etter 20261220120000. Sier den «Kontroll feilet», stopp og si fra før dere går videre.

begin;
set local lock_timeout = '5s';

-- Rekkefølgen: forrige migrering må være registrert, og denne må ikke være det
do $kjoring$ begin
  if not exists (select 1 from supabase_migrations.schema_migrations where version = '20261220120000') then
    raise exception 'Feil rekkefølge: % er ikke registrert. Kjør forrige skript først.', '20261220120000';
  end if;
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261221120000') then
    raise exception 'Allerede kjørt: % er registrert. Ingenting er endret.', '20261221120000';
  end if;
end $kjoring$;

-- Forslag som venter og er utdatert, før migreringen (skal være det samme etterpå)
create temp table kjoring_for on commit drop as
  select count(*) as utdatert from public.distribution_versions v
  where v.approved_at is null and public.distribution_state_hash(v.estate_id) <> v.state_hash;

-- ── Migreringen, uendret ─────────────────────────────────────────────────────────
-- Testamenterte gjenstander (produktanalysen 18.12.2026, funn 3, første del; docs/produktanalyse-2026-12-18.md).
--
-- Et testament kan gi en bestemt gjenstand til en bestemt person. Før dette gikk alle gjenstander gjennom samme løp
-- (ønske → metode → tildeling), så en testamentert gjenstand kunne bli trukket ut ved loddtrekning.
--
-- 1. items.bequest_heir_id (en person på listen) eller items.bequest_name (en som ikke står på listen, f.eks. et
--    barnebarn, en venn eller en organisasjon), og items.bequest_note (f.eks. «Testament datert 3.4.2019, punkt 2»).
--    Høyst én av mottakerne; gjenstanden er testamentert når en av dem er satt. Kolonnene er beskyttet
--    (protected_columns) og settes bare av set_bequest(), som logger (bequest_set / bequest_cleared).
--    Hvem som registrerte og når, står i loggen (anonymiseres ved kontosletting), ikke på gjenstanden.
-- 2. En testamentert gjenstand står utenfor fordelingen: den kan ikke tildeles (uansett metode), ikke få et valg
--    under «Ingen vil ha», ikke trekkes lodd om, og ingen kan melde nye ønsker eller «nei takk» på den. Ønsker som
--    fantes, blir stående og gjelder igjen hvis merket fjernes. Sperrene er triggere på items og estate_events, så de
--    gjelder alle veier inn (assign_items, set_dispositions, draw_lot) uten at funksjonene må skrives om.
-- 3. Gjenstanden kan ikke merkes når den er tildelt eller har et valg under «Ingen vil ha» (fjern det først), og en
--    merket gjenstand kan ikke slettes fra appen, og personen den er testamentert til kan ikke fjernes fra listen.
-- 4. Fordelingens innholdsavtrykk (distribution_state) tar med mottakeren og merknaden – bare for gjenstander som er
--    testamentert, så avtrykket for alle andre bo og gjenstander er uendret og ingen forslag blir utdatert av
--    migreringen. Endres merket etterpå, blir forslaget utdatert som ved andre endringer.
--
-- Arvklart vurderer ikke testamentet. Merket er familiens registrering, og verdien regnes ikke med i summen per
-- arving (appen viser gjenstanden for seg).
--
-- Avhenger av 20261220120000_fordeling_sperrer.sql (kjøres etter den). Demokontoene kan ikke merke.
-- Rekkefølge: kan kjøres før eller etter frontenden; en eldre frontend viser bare ikke merket.
-- Kan kjøres flere ganger. Tilbakerulling: rollback/20261221120000_testamenterte_gjenstander.down.sql

-- ── 1. Kolonnene ────────────────────────────────────────────────────────────────

alter table public.items add column if not exists bequest_heir_id uuid references public.heirs(id);
alter table public.items add column if not exists bequest_name text;
alter table public.items add column if not exists bequest_note text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'items_bequest_chk' and conrelid = 'public.items'::regclass) then
    alter table public.items add constraint items_bequest_chk check (
      num_nonnulls(bequest_heir_id, bequest_name) <= 1
      and (bequest_name is null or char_length(bequest_name) between 1 and 200)
      and (bequest_note is null or char_length(bequest_note) <= 1000)
      and (bequest_note is null or bequest_heir_id is not null or bequest_name is not null));
  end if;
end $$;
create index if not exists items_bequest_heir_idx on public.items (bequest_heir_id) where bequest_heir_id is not null;

insert into public.protected_columns (table_name, column_name) values
  ('items', 'bequest_heir_id'), ('items', 'bequest_name'), ('items', 'bequest_note')
on conflict do nothing;
select public.apply_item_update_grants();

-- ── 2. Sperrene ─────────────────────────────────────────────────────────────────

create or replace function public.item_is_bequeathed(p_item uuid)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from items where id = p_item and (bequest_heir_id is not null or bequest_name is not null))
$$;

-- Ønsker og «nei takk» bare på gjenstander som ikke er tildelt og ikke testamentert (policyene fra 20261016 bruker denne)
create or replace function public.item_is_open(p_item uuid)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from items where id = p_item and coalesce(status, 'active') <> 'assigned'
    and bequest_heir_id is null and bequest_name is null)
$$;

create or replace function public.guard_item_bequest()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if coalesce(auth.role(), '') = 'authenticated' and (new.bequest_heir_id is not null or new.bequest_name is not null or new.bequest_note is not null) then
      raise exception 'Testamentet registreres av administrator etter at gjenstanden er lagt inn' using errcode = '42501';
    end if;
    return new;
  end if;
  if tg_op = 'DELETE' then
    if coalesce(auth.role(), '') = 'authenticated' and (old.bequest_heir_id is not null or old.bequest_name is not null) then
      raise exception 'Gjenstanden er registrert som testamentert. Fjern det først.' using errcode = '42501';
    end if;
    return old;
  end if;
  -- UPDATE: gjelder alle roller, så ingen funksjon kan tildele eller disponere en testamentert gjenstand
  if (new.bequest_heir_id is not null or new.bequest_name is not null)
     and (coalesce(new.status, 'active') = 'assigned' or new.assigned_heir_id is not null or new.assigned_to is not null or new.disposition is not null) then
    raise exception 'Gjenstanden er registrert som testamentert og fordeles ikke. Fjern merket først hvis det er feil.'
      using errcode = '22023', hint = 'bequeathed';
  end if;
  if new.bequest_heir_id is not null and not exists (select 1 from heirs where id = new.bequest_heir_id and estate_id = new.estate_id) then
    raise exception 'Personen står ikke på listen i boet' using errcode = '22023';
  end if;
  return new;
end;
$$;
drop trigger if exists guard_item_bequest on public.items;
create trigger guard_item_bequest before insert or update or delete on public.items
  for each row execute function public.guard_item_bequest();

-- Ingen loddtrekning om en testamentert gjenstand (draw_lot logger trekningen som «lottery_draw»)
create or replace function public.guard_event_bequest()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'lottery_draw' and new.item_id is not null and public.item_is_bequeathed(new.item_id) then
    raise exception 'Gjenstanden er registrert som testamentert, og det trekkes ikke lodd om den.'
      using errcode = '22023', hint = 'bequeathed';
  end if;
  return new;
end;
$$;
drop trigger if exists guard_event_bequest on public.estate_events;
create trigger guard_event_bequest before insert on public.estate_events
  for each row execute function public.guard_event_bequest();

-- Personen en gjenstand er testamentert til, kan ikke fjernes fra listen (gir en forståelig melding i stedet for en
-- feil på fremmednøkkelen)
create or replace function public.guard_heir_bequest()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Bare fra appen; sletting av et helt bo (service_role) tar gjenstandene med i samme operasjon
  if coalesce(auth.role(), '') <> 'authenticated' then return old; end if;
  if exists (select 1 from items where bequest_heir_id = old.id) then
    raise exception '% står som mottaker av en testamentert gjenstand og kan ikke fjernes. Fjern merket først.', old.name
      using errcode = '42501';
  end if;
  return old;
end;
$$;
drop trigger if exists guard_heir_bequest on public.heirs;
create trigger guard_heir_bequest before delete on public.heirs
  for each row execute function public.guard_heir_bequest();

-- ── 3. set_bequest ──────────────────────────────────────────────────────────────

-- Merk gjenstanden som testamentert til en person på listen (p_heir) eller en som ikke står der (p_name), med en
-- valgfri merknad. Begge tomme = fjern merket. Bare administrator, ikke demo. Logges.
create or replace function public.set_bequest(p_item uuid, p_heir uuid default null, p_name text default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_item items%rowtype;
  v_heir heirs%rowtype;
  v_name text := nullif(btrim(coalesce(p_name, ''), E' \t\n\r'), '');
  v_note text := nullif(btrim(coalesce(p_note, ''), E' \t\n\r'), '');
  v_prev jsonb;
begin
  select * into v_item from items where id = p_item for update;
  if not found or not public.is_estate_member(v_item.estate_id) then raise exception 'Fant ikke gjenstanden' using errcode = '42501'; end if;
  perform public.require_estate_admin(v_item.estate_id);
  if public.is_demo_user() then raise exception 'Demokontoen kan ikke registrere testament' using errcode = '42501'; end if;
  if p_heir is not null and v_name is not null then
    raise exception 'Velg en person på listen eller skriv et navn, ikke begge' using errcode = '22023';
  end if;
  if char_length(coalesce(v_name, '')) > 200 then raise exception 'Navnet er for langt' using errcode = '22023'; end if;
  if char_length(coalesce(v_note, '')) > 1000 then raise exception 'Merknaden er for lang' using errcode = '22023'; end if;
  v_prev := jsonb_build_object('heir_id', v_item.bequest_heir_id, 'name', v_item.bequest_name, 'note', v_item.bequest_note);

  -- Fjern merket
  if p_heir is null and v_name is null then
    if v_note is not null then raise exception 'Velg hvem gjenstanden er testamentert til' using errcode = '22023'; end if;
    if v_item.bequest_heir_id is null and v_item.bequest_name is null then return jsonb_build_object('changed', false); end if;
    update items set bequest_heir_id = null, bequest_name = null, bequest_note = null where id = v_item.id;
    perform public.log_estate_event(v_item.estate_id, v_item.id, 'bequest_cleared', jsonb_build_object('previous', v_prev));
    return jsonb_build_object('changed', true);
  end if;

  if coalesce(v_item.status, 'active') = 'assigned' then
    raise exception 'Gjenstanden er tildelt. Angre tildelingen først.' using errcode = '22023';
  end if;
  if v_item.disposition is not null then
    raise exception 'Gjenstanden har et valg under «Ingen vil ha». Fjern valget først.' using errcode = '22023';
  end if;
  if p_heir is not null then
    select * into v_heir from heirs where id = p_heir and estate_id = v_item.estate_id;
    if not found then raise exception 'Personen står ikke på listen i boet' using errcode = '22023'; end if;
  end if;
  if v_item.bequest_heir_id is not distinct from p_heir and v_item.bequest_name is not distinct from v_name
     and v_item.bequest_note is not distinct from v_note then
    return jsonb_build_object('changed', false);
  end if;
  update items set bequest_heir_id = p_heir, bequest_name = v_name, bequest_note = v_note where id = v_item.id;
  perform public.log_estate_event(v_item.estate_id, v_item.id, 'bequest_set', jsonb_build_object(
    'heir_id', p_heir, 'name', coalesce(v_heir.name, v_name), 'outside', p_heir is null, 'note', v_note,
    'previous', case when v_item.bequest_heir_id is null and v_item.bequest_name is null then null else v_prev end));
  return jsonb_build_object('changed', true);
end;
$$;

-- ── 4. Innholdsavtrykket ────────────────────────────────────────────────────────

-- Som i 20261021, med testamentet bare for gjenstander som er testamentert (avtrykket er uendret for alle andre)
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
$$;
revoke all on function public.distribution_state(uuid) from public, anon, authenticated;

-- ── Rettigheter ─────────────────────────────────────────────────────────────────

revoke all on function public.item_is_bequeathed(uuid), public.guard_item_bequest(), public.guard_event_bequest(),
  public.guard_heir_bequest() from public, anon, authenticated;
grant execute on function public.item_is_bequeathed(uuid) to service_role;

insert into public.client_functions (signature, reason) values
  ('public.set_bequest(uuid, uuid, text, text)', 'rpc')
on conflict do nothing;
do $$ begin
  if to_regprocedure('public.apply_function_grants()') is not null then perform public.apply_function_grants(); end if;
end $$;

notify pgrst, 'reload schema';
-- ── Slutt på migreringen ─────────────────────────────────────────────────────────

-- Kontroller (fra supabase/APPLIED.md)
do $kjoring$ begin
  if not (has_function_privilege('authenticated', 'public.set_bequest(uuid, uuid, text, text)', 'EXECUTE')) then raise exception 'Kontroll feilet: %', 'set_bequest kan kalles av innloggede'; end if;
  if not (not has_column_privilege('authenticated', 'public.items', 'bequest_name', 'UPDATE')) then raise exception 'Kontroll feilet: %', 'bequest_name er beskyttet'; end if;
  if (select count(*) from public.distribution_versions v
      where v.approved_at is null and public.distribution_state_hash(v.estate_id) <> v.state_hash)
     <> (select utdatert from kjoring_for) then
    raise exception 'Kontroll feilet: %', 'et forslag som venter, ble utdatert av migreringen';
  end if;
end $kjoring$;

insert into supabase_migrations.schema_migrations (version, name) values ('20261221120000', 'testamenterte_gjenstander');

commit;

select '20261221120000' as kjort, 'testamenterte_gjenstander' as navn, 'OK' as status;
