-- Kjøreskript 5 av 8: 20261223120000_omstridt_eierskap
-- Laget av scripts/kjoreskript.mjs fra supabase/migrations/20261223120000_omstridt_eierskap.sql. Ikke rediger for hånd.
-- Lim inn HELE fila i SQL Editor og kjør. Alt skjer i én transaksjon: feiler noe, er ingenting endret.
-- Kjøres etter 20261222120000. Sier den «Kontroll feilet», stopp og si fra før dere går videre.

begin;
set local lock_timeout = '5s';

-- Rekkefølgen: forrige migrering må være registrert, og denne må ikke være det
do $kjoring$ begin
  if not exists (select 1 from supabase_migrations.schema_migrations where version = '20261222120000') then
    raise exception 'Feil rekkefølge: % er ikke registrert. Kjør forrige skript først.', '20261222120000';
  end if;
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261223120000') then
    raise exception 'Allerede kjørt: % er registrert. Ingenting er endret.', '20261223120000';
  end if;
end $kjoring$;

-- Forslag som venter og er utdatert, før migreringen (skal være det samme etterpå)
create temp table kjoring_for on commit drop as
  select count(*) as utdatert from public.distribution_versions v
  where v.approved_at is null and public.distribution_state_hash(v.estate_id) <> v.state_hash;

-- ── Migreringen, uendret ─────────────────────────────────────────────────────────
-- Omstridt eierskap (produktanalysen 18.12.2026, funn 3, tredje del; docs/produktanalyse-2026-12-18.md).
--
-- Noen sier at en gjenstand i boet ikke hører til boet: «mor ga meg den i 2018», «den er lånt fra naboen». Før dette
-- gikk den likevel gjennom samme løp som alt annet (ønske → metode → tildeling), og den som mente noe annet, hadde
-- ingen måte å si det på i appen.
--
-- 1. Tabellen ownership_claims: hvem som gjør krav på gjenstanden (en person på listen, claimant_heir_id, eller en
--    som ikke står der, claimant_name), hvorfor, og avklaringen. Høyst ett aktivt krav per gjenstand (åpent eller
--    godtatt). Klientene kan bare lese; alt går gjennom funksjonene under, som logger.
-- 2. items.ownership_status speiler kravet: 'disputed' mens kravet er åpent (gjenstanden står på vent), 'not_estate'
--    når kravet er godtatt (gjenstanden tilhører den som gjorde krav på den, ifølge familien), ellers null.
--    Kolonnen er beskyttet (protected_columns) og settes bare av funksjonene her.
-- 3. Alle medlemmer kan melde et krav, også på vegne av andre (add_ownership_claim). Den som meldte kravet, eller
--    administrator, foreslår en avklaring: godtatt eller avvist (propose_claim_outcome). Avklaringen gjelder først når
--    en annen beslutningstaker bekrefter den (confirm_claim_outcome): ikke den som foreslo, og ikke den som gjør krav
--    på gjenstanden. Den som meldte kravet, eller den det gjelder, kan trekke et åpent krav (withdraw_ownership_claim).
--    Et godtatt krav er endelig i appen. Finnes ingen annen beslutningstaker med konto, kan avklaringen ikke
--    bekreftes digitalt, og gjenstanden står på vent.
-- 4. En gjenstand med aktivt krav står utenfor fordelingen: ingen nye ønsker eller «nei takk», ingen tildeling,
--    loddtrekning eller valg under «Ingen vil ha», og den kan ikke slettes fra appen. Ønsker som fantes, blir stående og
--    gjelder igjen hvis kravet avvises eller trekkes. Den som gjør krav på en gjenstand, kan ikke fjernes fra listen.
-- 5. Et krav kan ikke meldes på en gjenstand som er tildelt, testamentert eller har et valg under «Ingen vil ha».
-- 6. Fordelingens innholdsavtrykk (distribution_state) tar med kravet bare for gjenstander med aktivt krav, så
--    avtrykket for alle andre er uendret og ingen forslag blir utdatert av migreringen.
--
-- Arvklart vurderer ikke hvem som eier gjenstanden. Kravet og avklaringen er familiens registrering.
--
-- Avhenger av 20261222120000_tidligere_gaver.sql (kjøres etter den). Demokontoene og demoboet kan ikke melde krav.
-- Rekkefølge: kan kjøres før eller etter frontenden; en eldre frontend viser bare ikke kravet.
-- Kan kjøres flere ganger. Tilbakerulling: rollback/20261223120000_omstridt_eierskap.down.sql

