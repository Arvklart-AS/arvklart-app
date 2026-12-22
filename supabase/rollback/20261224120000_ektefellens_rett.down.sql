-- Tilbakerulling av 20261224120000_ektefellens_rett.sql. Rull tilbake frontenden først (den kaller add_spouse_claim).
-- ADVARSEL: krav fra ektefellen som fortsatt er åpne, fjernes, og gjenstandene settes tilbake til vanlige gjenstander.
-- Gjenstander ektefellen allerede har overtatt, blir stående som tildelt (tildelingen og loggen er vanlige).
-- Godtatte krav fra ektefellen slettes, fordi de ellers ville blitt lest som «hører ikke til boet».
-- Ta ut en liste først:
--   select c.*, i.title from ownership_claims c join items i on i.id = c.item_id where c.kind = 'spouse_right';
-- guard_item_update er kopiert ordrett fra 20261021_heir_assignment.sql; claim_party, confirm_claim_outcome og
-- distribution_state fra 20261223120000_omstridt_eierskap.sql.

update public.items i set ownership_status = null
  from public.ownership_claims c where c.item_id = i.id and c.kind = 'spouse_right' and c.status = 'open';
delete from public.ownership_claims where kind = 'spouse_right';

drop function if exists public.add_spouse_claim(uuid, uuid, text);
delete from public.client_functions where signature = 'public.add_spouse_claim(uuid, uuid, text)';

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
     and not public.is_estate_admin(old.estate_id) then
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

create or replace function public.claim_party(c public.ownership_claims)
returns jsonb language sql security definer stable set search_path = public as $$
  select jsonb_build_object('claim_id', c.id, 'heir_id', c.claimant_heir_id,
    'name', coalesce((select name from heirs where id = c.claimant_heir_id), c.claimant_name),
    'outside', c.claimant_heir_id is null)
$$;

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
revoke all on function public.guard_item_update(), public.claim_party(public.ownership_claims) from public, anon, authenticated;

drop index if exists public.ownership_claims_active_idx;
create unique index ownership_claims_active_idx on public.ownership_claims (item_id) where status in ('open', 'accepted');
alter table public.ownership_claims drop constraint if exists ownership_claims_kind_chk;
alter table public.ownership_claims drop column if exists kind;

do $$ begin
  if to_regprocedure('public.apply_function_grants()') is not null then perform public.apply_function_grants(); end if;
end $$;
notify pgrst, 'reload schema';
