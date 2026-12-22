-- Kjøreskript 7 av 8: 20261225120000_svar_for_andre
-- Laget av scripts/kjoreskript.mjs fra supabase/migrations/20261225120000_svar_for_andre.sql. Ikke rediger for hånd.
-- Lim inn HELE fila i SQL Editor og kjør. Alt skjer i én transaksjon: feiler noe, er ingenting endret.
-- Kjøres etter 20261224120000. Sier den «Kontroll feilet», stopp og si fra før dere går videre.

begin;
set local lock_timeout = '5s';

-- Rekkefølgen: forrige migrering må være registrert, og denne må ikke være det
do $kjoring$ begin
  if not exists (select 1 from supabase_migrations.schema_migrations where version = '20261224120000') then
    raise exception 'Feil rekkefølge: % er ikke registrert. Kjør forrige skript først.', '20261224120000';
  end if;
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261225120000') then
    raise exception 'Allerede kjørt: % er registrert. Ingenting er endret.', '20261225120000';
  end if;
end $kjoring$;

-- Forslag som venter og er utdatert, før migreringen (skal være det samme etterpå)
create temp table kjoring_for on commit drop as
  select count(*) as utdatert from public.distribution_versions v
  where v.approved_at is null and public.distribution_state_hash(v.estate_id) <> v.state_hash;

-- ── Migreringen, uendret ─────────────────────────────────────────────────────────
-- Svar for arvinger uten konto (produktanalysen 18.12.2026, funn 2; docs/produktanalyse-2026-12-18.md).
--
-- Til nå har en person på listen som ikke er med i boet, ikke kunnet si «vil ha» eller «nei takk». Hen var ikke med i
-- loddtrekningen, og administrator måtte bekrefte «Vi har snakket med …» for hver tildeling (20261220120000).
-- Her kan administrator, eller en bekreftet representant for personen (fullmakt/verge, heir_representatives),
-- registrere svaret for hen. Svaret gjelder som personens eget i alle metodene, og det står hvem som registrerte det.
--
-- 1. heir_responses: ett svar ('want' | 'pass') per person og gjenstand, med begrunnelse (bare for 'want') og hvem
--    som registrerte det. Medlemmene leser; ingen kan skrive direkte – alt går gjennom set_heir_response(), som logger.
-- 2. set_heir_response(gjenstand, person, svar, begrunnelse): svar = null fjerner det.
--      • Registrere eller endre: administrator eller en bekreftet representant for personen, bare for personer som
--        kan få gjenstander og ikke er med i boet (estate_heirs_without_account), og bare på åpne gjenstander
--        (item_is_open: ikke tildelt, testamentert eller med krav). Ikke demo.
--      • Fjerne: de samme, og personen selv når hen har blitt med i boet (heirs.user_id).
--    Logges som 'proxy_response' (personen, svaret, forrige svar). Begrunnelsen logges ikke, som for vanlige ønsker.
-- 3. Når personen blir med i boet, blir svarene stående og gjelder fortsatt (item_pending_members regner dem med).
--    Svarer hen selv på en gjenstand (interests eller item_passes), fjernes svaret som var registrert for hen der.
-- 4. Metodene regner med svarene:
--      • item_pending_members: et medlem som har et registrert svar (koblet via heirs.user_id), har svart.
--      • item_wanting_heirs (ny): personene (med «Kan få gjenstander») som ønsker gjenstanden, med eget ønske eller
--        registrert for dem. draw_lot trekker blant dem, og loddtrekningen sjekkes mot den samme listen.
--      • item_proxy_wanters (ny): personene som har et registrert «vil ha».
--      • item_heirs_without_response (ny): personene utenfor boet som ikke har et registrert svar på gjenstanden.
--        Bare de gir varselet 'outside' (som krever «Vi har snakket med …»).
--      • assign_items: 'single' teller registrerte ønsker med; 'snake'/'equal' krever at mottakeren ønsker gjenstanden
--        (eget eller registrert); 'others_want' gjelder også registrerte ønsker.
--      • set_dispositions: avviser når noen har et registrert «vil ha».
--
-- Ingen eksisterende ønske, tildeling, logg, trekning, forslag eller avtrykk endres. distribution_state endres ikke
-- (ønskene er ikke med i avtrykket). Frontenden tåler at migreringen ikke er kjørt (tabellen mangler: ingen svar).
-- Kjøres etter 20261220120000_fordeling_sperrer.sql. Kan kjøres flere ganger.
-- Tilbakerulling: rollback/20261225120000_svar_for_andre.down.sql