-- ── 1. Tabellen og kolonnen ─────────────────────────────────────────────────────

create table if not exists public.ownership_claims (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id) on delete cascade,
  item_id uuid not null references public.items(id) on delete cascade,
  claimant_heir_id uuid references public.heirs(id) on delete cascade,
  claimant_name text,
  reason text not null,
  status text not null default 'open',
  proposed_outcome text,
  proposed_note text,
  proposed_by uuid references auth.users(id) on delete set null,
  proposed_at timestamptz,
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint ownership_claims_chk check (
    num_nonnulls(claimant_heir_id, claimant_name) = 1
    and (claimant_name is null or char_length(claimant_name) between 1 and 200)
    and char_length(reason) between 1 and 1000
    and status in ('open', 'accepted', 'rejected', 'withdrawn')
    and (proposed_outcome is null or proposed_outcome in ('accepted', 'rejected'))
    and (proposed_note is null or char_length(proposed_note) <= 1000))
);
create index if not exists ownership_claims_estate_idx on public.ownership_claims (estate_id);
create index if not exists ownership_claims_heir_idx on public.ownership_claims (claimant_heir_id) where claimant_heir_id is not null;
create unique index if not exists ownership_claims_active_idx on public.ownership_claims (item_id) where status in ('open', 'accepted');

alter table public.ownership_claims enable row level security;
drop policy if exists ownership_claims_select on public.ownership_claims;
create policy ownership_claims_select on public.ownership_claims for select using (public.is_estate_member(estate_id));
revoke all on public.ownership_claims from anon, authenticated;
grant select on public.ownership_claims to authenticated;

alter table public.items add column if not exists ownership_status text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'items_ownership_status_chk' and conrelid = 'public.items'::regclass) then
    alter table public.items add constraint items_ownership_status_chk check (ownership_status is null or ownership_status in ('disputed', 'not_estate'));
  end if;
end $$;
insert into public.protected_columns (table_name, column_name) values ('items', 'ownership_status') on conflict do nothing;
select public.apply_item_update_grants();

-- ── 2. Sperrene ─────────────────────────────────────────────────────────────────

-- Ønsker og «nei takk» bare på gjenstander som ikke er tildelt, testamentert eller omstridt (policyene fra 20261016)
create or replace function public.item_is_open(p_item uuid)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from items where id = p_item and coalesce(status, 'active') <> 'assigned'
    and bequest_heir_id is null and bequest_name is null and ownership_status is null)
$$;

create or replace function public.guard_item_ownership()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if coalesce(auth.role(), '') = 'authenticated' and new.ownership_status is not null then
      raise exception 'Krav på eierskap meldes etter at gjenstanden er lagt inn' using errcode = '42501';
    end if;
    return new;
  end if;
  if tg_op = 'DELETE' then
    if coalesce(auth.role(), '') = 'authenticated' and old.ownership_status is not null then
      raise exception 'Noen gjør krav på gjenstanden. Kravet må avklares først.' using errcode = '42501';
    end if;
    return old;
  end if;
  -- UPDATE: gjelder alle roller, så ingen funksjon kan tildele, disponere eller testamentere en omstridt gjenstand
  if new.ownership_status is not null
     and (coalesce(new.status, 'active') = 'assigned' or new.assigned_heir_id is not null or new.assigned_to is not null
          or new.disposition is not null or new.bequest_heir_id is not null or new.bequest_name is not null) then
    raise exception 'Noen gjør krav på gjenstanden, og den fordeles ikke før kravet er avklart.'
      using errcode = '22023', hint = 'ownership';
  end if;
  return new;
end;
$$;
drop trigger if exists guard_item_ownership on public.items;
create trigger guard_item_ownership before insert or update or delete on public.items
  for each row execute function public.guard_item_ownership();

