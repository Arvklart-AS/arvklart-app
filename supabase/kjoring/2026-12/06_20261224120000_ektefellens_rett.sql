-- Kjøreskript 6 av 8: 20261224120000_ektefellens_rett
-- Laget av scripts/kjoreskript.mjs fra supabase/migrations/20261224120000_ektefellens_rett.sql. Ikke rediger for hånd.
-- Lim inn HELE fila i SQL Editor og kjør. Alt skjer i én transaksjon: feiler noe, er ingenting endret.
-- Kjøres etter 20261223120000. Sier den «Kontroll feilet», stopp og si fra før dere går videre.

begin;
set local lock_timeout = '5s';

-- Rekkefølgen: forrige migrering må være registrert, og denne må ikke være det
do $kjoring$ begin
  if not exists (select 1 from supabase_migrations.schema_migrations where version = '20261223120000') then
    raise exception 'Feil rekkefølge: % er ikke registrert. Kjør forrige skript først.', '20261223120000';
  end if;
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261224120000') then
    raise exception 'Allerede kjørt: % er registrert. Ingenting er endret.', '20261224120000';
  end if;
end $kjoring$;

-- Forslag som venter og er utdatert, før migreringen (skal være det samme etterpå)
create temp table kjoring_for on commit drop as
  select count(*) as utdatert from public.distribution_versions v
  where v.approved_at is null and public.distribution_state_hash(v.estate_id) <> v.state_hash;

-- ── Migreringen, uendret ─────────────────────────────────────────────────────────
-- Ektefellens rett til å overta innbo (produktanalysen 18.12.2026, funn 3, fjerde del). IKKE KJØRT I PROD.
-- Kjøres etter 20261223120000_omstridt_eierskap.sql. Rekkefølgen mot frontenden er fri: en eldre frontend viser et
-- slikt krav som et vanlig eierskapskrav på vent.
--
-- Gjenlevende ektefelle kan ha rett til å overta løsøre som har hørt til innboet i den felles boligen (arveloven
-- § 113 annet ledd bokstav c ved felleseie, hvis det ikke er åpenbart urimelig; § 114 første ledd ved særeie, hvis
-- ikke særlige grunner taler mot). Samboere etter husstandsfellesskapsloven § 1 kan overta etter den lovens § 2
-- (arveloven § 114 annet ledd). Ektefellen overtar mot oppgjør: gjenstanden regnes med i ektefellens del, med
-- verdien da det ble bestemt (§ 115). Arvklart vurderer ikke om vilkårene er oppfylt.
--
-- Modell: et krav av typen 'spouse_right' i ownership_claims. Bare en person på listen med relasjonen
-- «Ektefelle / Partner» som kan få gjenstander. Mens kravet er åpent, står gjenstanden på vent som andre krav
-- (ownership_status = 'disputed'). Avklaringen foreslås og bekreftes som andre krav (en annen beslutningstaker, ikke
-- den som foreslo, ikke ektefellen). Godtas kravet, tildeles gjenstanden ektefellen (metode 'spouse_right', logget som
-- en vanlig tildeling), i stedet for å merkes «hører ikke til boet». Avvises det, fordeles den som før.
--
-- Etter kjøring: has_function_privilege('authenticated', 'public.add_spouse_claim(uuid, uuid, text)', 'EXECUTE') er
-- true, og select count(*) from distribution_versions v where v.approved_at is null and
-- public.distribution_state_hash(v.estate_id) <> v.state_hash er det samme før og etter. Kan kjøres flere ganger.
-- Tilbakerulling: supabase/rollback/20261224120000_ektefellens_rett.down.sql

-- ── 1. Type krav ────────────────────────────────────────────────────────────────

alter table public.ownership_claims add column if not exists kind text not null default 'ownership';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ownership_claims_kind_chk' and conrelid = 'public.ownership_claims'::regclass) then
    alter table public.ownership_claims add constraint ownership_claims_kind_chk
      check (kind in ('ownership', 'spouse_right') and (kind = 'ownership' or claimant_heir_id is not null));
  end if;
