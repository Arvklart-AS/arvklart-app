-- Tilbakerulling av 20261223120000_omstridt_eierskap.sql. Rull tilbake 20261224120000_ektefellens_rett.sql først
-- (den bruker tabellen i guard_item_update). Rull tilbake frontenden først: den leser tabellen
-- (en manglende tabell gir en feil i panelet «Eierskap» på gjenstandssiden).
-- ADVARSEL: tabellen og items.ownership_status fjernes, og med dem alle krav og avklaringer. Gjenstander som var
-- omstridt eller godtatt som «tilhører ikke boet», blir vanlige gjenstander igjen og kan fordeles. Loggen
-- (claim_added / claim_outcome_proposed / claim_confirmed / claim_withdrawn i estate_events) blir stående.
-- Ta ut en liste først:
--   select c.*, i.title from ownership_claims c join items i on i.id = c.item_id order by c.estate_id, c.created_at;
-- Forslag lagt frem i et bo med aktive krav, blir utdatert (avtrykket endres).
-- distribution_state og item_is_open er kopiert ordrett fra 20261222120000_tidligere_gaver.sql og
-- 20261221120000_testamenterte_gjenstander.sql.

drop trigger if exists guard_item_ownership on public.items;
drop trigger if exists guard_event_ownership on public.estate_events;
drop trigger if exists guard_heir_claims on public.heirs;
drop function if exists public.guard_item_ownership();
drop function if exists public.guard_event_ownership();
drop function if exists public.guard_heir_claims();
drop function if exists public.add_ownership_claim(uuid, uuid, text, text);
drop function if exists public.propose_claim_outcome(uuid, text, text);
drop function if exists public.confirm_claim_outcome(uuid);
drop function if exists public.withdraw_ownership_claim(uuid);
delete from public.client_functions where signature in
  ('public.add_ownership_claim(uuid, uuid, text, text)', 'public.propose_claim_outcome(uuid, text, text)',
   'public.confirm_claim_outcome(uuid)', 'public.withdraw_ownership_claim(uuid)');

create or replace function public.item_is_open(p_item uuid)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from items where id = p_item and coalesce(status, 'active') <> 'assigned'
    and bequest_heir_id is null and bequest_name is null)
$$;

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
  || case when exists (select 1 from prior_gifts g where g.estate_id = p_estate)
       then jsonb_build_object('prior_gifts', (select jsonb_agg(jsonb_build_object('id', g.id, 'heir_id', g.heir_id,
              'description', g.description, 'given_year', g.given_year, 'value_then', g.value_then, 'advance', g.advance,
              'note', g.note) order by g.id) from prior_gifts g where g.estate_id = p_estate))
       else '{}'::jsonb end
$$;
revoke all on function public.distribution_state(uuid) from public, anon, authenticated;

drop function if exists public.claim_party(public.ownership_claims);
drop table if exists public.ownership_claims;
alter table public.items drop constraint if exists items_ownership_status_chk;
alter table public.items drop column if exists ownership_status;
-- Raden i protected_columns blir stående (fjernes aldri i en vanlig migrering); den peker da på en kolonne som ikke
-- finnes, og apply_item_update_grants() hopper over den.

do $$ begin
  if to_regprocedure('public.apply_function_grants()') is not null then perform public.apply_function_grants(); end if;
end $$;

notify pgrst, 'reload schema';
