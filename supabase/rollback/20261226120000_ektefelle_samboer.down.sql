-- Tilbakerulling av 20261226120000_ektefelle_samboer.sql: add_spouse_claim() godtar igjen bare «Ektefelle / Partner».
-- Rull tilbake frontenden først. Personer som er registrert som «Ektefelle / registrert partner» eller «Samboer», beholder
-- relasjonen (ingen data endres), men ektefellens rett kan ikke registreres for dem før relasjonen settes tilbake.

create or replace function public.claim_party(c public.ownership_claims)
returns jsonb language sql security definer stable set search_path = public as $$
  select jsonb_build_object('claim_id', c.id, 'heir_id', c.claimant_heir_id,
    'name', coalesce((select name from heirs where id = c.claimant_heir_id), c.claimant_name),
    'outside', c.claimant_heir_id is null)
    || case when c.kind = 'spouse_right' then jsonb_build_object('kind', c.kind) else '{}'::jsonb end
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

notify pgrst, 'reload schema';
