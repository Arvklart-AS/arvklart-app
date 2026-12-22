-- Kjøreskript 2 av 8: 20261220120000_fordeling_sperrer
-- Laget av scripts/kjoreskript.mjs fra supabase/migrations/20261220120000_fordeling_sperrer.sql. Ikke rediger for hånd.
-- Lim inn HELE fila i SQL Editor og kjør. Alt skjer i én transaksjon: feiler noe, er ingenting endret.
-- Kjøres etter 20261202120000. Sier den «Kontroll feilet», stopp og si fra før dere går videre.

begin;
set local lock_timeout = '5s';

-- Rekkefølgen: forrige migrering må være registrert, og denne må ikke være det
do $kjoring$ begin
  if not exists (select 1 from supabase_migrations.schema_migrations where version = '20261202120000') then
    raise exception 'Feil rekkefølge: % er ikke registrert. Kjør forrige skript først.', '20261202120000';
  end if;
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261220120000') then
    raise exception 'Allerede kjørt: % er registrert. Ingenting er endret.', '20261220120000';
  end if;
end $kjoring$;

-- Forslag som venter og er utdatert, før migreringen (skal være det samme etterpå)
create temp table kjoring_for on commit drop as
  select count(*) as utdatert from public.distribution_versions v
  where v.approved_at is null and public.distribution_state_hash(v.estate_id) <> v.state_hash;

-- ── Migreringen, uendret ─────────────────────────────────────────────────────────
-- Sperrer i fordelingen (produktanalysen 18.12.2026, funn 2 og 6; docs/produktanalyse-2026-12-18.md).
--
-- Appen varslet allerede (PR 123); her håndhever databasen det samme, så en annen klient eller et direkte kall ikke
-- kommer forbi. Databasen kan ikke se om familien faktisk er enige. Den krever derfor at administrator uttrykkelig
-- bekrefter det appen viste, og lagrer hva som ble bekreftet i loggen, som protokollen leser.
--
-- 1. estate_heirs_without_account(bo): personene på listen med «Kan få gjenstander» som ikke er med i boet
--    (ingen konto koblet på id eller e-post) – samme regel som recipientsWithoutAccount i src/lib/fordeling/recipients.js.
--    De har ikke kunnet si «vil ha» eller «nei takk», så «avklart» gjelder bare medlemmene.
-- 2. assign_items: hver tildeling får varslene som gjelder den, og avvises (hele kallet) hvis det finnes varsler og
--    elementet ikke har "confirmed": true:
--      • outside      – noen på listen er ikke med i boet (alle metoder; mottakeren selv regnes ikke med)
--      • pending      – noen medlemmer har ikke svart (bare manual; de andre metodene krever avklart som før)
--      • others_want  – andre enn mottakeren ønsker gjenstanden (bare manual)
--      • self         – administrator tildeler til seg selv (bare manual)
--    Varslene, personene utenfor og bekreftelsen logges i «assigned» (warnings, outside_heirs, confirmed).
--    'single' hopper fortsatt over det som ikke er avklart før varslene sjekkes.
-- 3. draw_lot: én trekning per ønskeliste. Ønsker de samme personene gjenstanden som ved siste trekning, gis den
--    samme trekningen tilbake ("repeated": true) og ingenting nytt logges. Ny trekning bare når ønskene er endret.
--    Eldre trekninger uten kandidatliste stopper ikke en ny trekning.
-- 4. set_dispositions: salg, gave eller kast bare når alle medlemmer har svart, ingen medlem ønsker gjenstanden, og –
--    hvis noen på listen ikke er med i boet – elementet har "confirmed": true. Å fjerne valget (null) er alltid lov.
--
-- Rekkefølge: frontenden som sender "confirmed" (grenen med denne migreringen), deployes FØR migreringen kjøres.
-- En eldre frontend sender ikke bekreftelsen og får «Bekreftelse mangler» ved tildelinger med varsler.
-- Ingen eksisterende tildeling, logg, trekning, forslag eller avtrykk endres. Signaturene er de samme
-- (client_functions uendret). Kan kjøres flere ganger.
-- Tilbakerulling: rollback/20261220120000_fordeling_sperrer.down.sql

-- ── 1. Personer på listen som ikke er med i boet ────────────────────────────────

create or replace function public.estate_heirs_without_account(p_estate uuid)
returns uuid[] language sql security definer stable set search_path = public as $$
  select coalesce(array_agg(h.id order by h.id), '{}'::uuid[])
  from heirs h
  where h.estate_id = p_estate and h.receives_items
    and not exists (
      select 1 from estate_members m
      left join profiles p on p.user_id = m.user_id
      where m.estate_id = p_estate
        and ((h.user_id is not null and m.user_id = h.user_id)
          or (nullif(btrim(coalesce(h.email, ''), E' \t\n\r'), '') is not null
              and lower(btrim(coalesce(p.email, ''), E' \t\n\r')) = lower(btrim(h.email, E' \t\n\r')))))