-- ── 1. Tabellen ─────────────────────────────────────────────────────────────────

create table if not exists public.heir_responses (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id) on delete cascade,
  item_id uuid not null references public.items(id) on delete cascade,
  heir_id uuid not null references public.heirs(id) on delete cascade,
  response text not null,
  reason text,
  registered_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (item_id, heir_id)
);
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'heir_responses_chk') then
    alter table public.heir_responses add constraint heir_responses_chk
      check (response in ('want', 'pass') and (response = 'want' or reason is null)
        and (reason is null or char_length(reason) between 1 and 1000));
  end if;
end $$;
create index if not exists heir_responses_estate_idx on public.heir_responses (estate_id);
create index if not exists heir_responses_heir_idx on public.heir_responses (heir_id);

alter table public.heir_responses enable row level security;
drop policy if exists "heir_responses_select" on public.heir_responses;
create policy "heir_responses_select" on public.heir_responses for select using (public.is_estate_member(estate_id));
revoke insert, update, delete on public.heir_responses from anon, authenticated;
grant select on public.heir_responses to authenticated;

-- ── 2. Hjelpefunksjoner (interne) ───────────────────────────────────────────────

-- Personene (med «Kan få gjenstander») som ønsker gjenstanden: eget ønske fra kontoen som er koblet til personen
-- (og er medlem), eller et registrert «vil ha». Samme rekkefølge (id) som draw_lot alltid har brukt.
create or replace function public.item_wanting_heirs(p_item uuid)
returns uuid[] language sql security definer stable set search_path = public as $$
  select coalesce(array_agg(w.id order by w.id), '{}'::uuid[])
  from (
    select h.id
    from items i
    join interests x on x.item_id = i.id
    join estate_members m on m.estate_id = i.estate_id and m.user_id = x.user_id
    join heirs h on h.estate_id = i.estate_id and h.user_id = x.user_id and h.receives_items
    where i.id = p_item
    union
    select h.id
    from heir_responses r
    join heirs h on h.id = r.heir_id and h.receives_items
    where r.item_id = p_item and r.response = 'want'
  ) w
$$;

-- Personene som har et registrert «vil ha» på gjenstanden
create or replace function public.item_proxy_wanters(p_item uuid)
returns uuid[] language sql security definer stable set search_path = public as $$
  select coalesce(array_agg(r.heir_id order by r.heir_id), '{}'::uuid[])
  from heir_responses r where r.item_id = p_item and r.response = 'want'
$$;

-- Personene utenfor boet (estate_heirs_without_account) som ikke har et registrert svar på gjenstanden
create or replace function public.item_heirs_without_response(p_item uuid)
returns uuid[] language sql security definer stable set search_path = public as $$
  select coalesce(array_agg(e order by e), '{}'::uuid[])
  from unnest(public.estate_heirs_without_account((select estate_id from items where id = p_item))) e
  where not exists (select 1 from heir_responses r where r.item_id = p_item and r.heir_id = e)
$$;

-- Som i 20261023_settled_assignment_checks.sql, og et registrert svar for personen kontoen er koblet til, teller
create or replace function public.item_pending_members(p_item uuid)
returns uuid[] language sql security definer stable set search_path = public as $$
  select coalesce(array_agg(m.user_id order by m.user_id), '{}'::uuid[])
  from items i
  join estate_members m on m.estate_id = i.estate_id
  left join profiles p on p.user_id = m.user_id
  where i.id = p_item
    and not exists (
      select 1 from heirs h
      where h.estate_id = i.estate_id and h.email is not null
        and h.relationship in ('Bobestyrer', 'Advokat', 'Rådgiver')
        and lower(btrim(h.email, E' \t\n\r')) = lower(btrim(coalesce(p.email, ''), E' \t\n\r')))
    and not exists (select 1 from interests x where x.item_id = i.id and x.user_id = m.user_id)
    and not exists (select 1 from item_passes s where s.item_id = i.id and s.user_id = m.user_id)
    and not exists (
      select 1 from heir_responses r join heirs h on h.id = r.heir_id
      where r.item_id = i.id and h.estate_id = i.estate_id and h.user_id = m.user_id)