end $$;

-- Et godtatt krav fra ektefellen er en tildeling, ikke et varig merke: tildelingen kan angres, og gjenstanden kan
-- da få nye krav. Høyst ett aktivt krav per gjenstand som før.
drop index if exists public.ownership_claims_active_idx;
create unique index ownership_claims_active_idx on public.ownership_claims (item_id)
  where status = 'open' or (status = 'accepted' and kind = 'ownership');

-- ── 2. Tildeling ved bekreftelse ────────────────────────────────────────────────

-- Som i 20261021_heir_assignment.sql, med unntaket for den som bekrefter at ektefellen overtar gjenstanden
create or replace function public.guard_item_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') <> 'authenticated' then
    return new;
  end if;
  if new.estate_id is distinct from old.estate_id then
    raise exception 'Gjenstanden kan ikke flyttes til et annet bo' using errcode = '42501';
  end if;
  if (new.assigned_to is distinct from old.assigned_to or new.assigned_heir_id is distinct from old.assigned_heir_id or new.status is distinct from old.status)
     and not public.is_estate_admin(old.estate_id)
     -- Ektefellens rett (20261224120000): beslutningstakeren som nettopp bekreftet at ektefellen overtar gjenstanden,
     -- tildeler den til ektefellen i samme transaksjon (confirm_claim_outcome). Kravene skrives bare av funksjonene.
     and not exists (select 1 from public.ownership_claims c
                     where c.item_id = old.id and c.kind = 'spouse_right' and c.status = 'accepted'
                       and c.decided_by = auth.uid() and c.decided_at = now()
                       and new.assigned_heir_id = c.claimant_heir_id and new.status = 'assigned') then
    raise exception 'Bare administratorer kan tildele gjenstander' using errcode = '42501';
  end if;
  if (new.estimated_value is distinct from old.estimated_value
      or new.estimate_reasoning is distinct from old.estimate_reasoning
      or new.estimate_confidence is distinct from old.estimate_confidence
      or new.ai_analysis is distinct from old.ai_analysis)
     and not public.is_estate_admin(old.estate_id)
     and old.added_by is distinct from auth.uid() then
    raise exception 'Bare administrator eller den som la inn gjenstanden kan endre verdien eller AI-vurderingen' using errcode = '42501';
  end if;
  if new.marked_for_disposal is distinct from old.marked_for_disposal
     and not public.is_estate_admin(old.estate_id) then
    raise exception 'Bare administratorer kan merke gjenstander for kast' using errcode = '42501';
  end if;
  if public.is_demo_user()
     and (to_jsonb(new) - '{assigned_to,assigned_heir_id,status,marked_for_disposal,disposition}'::text[])
         is distinct from (to_jsonb(old) - '{assigned_to,assigned_heir_id,status,marked_for_disposal,disposition}'::text[]) then
    raise exception 'Demokontoen kan ikke endre gjenstander' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Hvem som gjør krav, til loggen (som i 20261223120000, med typen for ektefellens krav)
create or replace function public.claim_party(c public.ownership_claims)
returns jsonb language sql security definer stable set search_path = public as $$
  select jsonb_build_object('claim_id', c.id, 'heir_id', c.claimant_heir_id,
    'name', coalesce((select name from heirs where id = c.claimant_heir_id), c.claimant_name),
    'outside', c.claimant_heir_id is null)
    || case when c.kind = 'spouse_right' then jsonb_build_object('kind', c.kind) else '{}'::jsonb end
$$;

-- Ektefellen vil overta gjenstanden. Alle medlemmer kan melde det, også på vegne av ektefellen; ikke demo.
-- p_reason: hva det bygger på (f.eks. «innbo i felles bolig»).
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
  if v_heir.relationship is distinct from 'Ektefelle / Partner' then
    raise exception 'Bare en ektefelle eller partner på listen kan overta etter arveloven §§ 113–114' using errcode = '22023';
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

