-- Tilbakerulling av 20261221120000_testamenterte_gjenstander.sql. Rull tilbake frontenden først: den leser kolonnene
-- (manglende kolonner gir bare tomme felt, men «Registrer testament» vil feile).
-- ADVARSEL: kolonnene fjernes, og med dem hvilke gjenstander som var testamentert og til hvem. Loggen (bequest_set /
-- bequest_cleared i estate_events) blir stående. Ta ut en liste først:
--   select id, estate_id, title, bequest_heir_id, bequest_name, bequest_note from items
--   where bequest_heir_id is not null or bequest_name is not null;
-- Forslag lagt frem mens en gjenstand var testamentert, blir utdatert (avtrykket endres).
-- item_is_open og distribution_state er kopiert ordrett fra 20261016_value_votes_and_wish_guard.sql og
-- 20261021_heir_assignment.sql.

drop trigger if exists guard_item_bequest on public.items;
drop trigger if exists guard_event_bequest on public.estate_events;
drop trigger if exists guard_heir_bequest on public.heirs;
drop function if exists public.guard_item_bequest();
drop function if exists public.guard_event_bequest();
drop function if exists public.guard_heir_bequest();
drop function if exists public.set_bequest(uuid, uuid, text, text);
delete from public.client_functions where signature = 'public.set_bequest(uuid, uuid, text, text)';

create or replace function public.item_is_open(p_item uuid)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from items where id = p_item and coalesce(status, 'active') <> 'assigned')
$$;

create or replace function public.distribution_state(p_estate uuid)
returns jsonb language sql security definer stable set search_path = public as $$
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'title', i.title, 'status', coalesce(i.status, 'active'),
        'assigned_heir_id', i.assigned_heir_id, 'agreed_value', i.agreed_value, 'disposition', i.disposition) order by i.id)
      from items i where i.estate_id = p_estate), '[]'::jsonb),
    'heirs', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'name', h.name, 'percentage', h.percentage,
        'must_approve', h.must_approve, 'receives_items', h.receives_items) order by h.id) from heirs h where h.estate_id = p_estate), '[]'::jsonb),
    'shares_confirmed', (select shares_confirmed from estates where id = p_estate),
    'split_mode', (select split_mode from estates where id = p_estate)
  )
$$;
revoke all on function public.distribution_state(uuid) from public, anon, authenticated;

drop function if exists public.item_is_bequeathed(uuid);
alter table public.items drop constraint if exists items_bequest_chk;
drop index if exists public.items_bequest_heir_idx;
alter table public.items drop column if exists bequest_heir_id, drop column if exists bequest_name, drop column if exists bequest_note;
-- Radene i protected_columns blir stående (beskytter ingenting når kolonnene ikke finnes; fjernes aldri i en migrering)
select public.apply_item_update_grants();
do $$ begin
  if to_regprocedure('public.apply_function_grants()') is not null then perform public.apply_function_grants(); end if;
end $$;

notify pgrst, 'reload schema';