$$;

-- ── 2. assign_items ─────────────────────────────────────────────────────────────

-- p_assignments: [{ "item_id": …, "heir_id": …, "confirmed": true? }] (eller det gamle { "item_id", "user_id" }).
-- p_method: manual | single | lottery | snake | equal.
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
  v_now_heirs uuid[];
  v_now_users uuid[];
  v_outside_all uuid[];
  v_outside uuid[];
  v_warn text[];
  v_confirmed boolean;
  n_ok int := 0;
  skipped jsonb := '[]'::jsonb;
begin
  perform public.require_estate_admin(p_estate);
  if p_method not in ('manual', 'single', 'lottery', 'snake', 'equal') then raise exception 'Ukjent metode' using errcode = '22023'; end if;
  if jsonb_typeof(p_assignments) <> 'array' or jsonb_array_length(p_assignments) > 500 then raise exception 'Ugyldig liste' using errcode = '22023'; end if;
  v_outside_all := public.estate_heirs_without_account(p_estate);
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

    if p_method = 'single' then
      -- Bare avklarte gjenstander som nøyaktig én ønsker, og bare til den personen; ellers hoppes den over
      if cardinality(v_pending) > 0 or cardinality(v_interested) <> 1 or v_heir.user_id is distinct from v_interested[1] then
        skipped := skipped || jsonb_build_array(a->>'item_id'); continue;
      end if;
    elsif p_method in ('snake', 'equal') then
      if cardinality(v_pending) > 0 then
        raise exception 'Ikke alle har tatt stilling til gjenstanden. Last siden på nytt.' using errcode = '22023';
      end if;
      if (p_method = 'snake' or cardinality(v_interested) > 0) and not coalesce(v_heir.user_id = any(v_interested), false) then
        raise exception 'Ønskene er endret. Last siden på nytt.' using errcode = '22023';
      end if;
    elsif p_method = 'lottery' then
      select data into v_draw from estate_events where item_id = v_item.id and kind = 'lottery_draw' order by id desc limit 1;
      v_draw_heir := coalesce((v_draw->>'winner_heir')::uuid,
        (select h.id from heirs h where h.estate_id = p_estate and h.user_id = (v_draw->>'winner')::uuid));
      if v_draw is null or v_draw_heir is distinct from v_heir.id then
        raise exception 'Tildelingen må være lik siste loddtrekning' using errcode = '22023';
      end if;
      -- De som ønsker gjenstanden nå, regnet som i draw_lot
      select coalesce(array_agg(h.id order by h.id), '{}'::uuid[]), coalesce(array_agg(h.user_id order by h.id), '{}'::uuid[])
        into v_now_heirs, v_now_users
      from interests x
      join estate_members m on m.user_id = x.user_id and m.estate_id = p_estate
      join heirs h on h.user_id = x.user_id and h.estate_id = p_estate and h.receives_items
      where x.item_id = v_item.id;
      if (v_draw ? 'candidate_heirs' and
            (select coalesce(array_agg(e::uuid order by e::uuid), '{}'::uuid[]) from jsonb_array_elements_text(v_draw->'candidate_heirs') e)
            is distinct from (select coalesce(array_agg(e order by e), '{}'::uuid[]) from unnest(v_now_heirs) e))
         or (not v_draw ? 'candidate_heirs' and v_draw ? 'candidates' and
            (select coalesce(array_agg(e::uuid order by e::uuid), '{}'::uuid[]) from jsonb_array_elements_text(v_draw->'candidates') e)
            is distinct from (select coalesce(array_agg(e order by e), '{}'::uuid[]) from unnest(v_now_users) e)) then
        raise exception 'Ønskene er endret etter trekningen. Trekk på nytt.' using errcode = '22023';
      end if;
    end if;

    -- Varslene administrator må ha bekreftet (appen viser dem før tildelingen)
    v_outside := array_remove(v_outside_all, v_heir.id);
    v_warn := '{}'::text[];
    if cardinality(v_outside) > 0 then v_warn := v_warn || 'outside'::text; end if;
    if p_method = 'manual' then
      if cardinality(v_pending) > 0 then v_warn := v_warn || 'pending'::text; end if;
      if exists (select 1 from unnest(v_interested) u where u is distinct from v_heir.user_id) then v_warn := v_warn || 'others_want'::text; end if;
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

