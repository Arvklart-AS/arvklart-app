-- Tilbakerulling av 20261202120000_member_removal_and_documents.sql. Rull tilbake frontenden først
-- (AdminPage bruker restore_member_access og heirs.access_removed_at; uten kolonnen vises bare ingen fjernede).
-- Merkene på fjernede personer går tapt: de kan igjen bli med via invitasjonen (funn S2 er åpent igjen),
-- og ethvert medlem kan igjen endre alle kolonnene på dokumentradene (funn S1).

-- S2
drop function if exists public.restore_member_access(uuid);
delete from public.client_functions where signature = 'public.restore_member_access(uuid)';
CREATE OR REPLACE FUNCTION public.remove_estate_member(p_estate_id uuid, p_user_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
begin
  if not public.is_estate_admin(p_estate_id) or public.is_demo_user() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if exists (select 1 from estates where id = p_estate_id and owner_id = p_user_id) then
    raise exception 'cannot_remove_owner';
  end if;
  delete from interests where user_id = p_user_id
    and item_id in (select id from items where estate_id = p_estate_id and status <> 'assigned');
  delete from item_passes where user_id = p_user_id
    and item_id in (select id from items where estate_id = p_estate_id);
  delete from estate_members where estate_id = p_estate_id and user_id = p_user_id;
end;
$fn$

;
CREATE OR REPLACE FUNCTION public.join_estate(p_code text)
 RETURNS TABLE(estate_id uuid, estate_name text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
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
$fn$

;
delete from public.protected_columns where table_name = 'heirs' and column_name in ('access_removed_at', 'access_removed_by');
alter table public.heirs drop column if exists access_removed_at;
alter table public.heirs drop column if exists access_removed_by;
select public.apply_update_grants('heirs', public.protected_heir_columns());

-- S1
delete from public.protected_columns where table_name = 'documents';
revoke update on public.documents from authenticated;
grant update (id, estate_id, name, file_url, file_path, file_type, file_size, folder, uploaded_by, created_at) on public.documents to authenticated;
drop policy if exists "documents_insert" on public.documents;
create policy "documents_insert" on public.documents for insert with check (
  public.is_estate_member(estate_id) and uploaded_by = auth.uid() and not public.is_demo_user()
);
drop policy if exists "estate_docs_delete" on storage.objects;
create policy "estate_docs_delete" on storage.objects for delete to authenticated using (
  bucket_id = 'estate-docs' and not public.is_demo_user() and (
    public.is_estate_admin(public.try_uuid((storage.foldername(objects.name))[2]))
    or exists (
      select 1 from public.documents d
      where d.file_path = objects.name and d.uploaded_by = auth.uid()
    )
  )
);

select public.apply_function_grants();
notify pgrst, 'reload schema';
