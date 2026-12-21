-- Tilbakerulling av 20261222120000_tidligere_gaver.sql. Rull tilbake frontenden først: den leser tabellen
-- (en manglende tabell gir en feil i panelet «Tidligere gaver» på «Bo og familie»).
-- ADVARSEL: tabellen fjernes, og med den alle registrerte tidligere gaver. Loggen (gift_added / gift_changed /
-- gift_removed i estate_events) blir stående. Ta ut en liste først:
--   select * from prior_gifts order by estate_id, heir_id;
-- Forslag lagt frem i et bo med gaver, blir utdatert (avtrykket endres).
-- distribution_state er kopiert ordrett fra 20261221120000_testamenterte_gjenstander.sql.

drop trigger if exists guard_heir_gifts on public.heirs;
drop function if exists public.guard_heir_gifts();
drop function if exists public.save_prior_gift(uuid, uuid, uuid, text, integer, numeric, text, text);
drop function if exists public.delete_prior_gift(uuid);
delete from public.client_functions where signature in
  ('public.save_prior_gift(uuid, uuid, uuid, text, integer, numeric, text, text)', 'public.delete_prior_gift(uuid)');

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

drop table if exists public.prior_gifts;

do $$ begin
  if to_regprocedure('public.apply_function_grants()') is not null then perform public.apply_function_grants(); end if;
end $$;

notify pgrst, 'reload schema';