-- ── 3. draw_lot: én trekning per ønskeliste ─────────────────────────────────────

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
  select array_agg(h.id order by h.id), array_agg(h.user_id order by h.id) into v_heirs, v_users
  from interests x
  join estate_members m on m.user_id = x.user_id and m.estate_id = v_item.estate_id
  join heirs h on h.user_id = x.user_id and h.estate_id = v_item.estate_id and h.receives_items
  where x.item_id = p_item;
  v_n := coalesce(array_length(v_heirs, 1), 0);
  if v_n = 0 then raise exception 'Ingen av dem som ønsker gjenstanden, står på listen over mottakere' using errcode = '22023'; end if;

  -- Samme ønskeliste som ved siste trekning: gi den samme trekningen tilbake (ingen ny trekning, ingenting logges)
  select data into v_last from estate_events where item_id = p_item and kind = 'lottery_draw' order by id desc limit 1;
  if v_last is not null and (
       (v_last ? 'candidate_heirs' and
         (select coalesce(array_agg(e::uuid order by e::uuid), '{}'::uuid[]) from jsonb_array_elements_text(v_last->'candidate_heirs') e)
         = (select coalesce(array_agg(e order by e), '{}'::uuid[]) from unnest(v_heirs) e))
    or (not v_last ? 'candidate_heirs' and v_last ? 'candidates' and
         (select coalesce(array_agg(e::uuid order by e::uuid), '{}'::uuid[]) from jsonb_array_elements_text(v_last->'candidates') e)
         = (select coalesce(array_agg(e order by e), '{}'::uuid[]) from unnest(v_users) e))) then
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

-- ── 4. set_dispositions bare for det alle har sagt nei takk til ─────────────────

-- p_values: [{ "item_id": …, "disposition": "sell" | "donate" | "discard" | null, "confirmed": true? }]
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
  v_outside := public.estate_heirs_without_account(p_estate);
  for v in select * from jsonb_array_elements(p_values) loop
    v_disp := nullif(v->>'disposition', '');
    if v_disp is not null and v_disp not in ('sell', 'donate', 'discard') then raise exception 'Ukjent valg' using errcode = '22023'; end if;
    select * into v_item from items where id = (v->>'item_id')::uuid and estate_id = p_estate for update;
    if not found then raise exception 'Fant ikke gjenstanden i boet' using errcode = '22023'; end if;
    if coalesce(v_item.status, 'active') = 'assigned' then raise exception 'Gjenstanden er tildelt en arving' using errcode = '22023'; end if;
    if v_item.disposition is not distinct from v_disp then continue; end if;
    v_confirmed := coalesce(v->'confirmed' = 'true'::jsonb, false);
    if v_disp is not null then
      if cardinality(public.item_pending_members(v_item.id)) > 0 then
        raise exception 'Ikke alle har tatt stilling til «%» ennå. Last siden på nytt.', v_item.title using errcode = '22023';
      end if;
      if cardinality(public.item_interested_members(v_item.id)) > 0 then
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

-- Hjelpefunksjonen gir personer for vilkårlige bo og skal aldri kunne kalles av klientene
revoke all on function public.estate_heirs_without_account(uuid) from public, anon, authenticated;
grant execute on function public.estate_heirs_without_account(uuid) to service_role;

-- assign_items, draw_lot og set_dispositions står i client_functions med samme signatur (20261022_function_grants.sql)
do $$ begin
  if to_regprocedure('public.apply_function_grants()') is not null then perform public.apply_function_grants(); end if;
end $$;

notify pgrst, 'reload schema';
-- ── Slutt på migreringen ─────────────────────────────────────────────────────────

-- Kontroller (fra supabase/APPLIED.md)
do $kjoring$ begin
  if not ((select count(*) from (select public.estate_heirs_without_account(id) from public.estates limit 1) s) >= 0) then raise exception 'Kontroll feilet: %', 'estate_heirs_without_account virker'; end if;
  if not (not has_function_privilege('authenticated', 'public.estate_heirs_without_account(uuid)', 'EXECUTE')) then raise exception 'Kontroll feilet: %', 'estate_heirs_without_account er intern'; end if;
  if (select count(*) from public.distribution_versions v
      where v.approved_at is null and public.distribution_state_hash(v.estate_id) <> v.state_hash)
     <> (select utdatert from kjoring_for) then
    raise exception 'Kontroll feilet: %', 'et forslag som venter, ble utdatert av migreringen';
  end if;
end $kjoring$;

insert into supabase_migrations.schema_migrations (version, name) values ('20261220120000', 'fordeling_sperrer');

commit;

select '20261220120000' as kjort, 'fordeling_sperrer' as navn, 'OK' as status;