-- Ingen loddtrekning om en omstridt gjenstand (draw_lot logger trekningen som «lottery_draw»)
create or replace function public.guard_event_ownership()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'lottery_draw' and new.item_id is not null
     and exists (select 1 from items where id = new.item_id and ownership_status is not null) then
    raise exception 'Noen gjør krav på gjenstanden, og det trekkes ikke lodd om den.' using errcode = '22023', hint = 'ownership';
  end if;
  return new;
end;
$$;
drop trigger if exists guard_event_ownership on public.estate_events;
create trigger guard_event_ownership before insert on public.estate_events
  for each row execute function public.guard_event_ownership();

-- Den som gjør krav på en gjenstand, kan ikke fjernes fra listen (kravet står i historikken)
create or replace function public.guard_heir_claims()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') <> 'authenticated' then return old; end if;
  if exists (select 1 from ownership_claims where claimant_heir_id = old.id) then
    raise exception '% har gjort krav på en gjenstand og kan ikke fjernes fra listen.', old.name using errcode = '42501';
  end if;
  return old;
end;
$$;
drop trigger if exists guard_heir_claims on public.heirs;
create trigger guard_heir_claims before delete on public.heirs
  for each row execute function public.guard_heir_claims();

-- ── 3. Funksjonene ──────────────────────────────────────────────────────────────

-- Hvem som gjør krav, til loggen
create or replace function public.claim_party(c public.ownership_claims)
returns jsonb language sql security definer stable set search_path = public as $$
  select jsonb_build_object('claim_id', c.id, 'heir_id', c.claimant_heir_id,
    'name', coalesce((select name from heirs where id = c.claimant_heir_id), c.claimant_name),
    'outside', c.claimant_heir_id is null)
$$;

