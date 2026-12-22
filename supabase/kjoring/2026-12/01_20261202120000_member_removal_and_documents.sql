-- Kjøreskript 1 av 8: 20261202120000_member_removal_and_documents
-- Laget av scripts/kjoreskript.mjs fra supabase/migrations/20261202120000_member_removal_and_documents.sql. Ikke rediger for hånd.
-- Lim inn HELE fila i SQL Editor og kjør. Alt skjer i én transaksjon: feiler noe, er ingenting endret.
-- Kjøres etter 20261130120100. Sier den «Kontroll feilet», stopp og si fra før dere går videre.

begin;
set local lock_timeout = '5s';

-- Rekkefølgen: forrige migrering må være registrert, og denne må ikke være det
do $kjoring$ begin
  if not exists (select 1 from supabase_migrations.schema_migrations where version = '20261130120100') then
    raise exception 'Feil rekkefølge: % er ikke registrert. Kjør forrige skript først.', '20261130120100';
  end if;
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261202120000') then
    raise exception 'Allerede kjørt: % er registrert. Ingenting er endret.', '20261202120000';
  end if;
end $kjoring$;

-- Forslag som venter og er utdatert, før migreringen (skal være det samme etterpå)
create temp table kjoring_for on commit drop as
  select count(*) as utdatert from public.distribution_versions v
  where v.approved_at is null and public.distribution_state_hash(v.estate_id) <> v.state_hash;

-- ── Migreringen, uendret ─────────────────────────────────────────────────────────
-- Retter funnene S1 og S2 fra sikkerhetstesten (docs/sikkerhetstest.md). Kan kjøres flere ganger.
--
-- S1 — dokumenter: ethvert medlem kunne endre alle kolonnene på andres dokumentrad (også uploaded_by og
--      file_path), gjøre seg til opplaster og slette fila. Nå:
--      * klienten kan bare endre mappen (folder), det eneste appen endrer (DocumentVaultPage)
--      * en ny dokumentrad må peke på en fil i sitt eget bo (documents/<bo-id>/<fil>)
--      * sletting av fila krever medlemskap i mappens bo, og opplasterregelen gjelder bare en rad i samme bo
--
-- S2 — fjerning av medlem: medlemmet kom rett inn igjen med invitasjonen, fordi personen fortsatt sto på
--      arvelisten med e-posten. Nå merkes personen på listen (heirs.access_removed_at), og join_estate avviser
--      kontoen og e-posten til tilgangen er gitt tilbake av administrator (restore_member_access).
--      Fjerningen sletter ingenting annet enn før: personen står fortsatt på arvelisten (familiens registrering),
--      og dataene følger vanlig sikkerhetskopi og lagringstid. Merket endrer ikke fordelingens innholdsavtrykk
--      (distribution_state) og nullstiller ikke bekreftede andeler.

-- ── S1: dokumenter ────────────────────────────────────────────────────────────

insert into public.protected_columns (table_name, column_name) values
  ('documents', 'estate_id'), ('documents', 'name'), ('documents', 'file_url'), ('documents', 'file_path'),
  ('documents', 'file_type'), ('documents', 'file_size'), ('documents', 'uploaded_by'), ('documents', 'created_at')
on conflict do nothing;
select public.apply_update_grants('documents',
  (select coalesce(array_agg(column_name::text), '{}') from public.protected_columns where table_name = 'documents'));

drop policy if exists "documents_insert" on public.documents;
create policy "documents_insert" on public.documents for insert with check (
  public.is_estate_member(estate_id) and uploaded_by = auth.uid() and not public.is_demo_user()
  and split_part(file_path, '/', 1) = 'documents'
  and public.try_uuid(split_part(file_path, '/', 2)) = estate_id
  and split_part(file_path, '/', 3) <> ''
);

drop policy if exists "estate_docs_delete" on storage.objects;
create policy "estate_docs_delete" on storage.objects for delete to authenticated using (
  bucket_id = 'estate-docs' and not public.is_demo_user()
  and public.is_estate_member(public.try_uuid((storage.foldername(objects.name))[2]))
  and (
    public.is_estate_admin(public.try_uuid((storage.foldername(objects.name))[2]))
    or exists (
      select 1 from public.documents d
      where d.file_path = objects.name and d.uploaded_by = auth.uid()
        and d.estate_id = public.try_uuid((storage.foldername(objects.name))[2])
    )
  )
);

-- ── S2: fjerning av medlem ────────────────────────────────────────────────────

alter table public.heirs add column if not exists access_removed_at timestamptz;
alter table public.heirs add column if not exists access_removed_by uuid references auth.users(id) on delete set null;
insert into public.protected_columns (table_name, column_name) values
  ('heirs', 'access_removed_at'), ('heirs', 'access_removed_by')
on conflict do nothing;
select public.apply_update_grants('heirs', public.protected_heir_columns());