$$;

-- ── 3. set_heir_response ────────────────────────────────────────────────────────

create or replace function public.set_heir_response(p_item uuid, p_heir uuid, p_response text, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_item items%rowtype;
  v_heir heirs%rowtype;
  v_prev heir_responses%rowtype;
  v_reason text := nullif(btrim(coalesce(p_reason, ''), E' \t\n\r'), '');
  v_admin boolean;
  v_rep boolean;
begin
  if p_response is not null and p_response not in ('want', 'pass') then raise exception 'Ukjent svar' using errcode = '22023'; end if;
  select * into v_item from items where id = p_item for update;
  if not found or not public.is_estate_member(v_item.estate_id) then raise exception 'Fant ikke gjenstanden' using errcode = '42501'; end if;
  if public.is_demo_user() or v_item.estate_id = 'deed0001-0000-0000-0000-000000000001'::uuid then
    raise exception 'Demoen kan ikke registrere svar for andre' using errcode = '42501';
  end if;
  select * into v_heir from heirs where id = p_heir and estate_id = v_item.estate_id;
  if not found then raise exception 'Personen står ikke på listen i boet' using errcode = '22023'; end if;
  v_admin := public.is_estate_admin(v_item.estate_id);
  v_rep := exists (select 1 from heir_representatives r where r.heir_id = v_heir.id and r.user_id = auth.uid()
    and r.verified_at is not null and r.revoked_at is null);
  select * into v_prev from heir_responses where item_id = p_item and heir_id = p_heir;

  if p_response is null then
    if not (v_admin or v_rep or v_heir.user_id is not distinct from auth.uid() and v_heir.user_id is not null) then
      raise exception 'Bare administrator, en bekreftet representant eller personen selv kan fjerne svaret' using errcode = '42501';
    end if;
    if v_prev.id is null then return jsonb_build_object('changed', false); end if;
    delete from heir_responses where id = v_prev.id;
    perform public.log_estate_event(v_item.estate_id, v_item.id, 'proxy_response',
      jsonb_build_object('heir_id', v_heir.id, 'name', v_heir.name, 'response', null, 'previous', v_prev.response));
    return jsonb_build_object('changed', true);
  end if;

  if not (v_admin or v_rep) then
    raise exception 'Bare administrator eller en bekreftet representant kan svare for en annen' using errcode = '42501';
  end if;
  if not v_heir.receives_items then
    raise exception '% er ikke registrert som mottaker av gjenstander', v_heir.name using errcode = '22023';
  end if;
  if not (v_heir.id = any(public.estate_heirs_without_account(v_item.estate_id))) then
    raise exception '% er med i boet og svarer selv', v_heir.name using errcode = '22023';
  end if;
  if not public.item_is_open(p_item) then
    raise exception 'Gjenstanden er tildelt, testamentert eller på vent' using errcode = '22023';
  end if;
  if p_response = 'pass' then v_reason := null; end if;
  if char_length(v_reason) > 1000 then raise exception 'Begrunnelsen er for lang' using errcode = '22023'; end if;
  if v_prev.id is not null and v_prev.response = p_response and v_prev.reason is not distinct from v_reason then
    return jsonb_build_object('changed', false);
  end if;
  insert into heir_responses (estate_id, item_id, heir_id, response, reason, registered_by)
  values (v_item.estate_id, v_item.id, v_heir.id, p_response, v_reason, auth.uid())
  on conflict (item_id, heir_id) do update
    set response = excluded.response, reason = excluded.reason, registered_by = excluded.registered_by, updated_at = now();
  perform public.log_estate_event(v_item.estate_id, v_item.id, 'proxy_response',
    jsonb_build_object('heir_id', v_heir.id, 'name', v_heir.name, 'response', p_response, 'previous', v_prev.response));
  return jsonb_build_object('changed', true);
end;
$$;

-- ── 4. Eget svar erstatter det som var registrert ───────────────────────────────

create or replace function public.clear_proxy_on_own_response()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_estate uuid;
  r record;
begin
  select estate_id into v_estate from items where id = new.item_id;
  for r in
    delete from heir_responses hr using heirs h
    where hr.item_id = new.item_id and h.id = hr.heir_id and h.estate_id = v_estate and h.user_id = new.user_id
    returning hr.heir_id, hr.response, h.name
  loop
    if coalesce(auth.role(), '') = 'authenticated' then
      perform public.log_estate_event(v_estate, new.item_id, 'proxy_response',
        jsonb_build_object('heir_id', r.heir_id, 'name', r.name, 'response', null, 'previous', r.response, 'replaced_by_own', true));
    end if;
  end loop;
  return null;
end;
$$;
drop trigger if exists clear_proxy_on_interest on public.interests;
create trigger clear_proxy_on_interest after insert on public.interests for each row execute function public.clear_proxy_on_own_response();
drop trigger if exists clear_proxy_on_pass on public.item_passes;
create trigger clear_proxy_on_pass after insert on public.item_passes for each row execute function public.clear_proxy_on_own_response();

-- ── 5. assign_items (som i 20261220120000, med registrerte svar) ────────────────

create or replace function public.assign_items(p_estate uuid, p_assignments jsonb, p_method text default 'manual')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  a jsonb;
  v_item items%rowtype;
  v_heir heirs%rowtype;
  v_draw jsonb;
  v_draw_heir uuid;
  v_pending uuid[];
  v_interested uuid[];
  v_proxy uuid[];
  v_wanting uuid[];
  v_now_users uuid[];
  v_outside uuid[];
  v_warn text[];
  v_confirmed boolean;
  n_ok int := 0;
  skipped jsonb := '[]'::jsonb;
begin
  perform public.require_estate_admin(p_estate);
  if p_method not in ('manual', 'single', 'lottery', 'snake', 'equal') then raise exception 'Ukjent metode' using errcode = '22023'; end if;
  if jsonb_typeof(p_assignments) <> 'array' or jsonb_array_length(p_assignments) > 500 then raise exception 'Ugyldig liste' using errcode = '22023'; end if;
  for a in select * from jsonb_array_elements(p_assignments) loop
    v_heir := null;
    select * into v_item from items where id = (a->>'item_id')::uuid and estate_id = p_estate for update;
    if not found or coalesce(v_item.status, 'active') = 'assigned' then
      skipped := skipped || jsonb_build_array(a->>'item_id'); continue;
    end if;
    if nullif(a->>'heir_id', '') is not null then
      select * into v_heir from heirs where id = (a->>'heir_id')::uuid and estate_id = p_estate;
    elsif nullif(a->>'user_id', '') is not null then
      select * into v_heir from heirs where estate_id = p_estate and user_id = (a->>'user_id')::uuid;
    end if;
    if v_heir.id is null then
      raise exception 'Mottakeren står ikke på listen over personer i boet' using errcode = '22023';
    end if;
    if not v_heir.receives_items then
      raise exception '% er ikke registrert som mottaker av gjenstander', v_heir.name using errcode = '22023';
    end if;

    v_pending := public.item_pending_members(v_item.id);
    v_interested := public.item_interested_members(v_item.id);
    v_proxy := public.item_proxy_wanters(v_item.id);
    v_wanting := public.item_wanting_heirs(v_item.id);

    if p_method = 'single' then
      -- Bare avklarte gjenstander som nøyaktig én ønsker (eget eller registrert ønske), og bare til den personen
      if cardinality(v_pending) > 0 or cardinality(v_interested) + cardinality(v_proxy) <> 1
         or not (v_heir.user_id is not distinct from v_interested[1] and cardinality(v_interested) = 1
                 or v_heir.id = v_proxy[1] and cardinality(v_proxy) = 1) then
        skipped := skipped || jsonb_build_array(a->>'item_id'); continue;
      end if;
    elsif p_method in ('snake', 'equal') then
      if cardinality(v_pending) > 0 then
        raise exception 'Ikke alle har tatt stilling til gjenstanden. Last siden på nytt.' using errcode = '22023';
      end if;
      if (p_method = 'snake' or cardinality(v_interested) + cardinality(v_proxy) > 0) and not (v_heir.id = any(v_wanting)) then
        raise exception 'Ønskene er endret. Last siden på nytt.' using errcode = '22023';
      end if;
    elsif p_method = 'lottery' then
      select data into v_draw from estate_events where item_id = v_item.id and kind = 'lottery_draw' order by id desc limit 1;
      v_draw_heir := coalesce((v_draw->>'winner_heir')::uuid,
        (select h.id from heirs h where h.estate_id = p_estate and h.user_id = (v_draw->>'winner')::uuid));
      if v_draw is null or v_draw_heir is distinct from v_heir.id then
        raise exception 'Tildelingen må være lik siste loddtrekning' using errcode = '22023';
      end if;
      -- Kontoene som ønsker gjenstanden nå (bare for eldre trekninger uten kandidatliste per person)
      select coalesce(array_agg(h.user_id order by h.id), '{}'::uuid[]) into v_now_users
      from interests x
      join estate_members m on m.user_id = x.user_id and m.estate_id = p_estate
      join heirs h on h.user_id = x.user_id and h.estate_id = p_estate and h.receives_items
      where x.item_id = v_item.id;
      if (v_draw ? 'candidate_heirs' and
            (select coalesce(array_agg(e::uuid order by e::uuid), '{}'::uuid[]) from jsonb_array_elements_text(v_draw->'candidate_heirs') e)
            is distinct from v_wanting)
         or (not v_draw ? 'candidate_heirs' and v_draw ? 'candidates' and
            (select coalesce(array_agg(e::uuid order by e::uuid), '{}'::uuid[]) from jsonb_array_elements_text(v_draw->'candidates') e)
            is distinct from (select coalesce(array_agg(e order by e), '{}'::uuid[]) from unnest(v_now_users) e)) then
        raise exception 'Ønskene er endret etter trekningen. Trekk på nytt.' using errcode = '22023';
      end if;
    end if;

    -- Varslene administrator må ha bekreftet (appen viser dem før tildelingen)
    v_outside := array_remove(public.item_heirs_without_response(v_item.id), v_heir.id);
    v_warn := '{}'::text[];
    if cardinality(v_outside) > 0 then v_warn := v_warn || 'outside'::text; end if;
    if p_method = 'manual' then
      if cardinality(v_pending) > 0 then v_warn := v_warn || 'pending'::text; end if;
      if exists (select 1 from unnest(v_interested) u where u is distinct from v_heir.user_id)
         or exists (select 1 from unnest(v_proxy) u where u <> v_heir.id) then
        v_warn := v_warn || 'others_want'::text;
      end if;
      if v_heir.user_id is not null and v_heir.user_id = auth.uid() then v_warn := v_warn || 'self'::text; end if;
    end if;
    v_confirmed := coalesce(a->'confirmed' = 'true'::jsonb, false);
    if cardinality(v_warn) > 0 and not v_confirmed then
      raise exception 'Bekreftelse mangler (%). Last siden på nytt.', array_to_string(v_warn, ', ')
        using errcode = '22023', hint = 'confirm_required';
    end if;

    update items set assigned_heir_id = v_heir.id, assigned_to = v_heir.user_id, status = 'assigned', disposition = null where id = v_item.id;
    if v_item.disposition is not null then
      perform public.log_estate_event(p_estate, v_item.id, 'disposition_set', jsonb_build_object('disposition', null, 'previous', v_item.disposition, 'reason', 'assigned'));
    end if;
    perform public.log_estate_event(p_estate, v_item.id, 'assigned',
      jsonb_build_object('to', v_heir.user_id, 'heir_id', v_heir.id, 'name', v_heir.name, 'method', p_method,
        'pending_responses', to_jsonb(v_pending), 'warnings', to_jsonb(v_warn), 'outside_heirs', to_jsonb(v_outside),
        'confirmed', cardinality(v_warn) > 0));
    n_ok := n_ok + 1;
  end loop;
  return jsonb_build_object('assigned', n_ok, 'skipped', skipped);
end;
$$;

-- ── 6. draw_lot (som i 20261220120000, blant item_wanting_heirs) ────────────────

create or replace function public.draw_lot(p_item uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_item items%rowtype;
  v_heirs uuid[];
  v_users uuid[];
  v_idx int;
  v_n int;
  v_prev int;
  v_last jsonb;
begin
  select * into v_item from items where id = p_item for update;
  if not found then raise exception 'Fant ikke gjenstanden' using errcode = '42501'; end if;
  perform public.require_estate_admin(v_item.estate_id);
  if coalesce(v_item.status, 'active') = 'assigned' then raise exception 'Gjenstanden er allerede tildelt' using errcode = '22023'; end if;
  if not public.item_is_settled(p_item) then
    raise exception 'Ikke alle har tatt stilling til gjenstanden ennå' using errcode = '22023';
  end if;
  v_heirs := public.item_wanting_heirs(p_item);
  select coalesce(array_agg(h.user_id order by h.id), '{}'::uuid[]) into v_users from heirs h where h.id = any(v_heirs);
  v_n := cardinality(v_heirs);
  if v_n = 0 then raise exception 'Ingen av dem som ønsker gjenstanden, står på listen over mottakere' using errcode = '22023'; end if;

  -- Samme ønskeliste som ved siste trekning: gi den samme trekningen tilbake (ingen ny trekning, ingenting logges)
  select data into v_last from estate_events where item_id = p_item and kind = 'lottery_draw' order by id desc limit 1;
  if v_last is not null and (
       (v_last ? 'candidate_heirs' and
         (select coalesce(array_agg(e::uuid order by e::uuid), '{}'::uuid[]) from jsonb_array_elements_text(v_last->'candidate_heirs') e)
         = v_heirs)
    or (not v_last ? 'candidate_heirs' and v_last ? 'candidates' and
         (select coalesce(array_agg(e::uuid order by e::uuid), '{}'::uuid[]) from jsonb_array_elements_text(v_last->'candidates') e)
         = (select coalesce(array_agg(e order by e), '{}'::uuid[]) from unnest(v_users) e where e is not null))) then
    return jsonb_build_object(
      'winner', v_last->'winner',
      'winner_heir', coalesce(v_last->'winner_heir',
        to_jsonb((select h.id from heirs h where h.estate_id = v_item.estate_id and h.user_id = (v_last->>'winner')::uuid))),
      'candidates', coalesce(v_last->'candidates', to_jsonb(v_users)),
      'candidate_heirs', coalesce(v_last->'candidate_heirs', to_jsonb(v_heirs)),
      'draw_no', v_last->'draw_no', 'repeated', true);
  end if;

  -- Sterk tilfeldighet fra gen_random_uuid (pg_strong_random), uten skjevhet av betydning for små tall
  v_idx := 1 + (('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))::bit(48)::bigint % v_n)::int;
  select count(*) into v_prev from estate_events where item_id = p_item and kind = 'lottery_draw';
  perform public.log_estate_event(v_item.estate_id, p_item, 'lottery_draw',
    jsonb_build_object('candidates', to_jsonb(v_users), 'candidate_heirs', to_jsonb(v_heirs), 'winner', v_users[v_idx],
      'winner_heir', v_heirs[v_idx], 'winner_name', (select name from heirs where id = v_heirs[v_idx]), 'draw_no', v_prev + 1));
  return jsonb_build_object('winner', v_users[v_idx], 'winner_heir', v_heirs[v_idx], 'candidates', to_jsonb(v_users),
    'candidate_heirs', to_jsonb(v_heirs), 'draw_no', v_prev + 1, 'repeated', false);
end;
$$;

-- ── 7. set_dispositions (som i 20261220120000, med registrerte svar) ────────────

create or replace function public.set_dispositions(p_estate uuid, p_values jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v jsonb;
  v_item items%rowtype;
  v_disp text;
  v_outside uuid[];
  v_confirmed boolean;
  n int := 0;
begin
  perform public.require_estate_admin(p_estate);
  if jsonb_typeof(p_values) <> 'array' or jsonb_array_length(p_values) > 1000 then raise exception 'Ugyldig liste' using errcode = '22023'; end if;
  for v in select * from jsonb_array_elements(p_values) loop
    v_disp := nullif(v->>'disposition', '');
    if v_disp is not null and v_disp not in ('sell', 'donate', 'discard') then raise exception 'Ukjent valg' using errcode = '22023'; end if;
    select * into v_item from items where id = (v->>'item_id')::uuid and estate_id = p_estate for update;
    if not found then raise exception 'Fant ikke gjenstanden i boet' using errcode = '22023'; end if;
    if coalesce(v_item.status, 'active') = 'assigned' then raise exception 'Gjenstanden er tildelt en arving' using errcode = '22023'; end if;
    if v_item.disposition is not distinct from v_disp then continue; end if;
    v_confirmed := coalesce(v->'confirmed' = 'true'::jsonb, false);
    v_outside := public.item_heirs_without_response(v_item.id);
    if v_disp is not null then
      if cardinality(public.item_pending_members(v_item.id)) > 0 then
        raise exception 'Ikke alle har tatt stilling til «%» ennå. Last siden på nytt.', v_item.title using errcode = '22023';
      end if;
      if cardinality(public.item_interested_members(v_item.id)) > 0 or cardinality(public.item_proxy_wanters(v_item.id)) > 0 then
        raise exception 'Noen ønsker «%». Last siden på nytt.', v_item.title using errcode = '22023';
      end if;
      if cardinality(v_outside) > 0 and not v_confirmed then
        raise exception 'Bekreftelse mangler (outside). Last siden på nytt.' using errcode = '22023', hint = 'confirm_required';
      end if;
    end if;
    update items set disposition = v_disp where id = v_item.id;
    perform public.log_estate_event(p_estate, v_item.id, 'disposition_set', jsonb_build_object('disposition', v_disp, 'previous', v_item.disposition,
      'outside_heirs', case when v_disp is not null then to_jsonb(v_outside) else '[]'::jsonb end,
      'confirmed', v_disp is not null and cardinality(v_outside) > 0));
    n := n + 1;
  end loop;
  return jsonb_build_object('updated', n);
end;
$$;

-- ── 8. Rettigheter ──────────────────────────────────────────────────────────────

-- Hjelpefunksjonene gir personer for vilkårlige gjenstander og skal aldri kunne kalles av klientene
revoke all on function public.item_wanting_heirs(uuid), public.item_proxy_wanters(uuid), public.item_heirs_without_response(uuid),
  public.clear_proxy_on_own_response() from public, anon, authenticated;
grant execute on function public.item_wanting_heirs(uuid), public.item_proxy_wanters(uuid), public.item_heirs_without_response(uuid)
  to service_role;

insert into public.client_functions (signature, reason) values
  ('public.set_heir_response(uuid, uuid, text, text)', 'rpc')
on conflict do nothing;

do $$ begin
  if to_regprocedure('public.apply_function_grants()') is not null then perform public.apply_function_grants(); end if;
end $$;

-- Gjenstandssiden oppdateres når et svar registreres (som for item_passes); kan kjøres flere ganger
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'heir_responses') then
    alter publication supabase_realtime add table public.heir_responses;
  end if;
end $$;

notify pgrst, 'reload schema';
-- ── Slutt på migreringen ─────────────────────────────────────────────────────────

-- Kontroller (fra supabase/APPLIED.md)
do $kjoring$ begin
  if not (has_function_privilege('authenticated', 'public.set_heir_response(uuid, uuid, text, text)', 'EXECUTE')) then raise exception 'Kontroll feilet: %', 'set_heir_response kan kalles av innloggede'; end if;
  if not (not has_table_privilege('authenticated', 'public.heir_responses', 'INSERT')) then raise exception 'Kontroll feilet: %', 'heir_responses kan ikke skrives direkte'; end if;
  if not (not has_function_privilege('authenticated', 'public.item_wanting_heirs(uuid)', 'EXECUTE')) then raise exception 'Kontroll feilet: %', 'item_wanting_heirs er intern'; end if;
  if (select count(*) from public.distribution_versions v
      where v.approved_at is null and public.distribution_state_hash(v.estate_id) <> v.state_hash)
     <> (select utdatert from kjoring_for) then
    raise exception 'Kontroll feilet: %', 'et forslag som venter, ble utdatert av migreringen';
  end if;
end $kjoring$;

insert into supabase_migrations.schema_migrations (version, name) values ('20261225120000', 'svar_for_andre');

commit;

select '20261225120000' as kjort, 'svar_for_andre' as navn, 'OK' as status;