-- Meld et krav: en person på listen (p_heir) eller en som ikke står der (p_name) mener gjenstanden er deres. Alle
-- medlemmer, ikke demo. Gjenstanden settes på vent.
create or replace function public.add_ownership_claim(p_item uuid, p_heir uuid default null, p_name text default null, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_item items%rowtype;
  v_name text := nullif(btrim(coalesce(p_name, ''), E' \t\n\r'), '');
  v_reason text := nullif(btrim(coalesce(p_reason, ''), E' \t\n\r'), '');
  c ownership_claims%rowtype;
begin
  select * into v_item from items where id = p_item for update;
  if not found or not public.is_estate_member(v_item.estate_id) then raise exception 'Fant ikke gjenstanden' using errcode = '42501'; end if;
  if public.is_demo_user() or v_item.estate_id = 'deed0001-0000-0000-0000-000000000001'::uuid then
    raise exception 'Demoen kan ikke melde krav på eierskap' using errcode = '42501';
  end if;
  if (p_heir is null) = (v_name is null) then
    raise exception 'Velg en person på listen eller skriv et navn' using errcode = '22023';
  end if;
  if char_length(coalesce(v_name, '')) > 200 then raise exception 'Navnet er for langt' using errcode = '22023'; end if;
  if v_reason is null then raise exception 'Skriv hvorfor gjenstanden ikke hører til boet' using errcode = '22023'; end if;
  if char_length(v_reason) > 1000 then raise exception 'Begrunnelsen er for lang' using errcode = '22023'; end if;
  if p_heir is not null and not exists (select 1 from heirs where id = p_heir and estate_id = v_item.estate_id) then
    raise exception 'Personen står ikke på listen i boet' using errcode = '22023';
  end if;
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
  insert into ownership_claims (estate_id, item_id, claimant_heir_id, claimant_name, reason, created_by)
  values (v_item.estate_id, v_item.id, p_heir, v_name, v_reason, auth.uid())
  returning * into c;
  update items set ownership_status = 'disputed' where id = v_item.id;
  perform public.log_estate_event(v_item.estate_id, v_item.id, 'claim_added', public.claim_party(c) || jsonb_build_object('reason', v_reason));
  return jsonb_build_object('changed', true, 'id', c.id);
end;
$$;

-- Foreslå avklaringen: kravet godtas (gjenstanden tilhører den som gjorde krav på den) eller avvises (gjenstanden
-- fordeles som før). Den som meldte kravet, eller administrator. Et nytt forslag erstatter det forrige.
create or replace function public.propose_claim_outcome(p_claim uuid, p_outcome text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c ownership_claims%rowtype;
  v_note text := nullif(btrim(coalesce(p_note, ''), E' \t\n\r'), '');
begin
  select * into c from ownership_claims where id = p_claim for update;
  if not found or not public.is_estate_member(c.estate_id) then raise exception 'Fant ikke kravet' using errcode = '42501'; end if;
  if public.is_demo_user() then raise exception 'Demoen kan ikke avklare krav' using errcode = '42501'; end if;
  if c.created_by is distinct from auth.uid() and not public.is_estate_admin(c.estate_id) then
    raise exception 'Bare den som meldte kravet, eller administrator, kan foreslå en avklaring' using errcode = '42501';
  end if;
  if c.status <> 'open' then raise exception 'Kravet er allerede avklart' using errcode = '22023'; end if;
  if p_outcome not in ('accepted', 'rejected') then raise exception 'Ugyldig avklaring' using errcode = '22023'; end if;
  if char_length(coalesce(v_note, '')) > 1000 then raise exception 'Merknaden er for lang' using errcode = '22023'; end if;
  if c.proposed_outcome is not distinct from p_outcome and c.proposed_note is not distinct from v_note then
    return jsonb_build_object('changed', false);
  end if;
  update ownership_claims set proposed_outcome = p_outcome, proposed_note = v_note, proposed_by = auth.uid(), proposed_at = now()
  where id = c.id;
  perform public.log_estate_event(c.estate_id, c.item_id, 'claim_outcome_proposed',
    public.claim_party(c) || jsonb_build_object('outcome', p_outcome, 'note', v_note));
  return jsonb_build_object('changed', true);
end;
$$;

-- Bekreft avklaringen. Bare en beslutningstaker som verken foreslo den eller gjør krav på gjenstanden.
create or replace function public.confirm_claim_outcome(p_claim uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c ownership_claims%rowtype;
begin
  select * into c from ownership_claims where id = p_claim for update;
  if not found or not public.is_estate_member(c.estate_id) then raise exception 'Fant ikke kravet' using errcode = '42501'; end if;
  if public.is_demo_user() then raise exception 'Demoen kan ikke avklare krav' using errcode = '42501'; end if;
  if c.status <> 'open' then raise exception 'Kravet er allerede avklart' using errcode = '22023'; end if;
  if c.proposed_outcome is null then raise exception 'Ingen avklaring er foreslått ennå' using errcode = '22023'; end if;
  if not public.is_estate_decider(c.estate_id) then
    raise exception 'Bare en beslutningstaker kan bekrefte avklaringen' using errcode = '42501';
  end if;
  if c.proposed_by = auth.uid() then
    raise exception 'En annen beslutningstaker må bekrefte avklaringen du foreslo' using errcode = '42501';
  end if;
  if c.claimant_heir_id is not null and exists (select 1 from heirs where id = c.claimant_heir_id and user_id = auth.uid()) then
    raise exception 'Du kan ikke bekrefte avklaringen av ditt eget krav' using errcode = '42501';
  end if;
  update ownership_claims set status = c.proposed_outcome, decided_by = auth.uid(), decided_at = now() where id = c.id;
  update items set ownership_status = case when c.proposed_outcome = 'accepted' then 'not_estate' else null end where id = c.item_id;
  perform public.log_estate_event(c.estate_id, c.item_id, 'claim_confirmed',
    public.claim_party(c) || jsonb_build_object('outcome', c.proposed_outcome, 'note', c.proposed_note, 'proposed_by', c.proposed_by));
  return jsonb_build_object('changed', true, 'status', c.proposed_outcome);
end;
$$;

-- Trekk et åpent krav. Den som meldte det, eller personen det gjelder (koblet til kontoen).
create or replace function public.withdraw_ownership_claim(p_claim uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c ownership_claims%rowtype;
begin
  select * into c from ownership_claims where id = p_claim for update;
  if not found or not public.is_estate_member(c.estate_id) then raise exception 'Fant ikke kravet' using errcode = '42501'; end if;
  if public.is_demo_user() then raise exception 'Demoen kan ikke trekke krav' using errcode = '42501'; end if;
  if c.status <> 'open' then raise exception 'Bare et åpent krav kan trekkes' using errcode = '22023'; end if;
  if c.created_by is distinct from auth.uid()
     and not (c.claimant_heir_id is not null and exists (select 1 from heirs where id = c.claimant_heir_id and user_id = auth.uid())) then
    raise exception 'Bare den som meldte kravet, eller den det gjelder, kan trekke det' using errcode = '42501';
  end if;
  update ownership_claims set status = 'withdrawn', decided_by = auth.uid(), decided_at = now() where id = c.id;
  update items set ownership_status = null where id = c.item_id;
  perform public.log_estate_event(c.estate_id, c.item_id, 'claim_withdrawn', public.claim_party(c));
  return jsonb_build_object('changed', true);
end;
$$;

-- ── 4. Innholdsavtrykket ────────────────────────────────────────────────────────

-- Som i 20261222120000, med kravet bare for gjenstander som har et aktivt krav (avtrykket er uendret for alle andre)
create or replace function public.distribution_state(p_estate uuid)
returns jsonb language sql security definer stable set search_path = public as $$
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'title', i.title, 'status', coalesce(i.status, 'active'),
        'assigned_heir_id', i.assigned_heir_id, 'agreed_value', i.agreed_value, 'disposition', i.disposition)
        || case when i.bequest_heir_id is not null or i.bequest_name is not null
             then jsonb_build_object('bequest_heir_id', i.bequest_heir_id, 'bequest_name', i.bequest_name, 'bequest_note', i.bequest_note)
             else '{}'::jsonb end
        || case when i.ownership_status is not null
             then (select jsonb_build_object('ownership_status', i.ownership_status, 'claim_id', c.id,
                     'claimant_heir_id', c.claimant_heir_id, 'claimant_name', c.claimant_name, 'claim_reason', c.reason)
                   from ownership_claims c where c.item_id = i.id and c.status in ('open', 'accepted'))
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

revoke all on function public.guard_item_ownership(), public.guard_event_ownership(), public.guard_heir_claims(),
  public.claim_party(public.ownership_claims) from public, anon, authenticated;

insert into public.client_functions (signature, reason) values
  ('public.add_ownership_claim(uuid, uuid, text, text)', 'rpc'),
  ('public.propose_claim_outcome(uuid, text, text)', 'rpc'),
  ('public.confirm_claim_outcome(uuid)', 'rpc'),
  ('public.withdraw_ownership_claim(uuid)', 'rpc')
on conflict do nothing;
do $$ begin
  if to_regprocedure('public.apply_function_grants()') is not null then perform public.apply_function_grants(); end if;
end $$;

notify pgrst, 'reload schema';
-- ── Slutt på migreringen ─────────────────────────────────────────────────────────

-- Kontroller (fra supabase/APPLIED.md)
do $kjoring$ begin
  if not (has_function_privilege('authenticated', 'public.add_ownership_claim(uuid, uuid, text, text)', 'EXECUTE')) then raise exception 'Kontroll feilet: %', 'add_ownership_claim kan kalles av innloggede'; end if;
  if not (not has_table_privilege('authenticated', 'public.ownership_claims', 'INSERT')) then raise exception 'Kontroll feilet: %', 'ownership_claims kan ikke skrives direkte'; end if;
  if not ((select count(*) from public.protected_columns where table_name = 'items' and column_name = 'ownership_status') = 1) then raise exception 'Kontroll feilet: %', 'ownership_status er beskyttet'; end if;
  if (select count(*) from public.distribution_versions v
      where v.approved_at is null and public.distribution_state_hash(v.estate_id) <> v.state_hash)
     <> (select utdatert from kjoring_for) then
    raise exception 'Kontroll feilet: %', 'et forslag som venter, ble utdatert av migreringen';
  end if;
end $kjoring$;

insert into supabase_migrations.schema_migrations (version, name) values ('20261223120000', 'omstridt_eierskap');

commit;

select '20261223120000' as kjort, 'omstridt_eierskap' as navn, 'OK' as status;