-- Admin fjerner et medlem. Eieren kan ikke fjernes. Medlemmets åpne interesser og nei takk fjernes, så de ikke
-- lenger teller med i fordelingen (som før). Personen på arvelisten som er koblet til kontoen, eller som har
-- kontoens e-post, merkes, så invitasjonen ikke slipper kontoen inn igjen.
create or replace function public.remove_estate_member(p_estate_id uuid, p_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_email text;
  v_heirs jsonb;
begin
  if not public.is_estate_admin(p_estate_id) or public.is_demo_user() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if exists (select 1 from estates where id = p_estate_id and owner_id = p_user_id) then
    raise exception 'cannot_remove_owner';
  end if;
  if not exists (select 1 from estate_members where estate_id = p_estate_id and user_id = p_user_id) then
    raise exception 'not_member';
  end if;
  select lower(trim(coalesce(email, ''))) into v_email from auth.users where id = p_user_id;
  delete from interests where user_id = p_user_id
    and item_id in (select id from items where estate_id = p_estate_id and status <> 'assigned');
  delete from item_passes where user_id = p_user_id
    and item_id in (select id from items where estate_id = p_estate_id);
  delete from estate_members where estate_id = p_estate_id and user_id = p_user_id;
  with marked as (
    update heirs set access_removed_at = now(), access_removed_by = auth.uid()
    where estate_id = p_estate_id
      and (user_id = p_user_id or (coalesce(v_email, '') <> '' and lower(trim(email)) = v_email))
    returning id, name
  )
  select coalesce(jsonb_agg(jsonb_build_object('heir_id', id, 'name', name)), '[]') into v_heirs from marked;
  perform public.log_estate_event(p_estate_id, null, 'member_removed', jsonb_build_object('user_id', p_user_id, 'heirs', v_heirs));
end;
$$;

-- Admin gir tilgangen tilbake til en person på listen. Personen blir ikke medlem av seg selv, men kan bli med
-- igjen via invitasjonen. Alle merkede rader med samme konto eller e-post i boet oppheves, ellers ville
-- join_estate fortsatt avvise.
create or replace function public.restore_member_access(p_heir uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  h heirs%rowtype;
begin
  select * into h from heirs where id = p_heir;
  if not found or not public.is_estate_admin(h.estate_id) or public.is_demo_user() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if h.access_removed_at is null then return; end if;
  update heirs set access_removed_at = null, access_removed_by = null
  where estate_id = h.estate_id and access_removed_at is not null
    and (id = h.id or (h.user_id is not null and user_id = h.user_id)
         or (coalesce(trim(h.email), '') <> '' and lower(trim(email)) = lower(trim(h.email))));
  perform public.log_estate_event(h.estate_id, null, 'member_access_restored', jsonb_build_object('heir_id', h.id, 'name', h.name, 'user_id', h.user_id));
end;
$$;

-- Som før (20261021), men en konto eller e-post som er fjernet fra boet, slipper ikke inn igjen
create or replace function public.join_estate(p_code text)
returns table(estate_id uuid, estate_name text) language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_email text := lower(trim(coalesce(auth.email(), '')));
  v_estate estates%rowtype;
  v_heir uuid;
  v_same int;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  select * into v_estate from estates where invite_code = upper(trim(p_code));
  if not found then
    raise exception 'invalid_code';
  end if;
  if not exists (select 1 from estate_members m where m.estate_id = v_estate.id and m.user_id = v_uid)
     and exists (select 1 from heirs h where h.estate_id = v_estate.id and h.access_removed_at is not null
                 and (h.user_id = v_uid or (v_email <> '' and lower(trim(h.email)) = v_email))) then
    raise exception 'access_removed';
  end if;
  select h.id into v_heir from heirs h
  where h.estate_id = v_estate.id and v_email <> '' and lower(trim(h.email)) = v_email
  order by (h.user_id = v_uid) desc nulls last, h.user_id nulls first limit 1;
  select count(*) into v_same from heirs h where h.estate_id = v_estate.id and v_email <> '' and lower(trim(h.email)) = v_email;
  if not exists (select 1 from estate_members m where m.estate_id = v_estate.id and m.user_id = v_uid) then
    if v_heir is null then
      raise exception 'not_invited';
    end if;
    insert into estate_members (estate_id, user_id, role) values (v_estate.id, v_uid, 'member');
  end if;
  -- Arvingen kobles til kontoen som logget inn med e-posten (én gang; en kobling overstyres aldri).
  -- Står e-posten på flere arvinger, kobles ingen: vi vet ikke hvem av dem som logget inn.
  if v_heir is not null and v_same = 1 and not exists (select 1 from heirs hx where hx.estate_id = v_estate.id and hx.user_id = v_uid) then
    update heirs hu set user_id = v_uid, linked_via = 'join_estate', linked_at = now() where hu.id = v_heir and hu.user_id is null;
    if found then
      perform public.log_estate_event(v_estate.id, null, 'heir_linked', jsonb_build_object('heir_id', v_heir, 'user_id', v_uid));
    end if;
  end if;
  return query select v_estate.id, v_estate.name;
end;
$$;

insert into public.client_functions (signature, reason) values ('public.restore_member_access(uuid)', 'rpc') on conflict do nothing;
select public.apply_function_grants();

notify pgrst, 'reload schema';
-- ── Slutt på migreringen ─────────────────────────────────────────────────────────

-- Kontroller (fra supabase/APPLIED.md)
do $kjoring$ begin
  if not (not has_column_privilege('authenticated', 'public.documents', 'uploaded_by', 'UPDATE')) then raise exception 'Kontroll feilet: %', 'klienten kan ikke endre uploaded_by på dokumenter'; end if;
  if not (has_function_privilege('authenticated', 'public.restore_member_access(uuid)', 'EXECUTE')) then raise exception 'Kontroll feilet: %', 'restore_member_access kan kalles av innloggede'; end if;
  if not (not has_function_privilege('anon', 'public.restore_member_access(uuid)', 'EXECUTE')) then raise exception 'Kontroll feilet: %', 'restore_member_access kan ikke kalles av anon'; end if;
  if (select count(*) from public.distribution_versions v
      where v.approved_at is null and public.distribution_state_hash(v.estate_id) <> v.state_hash)
     <> (select utdatert from kjoring_for) then
    raise exception 'Kontroll feilet: %', 'et forslag som venter, ble utdatert av migreringen';
  end if;
end $kjoring$;

insert into supabase_migrations.schema_migrations (version, name) values ('20261202120000', 'member_removal_and_documents');

commit;

select '20261202120000' as kjort, 'member_removal_and_documents' as navn, 'OK' as status;