-- Som i 20261223120000; et godtatt krav fra ektefellen tildeler gjenstanden ektefellen
create or replace function public.confirm_claim_outcome(p_claim uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c ownership_claims%rowtype;
  v_heir heirs%rowtype;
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
  if c.kind = 'spouse_right' and c.proposed_outcome = 'accepted' then
    select * into v_heir from heirs where id = c.claimant_heir_id and estate_id = c.estate_id;
    if not found then raise exception 'Personen står ikke lenger på listen i boet' using errcode = '22023'; end if;
    if v_heir.receives_items is false then
      raise exception 'Personen er registrert som ikke mottaker av gjenstander. Endre det under «Arvinger» først.' using errcode = '22023';
    end if;
  end if;
  update ownership_claims set status = c.proposed_outcome, decided_by = auth.uid(), decided_at = now() where id = c.id;
  perform public.log_estate_event(c.estate_id, c.item_id, 'claim_confirmed',
    public.claim_party(c) || jsonb_build_object('outcome', c.proposed_outcome, 'note', c.proposed_note, 'proposed_by', c.proposed_by));
  if c.kind = 'spouse_right' and c.proposed_outcome = 'accepted' then
    -- Ektefellen overtar gjenstanden: den tildeles ektefellen og regnes med i ektefellens sum
    update items set ownership_status = null, assigned_heir_id = v_heir.id, assigned_to = v_heir.user_id, status = 'assigned', disposition = null
    where id = c.item_id;
    perform public.log_estate_event(c.estate_id, c.item_id, 'assigned',
      jsonb_build_object('to', v_heir.user_id, 'heir_id', v_heir.id, 'name', v_heir.name, 'method', 'spouse_right',
        'claim_id', c.id, 'proposed_by', c.proposed_by, 'pending_responses', '[]'::jsonb, 'warnings', '[]'::jsonb, 'confirmed', false));
  else
    update items set ownership_status = case when c.proposed_outcome = 'accepted' then 'not_estate' else null end where id = c.item_id;
  end if;
  return jsonb_build_object('changed', true, 'status', c.proposed_outcome);
end;
$$;

-- ── 3. Innholdsavtrykket ────────────────────────────────────────────────────────

-- Som i 20261223120000, med typen bare for ektefellens krav (avtrykket er uendret for alle andre)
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
                     || case when c.kind = 'spouse_right' then jsonb_build_object('claim_kind', c.kind) else '{}'::jsonb end
                   from ownership_claims c where c.item_id = i.id
                     and (c.status = 'open' or (c.status = 'accepted' and c.kind = 'ownership')))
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

revoke all on function public.guard_item_update(), public.claim_party(public.ownership_claims) from public, anon, authenticated;

insert into public.client_functions (signature, reason) values
  ('public.add_spouse_claim(uuid, uuid, text)', 'rpc')
on conflict do nothing;
do $$ begin
  if to_regprocedure('public.apply_function_grants()') is not null then perform public.apply_function_grants(); end if;
end $$;

notify pgrst, 'reload schema';
-- ── Slutt på migreringen ─────────────────────────────────────────────────────────

-- Kontroller (fra supabase/APPLIED.md)
do $kjoring$ begin
  if not (has_function_privilege('authenticated', 'public.add_spouse_claim(uuid, uuid, text)', 'EXECUTE')) then raise exception 'Kontroll feilet: %', 'add_spouse_claim kan kalles av innloggede'; end if;
  if (select count(*) from public.distribution_versions v
      where v.approved_at is null and public.distribution_state_hash(v.estate_id) <> v.state_hash)
     <> (select utdatert from kjoring_for) then
    raise exception 'Kontroll feilet: %', 'et forslag som venter, ble utdatert av migreringen';
  end if;
end $kjoring$;

insert into supabase_migrations.schema_migrations (version, name) values ('20261224120000', 'ektefellens_rett');

commit;

select '20261224120000' as kjort, 'ektefellens_rett' as navn, 'OK' as status;
