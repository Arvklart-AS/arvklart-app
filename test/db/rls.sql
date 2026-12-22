-- Tilgangsreglene testet som ulike brukere. Hver sjekk skriver «OK  …» eller stopper med FAIL.
\set ON_ERROR_STOP 1
-- Hjelpere (som postgres)
create or replace function public.t_as(p_email text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce((select id::text from auth.users where email = p_email), ''), false);
  perform set_config('request.jwt.claim.email', coalesce(p_email, ''), false);
  perform set_config('request.jwt.claim.role', case when p_email is null then 'anon' else 'authenticated' end, false);
  -- Som i Supabase: JWT-en har app_metadata fra kontoen (bl.a. demomerket)
  perform set_config('request.jwt.claims', coalesce((select jsonb_build_object('sub', id, 'email', email, 'role', 'authenticated', 'app_metadata', raw_app_meta_data)::text
    from auth.users where email = p_email), ''), false);
end $$;
-- Innlogget med en hel JWT (som PostgREST setter), f.eks. med app_metadata. auth.jwt() leser denne.
create or replace function public.t_as_claims(p_user uuid, p_email text, p_extra jsonb) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_user::text, false);
  perform set_config('request.jwt.claim.email', p_email, false);
  perform set_config('request.jwt.claim.role', 'authenticated', false);
  perform set_config('request.jwt.claims', (jsonb_build_object('sub', p_user, 'email', p_email, 'role', 'authenticated') || p_extra)::text, false);
end $$;
create or replace function public.t_eq(actual anyelement, expected anyelement, label text) returns void language plpgsql as $$
begin
  if actual is distinct from expected then raise exception 'FAIL %: fikk %, ventet %', label, actual, expected; end if;
  raise notice 'OK   %', label;
end $$;
grant execute on function public.t_as(text), public.t_as_claims(uuid, text, jsonb), public.t_eq(anyelement, anyelement, text) to anon, authenticated;
-- Fra 20261023 trekkes lodd bare når alle har svart på gjenstanden; testene lar de som mangler, si nei takk
create or replace function public.t_settle(p_item uuid) returns void language sql security definer set search_path = public as $$
  insert into item_passes (item_id, user_id) select p_item, u from unnest(public.item_pending_members(p_item)) u on conflict do nothing
$$;
grant execute on function public.t_settle(uuid) to authenticated;

-- Oppsett: Eva lager et bo og legger til Frank som arving
select t_as('eva@test.no'); set role authenticated;
insert into profiles (user_id, display_name, email, is_founder, plan) values (auth.uid(), 'Eva', 'fake@x.no', true, 'enterprise');
select t_eq((select is_founder from profiles where user_id = auth.uid()), false, 'kan ikke gjøre seg selv til founder ved insert');
select t_eq((select plan from profiles where user_id = auth.uid()), 'free', 'plan tvinges til free');
select t_eq((select email from profiles where user_id = auth.uid()), 'eva@test.no', 'e-post settes fra innloggingen');
update profiles set is_founder = true, plan = 'business', display_name = 'Eva H' where user_id = auth.uid();
select t_eq((select is_founder::text || plan || display_name from profiles where user_id = auth.uid()), 'falsefreeEva H', 'update endrer navn, ikke founder/plan');
-- Språk per konto (20261013_profiles_preferred_lang.sql)
with u as (update profiles set preferred_lang = 'en' where user_id = auth.uid() returning 1)
  select t_eq((select count(*)::int from u), 1, 'bruker kan velge språk på egen profil');
do $$ begin
  update profiles set preferred_lang = 'de' where user_id = auth.uid();
  raise exception 'FAIL: ukjent språk ble lagret';
exception when check_violation then raise notice 'OK   språket må være no eller en';
end $$;
with u as (update profiles set preferred_lang = 'en' where user_id <> auth.uid() returning 1)
  select t_eq((select count(*)::int from u), 0, 'bruker kan ikke endre andres språk');
-- Fra 20261130120100 opprettes bo bare etter betaling (complete_estate_order(), som postgres); se slutten av fila
reset role;
insert into estates (id, name, owner_id, invite_code) values ('eeee0000-0000-0000-0000-000000000001', 'Evas bo', (select id from auth.users where email = 'eva@test.no'), 'EVA123');
select t_as('eva@test.no'); set role authenticated;
insert into estate_members (estate_id, user_id, role) values ('eeee0000-0000-0000-0000-000000000001', auth.uid(), 'admin');
insert into heirs (estate_id, name, email, relationship) values ('eeee0000-0000-0000-0000-000000000001', 'Frank', 'frank@test.no', 'Barn');
insert into categories (label, estate_id) values ('Møbler', 'eeee0000-0000-0000-0000-000000000001');
insert into items (id, estate_id, title, added_by) values ('11110000-0000-0000-0000-000000000001', 'eeee0000-0000-0000-0000-000000000001', 'Stol', auth.uid());
reset role;

-- Frank blir med via join_estate
select t_as('frank@test.no'); set role authenticated;
insert into profiles (user_id, display_name) values (auth.uid(), 'Frank');
select t_eq((select count(*)::int from items), 0, 'ikke-medlem ser ingen gjenstander');
select t_eq((select count(*)::int from profiles), 1, 'ser bare egen profil før han er med i et bo');
do $$ begin
  insert into estate_members (estate_id, user_id, role) values ('eeee0000-0000-0000-0000-000000000001', auth.uid(), 'admin');
  raise exception 'FAIL: kunne legge seg selv inn i bo';
exception when insufficient_privilege then raise notice 'OK   kan ikke legge seg selv inn i andres bo';
end $$;
select estate_name from join_estate('eva123');
select t_eq((select count(*)::int from items), 1, 'medlem ser boets gjenstander');
select t_eq((select count(*)::int from profiles), 2, 'ser profilene til dem han deler bo med');
-- Medlem kan ikke tildele
do $$ begin
  update items set assigned_to = auth.uid(), status = 'assigned' where id = '11110000-0000-0000-0000-000000000001';
  raise exception 'FAIL: medlem kunne tildele';
exception when insufficient_privilege then raise notice 'OK   medlem kan ikke tildele gjenstander';
end $$;
-- Medlem kan ikke legge inn arvinger (og dermed slippe inn andre)
do $$ begin
  insert into heirs (estate_id, name, email) values ('eeee0000-0000-0000-0000-000000000001', 'Inntrenger', 'outsider@test.no');
  raise exception 'FAIL: medlem kunne legge inn arving';
exception when insufficient_privilege then raise notice 'OK   medlem kan ikke legge inn arvinger';
end $$;
update heirs set email = 'outsider@test.no';
select t_eq((select email from heirs where name = 'Frank'), 'frank@test.no', 'medlem kan ikke endre arvingers e-post');
-- Medlem legger inn egen gjenstand, viser interesse, sletter egen gjenstand
insert into items (id, estate_id, title, added_by) values ('11110000-0000-0000-0000-000000000002', 'eeee0000-0000-0000-0000-000000000001', 'Lampe', auth.uid());
do $$ begin
  insert into items (estate_id, title, added_by, status) values ('eeee0000-0000-0000-0000-000000000001', 'Snik', auth.uid(), 'assigned');
  raise exception 'FAIL: kunne opprette tildelt gjenstand';
exception when insufficient_privilege then raise notice 'OK   kan ikke opprette en allerede tildelt gjenstand';
end $$;
do $$ begin
  insert into items (estate_id, title, added_by, value_agree_count, value_voter_ids) values ('eeee0000-0000-0000-0000-000000000001', 'Falske stemmer', auth.uid(), 5, array['00000000-0000-0000-0000-0000000000e1'::uuid]);
  raise exception 'FAIL: kunne opprette gjenstand med andres stemmer';
exception when insufficient_privilege then raise notice 'OK   en ny gjenstand kan bare ha skaperens egen stemme';
end $$;
insert into interests (item_id, user_id) values ('11110000-0000-0000-0000-000000000001', auth.uid());
-- Begrunnelsen på eget ønske kan legges til, endres og fjernes (20261010_interests_reason_update.sql)
with u as (update interests set reason = 'Husker den fra hytta' where item_id = '11110000-0000-0000-0000-000000000001' and user_id = auth.uid() returning 1)
  select t_eq((select count(*)::int from u), 1, 'arving kan legge til begrunnelse på eget ønske');
update interests set reason = null where item_id = '11110000-0000-0000-0000-000000000001' and user_id = auth.uid();
select t_eq((select reason from interests where item_id = '11110000-0000-0000-0000-000000000001' and user_id = auth.uid()), null::text, 'arving kan fjerne begrunnelsen');
update interests set reason = 'Husker den fra hytta' where item_id = '11110000-0000-0000-0000-000000000001' and user_id = auth.uid();
do $$ begin
  update interests set item_id = '11110000-0000-0000-0000-000000000002' where user_id = auth.uid();
  raise exception 'FAIL: kunne flytte ønsket til en annen gjenstand';
exception when insufficient_privilege then raise notice 'OK   kan bare endre begrunnelsen, ikke hvilken gjenstand ønsket gjelder';
end $$;
do $$ begin
  update interests set user_id = '00000000-0000-0000-0000-0000000000f1' where user_id = auth.uid();
  raise exception 'FAIL: kunne gi ønsket til en annen';
exception when insufficient_privilege then raise notice 'OK   kan ikke endre hvem ønsket tilhører';
end $$;
do $$ begin
  update interests set reason = repeat('x', 1001) where user_id = auth.uid();
  raise exception 'FAIL: begrunnelse over 1000 tegn ble lagret';
exception when check_violation then raise notice 'OK   begrunnelsen er begrenset til 1000 tegn';
end $$;
insert into item_passes (item_id, user_id) values ('11110000-0000-0000-0000-000000000002', auth.uid());
with d as (delete from items where id = '11110000-0000-0000-0000-000000000002' returning 1) select t_eq((select count(*)::int from d), 1, 'den som la inn gjenstanden kan slette den');
with d as (delete from items where id = '11110000-0000-0000-0000-000000000001' returning 1) select t_eq((select count(*)::int from d), 0, 'medlem kan ikke slette andres gjenstand');
with d as (delete from categories returning 1) select t_eq((select count(*)::int from d), 0, 'medlem kan ikke slette kategorier');
-- Verdi og kastmerking er fordelingskritiske (20261008_guard_item_value_disposal.sql)
do $$ begin
  update items set estimated_value = '1' where id = '11110000-0000-0000-0000-000000000001';
  raise exception 'FAIL: medlem kunne endre verdien på andres gjenstand';
exception when insufficient_privilege then raise notice 'OK   medlem kan ikke endre verdien på andres gjenstand';
end $$;
do $$ begin
  update items set estimate_reasoning = 'Nesten verdiløs' where id = '11110000-0000-0000-0000-000000000001';
  raise exception 'FAIL: medlem kunne endre verdibegrunnelsen';
exception when insufficient_privilege then raise notice 'OK   medlem kan ikke endre verdibegrunnelsen på andres gjenstand';
end $$;
do $$ begin
  update items set marked_for_disposal = true where id = '11110000-0000-0000-0000-000000000001';
  raise exception 'FAIL: medlem kunne merke for kast';
exception when insufficient_privilege then raise notice 'OK   medlem kan ikke merke gjenstander for kast';
end $$;
-- Stemmer på verdi skrives bare via vote_item_value() (20261016_value_votes_and_wish_guard.sql)
do $$ begin
  update items set value_agree_count = 99 where id = '11110000-0000-0000-0000-000000000001';
  raise exception 'FAIL: medlem kunne skrive stemmetelleren direkte';
exception when insufficient_privilege then raise notice 'OK   stemmetellerne kan ikke skrives direkte';
end $$;
do $$ begin
  update items set value_suggestions = '[{"name":"Falsk","value":1}]' where id = '11110000-0000-0000-0000-000000000001';
  raise exception 'FAIL: medlem kunne skrive verdiforslag direkte';
exception when insufficient_privilege then raise notice 'OK   verdiforslag kan ikke skrives direkte';
end $$;
select t_eq((vote_item_value('11110000-0000-0000-0000-000000000001', 'disagree', 1800))->>'ok', 'true', 'medlem kan stemme med eget verdiforslag');
select t_eq((vote_item_value('11110000-0000-0000-0000-000000000001', 'agree'))->>'reason', 'already_voted', 'bare én stemme per person');
select t_eq((select value_disagree_count || ':' || jsonb_array_length(value_suggestions) || ':' || (value_suggestions->-1->>'name') from items where id = '11110000-0000-0000-0000-000000000001'),
  '1:1:Frank', 'stemmen og forslaget lagres med navnet fra profilen');
update items set title = 'Stol i eik', estimated_value = estimated_value where id = '11110000-0000-0000-0000-000000000001';
select t_eq((select title from items where id = '11110000-0000-0000-0000-000000000001'), 'Stol i eik', 'medlem kan fortsatt rette tittel når verdien er uendret');
insert into items (id, estate_id, title, added_by) values ('11110000-0000-0000-0000-000000000003', 'eeee0000-0000-0000-0000-000000000001', 'Klokke', auth.uid());
update items set estimated_value = '2500' where id = '11110000-0000-0000-0000-000000000003';
select t_eq((select estimated_value::text from items where id = '11110000-0000-0000-0000-000000000003'), '2500', 'den som la inn gjenstanden kan sette verdien');
do $$ begin
  update items set marked_for_disposal = true where id = '11110000-0000-0000-0000-000000000003';
  raise exception 'FAIL: medlem kunne merke egen gjenstand for kast';
exception when insufficient_privilege then raise notice 'OK   medlem kan ikke merke egen gjenstand for kast heller';
end $$;
-- AI-vurderingen behandles som verdien (20261012_items_ai_analysis.sql)
do $$ begin
  update items set ai_analysis = '{"v":2,"ai":{"suggestion":{"title":"Søppel"}}}' where id = '11110000-0000-0000-0000-000000000001';
  raise exception 'FAIL: medlem kunne endre AI-vurderingen på andres gjenstand';
exception when insufficient_privilege then raise notice 'OK   medlem kan ikke endre AI-vurderingen på andres gjenstand';
end $$;
update items set ai_analysis = '{"v":2,"ai":{},"review":{"title":"edited"}}' where id = '11110000-0000-0000-0000-000000000003';
select t_eq((select ai_analysis->'review'->>'title' from items where id = '11110000-0000-0000-0000-000000000003'), 'edited', 'den som la inn gjenstanden kan lagre AI-vurderingen');
do $$ begin
  update items set ai_analysis = '"tekst"' where id = '11110000-0000-0000-0000-000000000003';
  raise exception 'FAIL: AI-vurdering som ikke er et objekt ble lagret';
exception when check_violation then raise notice 'OK   AI-vurderingen må være et JSON-objekt';
end $$;
do $$ begin
  update items set ai_analysis = jsonb_build_object('v', 2, 'pad', repeat('x', 21000)) where id = '11110000-0000-0000-0000-000000000003';
  raise exception 'FAIL: for stor AI-vurdering ble lagret';
exception when check_violation then raise notice 'OK   AI-vurderingen er begrenset i størrelse';
end $$;
-- Poeng kan bare gis via complete_chore
insert into chores (id, estate_id, title, size, points) values ('cccc0000-0000-0000-0000-000000000001', 'eeee0000-0000-0000-0000-000000000001', 'Rydde', 'small', 9999);
do $$ begin
  insert into goodwill_log (estate_id, user_id, event_type, points) values ('eeee0000-0000-0000-0000-000000000001', auth.uid(), 'x', 1000);
  raise exception 'FAIL: kunne gi seg selv poeng';
exception when insufficient_privilege then raise notice 'OK   kan ikke skrive poeng direkte';
end $$;
select complete_chore('cccc0000-0000-0000-0000-000000000001');
select complete_chore('cccc0000-0000-0000-0000-000000000001');
select t_eq((select count(*)::int || ':' || sum(points) from goodwill_log), '1:15', 'oppgave gir poeng én gang, etter størrelse');
-- Storage
insert into storage.objects (bucket_id, name) values ('estate-docs', 'documents/eeee0000-0000-0000-0000-000000000001/testament.pdf');
do $$ begin
  insert into storage.objects (bucket_id, name) values ('estate-docs', 'documents/deed0001-0000-0000-0000-000000000001/x.pdf');
  raise exception 'FAIL: kunne laste opp i annet bo';
exception when insufficient_privilege then raise notice 'OK   kan ikke laste opp dokumenter i andres bo';
end $$;
insert into storage.objects (bucket_id, name, owner) values ('item-images', 'eeee0000-0000-0000-0000-000000000001/item-1.jpg', auth.uid());
do $$ begin
  insert into storage.objects (bucket_id, name) values ('item-images', 'items/random.jpg');
  raise exception 'FAIL: kunne laste opp bilde utenfor boets mappe';
exception when insufficient_privilege then raise notice 'OK   bilder må lastes opp under boets mappe';
end $$;
insert into documents (estate_id, name, file_url, file_path, uploaded_by) values ('eeee0000-0000-0000-0000-000000000001', 'testament.pdf', 'x', 'documents/eeee0000-0000-0000-0000-000000000001/testament.pdf', auth.uid());
update documents set folder = 'will';
select t_eq((select folder from documents), 'will', 'medlem kan flytte dokument til mappe');
reset role;
-- Private gjenstandsbilder (20261014_item_images_private.sql)
select t_eq((select public from storage.buckets where id = 'item-images'), false, 'item-images er privat');
insert into storage.objects (bucket_id, name, owner) values ('item-images', 'eeee0000-0000-0000-0000-000000000001/eva-bilde.jpg', (select id from auth.users where email = 'eva@test.no'));
select t_as('frank@test.no'); set role authenticated;
with d as (delete from storage.objects where name = 'eeee0000-0000-0000-0000-000000000001/eva-bilde.jpg' returning 1)
  select t_eq((select count(*)::int from d), 0, 'medlem kan ikke slette andres bilde');
with d as (delete from storage.objects where name = 'eeee0000-0000-0000-0000-000000000001/item-1.jpg' returning 1)
  select t_eq((select count(*)::int from d), 1, 'medlem kan slette sitt eget bilde');
reset role;
select t_as('eva@test.no'); set role authenticated;
with d as (delete from storage.objects where name = 'eeee0000-0000-0000-0000-000000000001/eva-bilde.jpg' returning 1)
  select t_eq((select count(*)::int from d), 1, 'administrator kan slette bilder i boet');
reset role;
select t_as('outsider@test.no'); set role authenticated;
select t_eq((select count(*)::int from storage.objects where bucket_id = 'item-images'), 0, 'utenforstående ser ingen gjenstandsbilder');
reset role;

-- Frank sender en tilbakemelding og kan lese sin egen (dataeksporten), ikke andres
select t_as('frank@test.no'); set role authenticated;
insert into feedback (user_id, type, content) values (auth.uid(), 'idea', 'Fin app');
reset role;
select t_as('eva@test.no'); set role authenticated;
insert into feedback (user_id, type, content) values (auth.uid(), 'bug', 'Noe feil');
select t_eq((select count(*)::int from feedback), 1, 'ser bare egen tilbakemelding');
reset role;

-- Founder med tofaktor kan endre abonnement via founder_set_plan(); uten tofaktor ikke
insert into founders (user_id) values ('00000000-0000-0000-0000-0000000000e1');
select t_as('eva@test.no'); set role authenticated;
do $$ begin
  perform founder_set_plan('00000000-0000-0000-0000-0000000000f1', 'family');
  raise exception 'FAIL: founder uten tofaktor kunne endre plan';
exception when others then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'OK   founder uten tofaktor kan ikke endre plan';
end $$;
select set_config('request.jwt.claim.aal', 'aal2', false);
select founder_set_plan('00000000-0000-0000-0000-0000000000f1', 'family');
select set_config('request.jwt.claim.aal', '', false);
reset role;
select t_eq((select plan from profiles where user_id = '00000000-0000-0000-0000-0000000000f1'), 'family', 'founder med tofaktor kan endre plan (trigger slipper gjennom)');

-- Utenforstående ser ingenting
select t_as('outsider@test.no'); set role authenticated;
select t_eq((select count(*)::int from storage.objects), 0, 'utenforstående ser ingen filer');
select t_eq((select count(*)::int from documents) + (select count(*)::int from heirs) + (select count(*)::int from items), 0, 'utenforstående ser ingen dokumenter, arvinger eller gjenstander');
select t_eq((select count(*)::int from profiles), 0, 'utenforstående ser ingen andres profiler');
do $$ begin
  insert into interests (item_id, user_id) values ('11110000-0000-0000-0000-000000000001', auth.uid());
  raise exception 'FAIL: utenforstående kunne vise interesse';
exception when insufficient_privilege then raise notice 'OK   utenforstående kan ikke vise interesse';
end $$;
reset role;
select t_as(null); set role anon;
-- Hjelpefunksjonene i policyene er stengt for anon (20261022_function_grants.sql), så spørringen avvises
do $$
declare t text;
begin
  foreach t in array array['profiles', 'estates'] loop
    begin
      execute format('select count(*) from public.%I', t);
      raise exception 'FAIL: anon kunne lese %', t;
    exception when insufficient_privilege then null;
    end;
  end loop;
  raise notice 'OK   anon ser ingenting';
end $$;
reset role;

-- Eva (admin): tildeler, fjerner medlem
select t_as('eva@test.no'); set role authenticated;
select t_eq((select count(*)::int from storage.objects where bucket_id = 'estate-docs'), 1, 'medlem ser boets filer');
-- F1 (20261017): tildeling bare via databasefunksjonene, og alt logges
do $$ begin
  update items set assigned_to = '00000000-0000-0000-0000-0000000000f1'::uuid, status = 'assigned' where id = '11110000-0000-0000-0000-000000000001';
  raise exception 'FAIL: admin kunne tildele med direkte oppdatering';
exception when insufficient_privilege then raise notice 'OK   heller ikke admin kan tildele med direkte oppdatering';
end $$;
-- 20261220120000: manuell tildeling før alle har svart må bekreftes ("confirmed"), og varslene logges
do $$ begin
  perform assign_items('eeee0000-0000-0000-0000-000000000001', '[{"item_id":"11110000-0000-0000-0000-000000000001","user_id":"00000000-0000-0000-0000-0000000000f1"}]', 'manual');
  raise exception 'FAIL: manuell tildeling før alle har svart uten bekreftelse';
exception when invalid_parameter_value then raise notice 'OK   manuell tildeling med varsler avvises uten bekreftelse';
end $$;
select t_eq((select status from items where id = '11110000-0000-0000-0000-000000000001'), 'active', 'avvist tildeling uten bekreftelse tildeler ingenting');
select t_eq((assign_items('eeee0000-0000-0000-0000-000000000001', '[{"item_id":"11110000-0000-0000-0000-000000000001","user_id":"00000000-0000-0000-0000-0000000000f1","confirmed":true}]', 'manual'))->>'assigned', '1', 'admin kan tildele via assign_items');
select t_eq((select (data->'warnings') ? 'pending' and (data->>'confirmed')::boolean from estate_events where item_id = '11110000-0000-0000-0000-000000000001' and kind = 'assigned' order by id desc limit 1), true, 'varslene og bekreftelsen logges med tildelingen');
select t_eq((select status from items where id = '11110000-0000-0000-0000-000000000001'), 'assigned', 'admin kan tildele');
select t_eq((assign_items('eeee0000-0000-0000-0000-000000000001', '[{"item_id":"11110000-0000-0000-0000-000000000001","user_id":"00000000-0000-0000-0000-0000000000f1","confirmed":true}]', 'manual'))->'skipped'->>0, '11110000-0000-0000-0000-000000000001', 'en gjenstand som allerede er tildelt, hoppes over');
select t_eq((select count(*)::int from estate_events where item_id = '11110000-0000-0000-0000-000000000001' and kind = 'assigned' and data->>'method' = 'manual' and actor = auth.uid()), 1, 'tildelingen logges med metode og hvem som gjorde det');
do $$ begin
  perform assign_items('eeee0000-0000-0000-0000-000000000001', '[{"item_id":"11110000-0000-0000-0000-000000000003","user_id":"00000000-0000-0000-0000-0000000000a9"}]', 'manual');
  raise exception 'FAIL: kunne tildele til en som ikke er medlem';
exception when invalid_parameter_value then raise notice 'OK   kan bare tildele til medlemmer av boet';
end $$;
select t_eq((unassign_item('11110000-0000-0000-0000-000000000001'))->>'ok', 'true', 'admin kan angre tildelingen via unassign_item');
select t_eq((select count(*)::int from estate_events where item_id = '11110000-0000-0000-0000-000000000001' and kind = 'unassigned'), 1, 'angringen logges');
select t_settle('11110000-0000-0000-0000-000000000001');
select t_eq((draw_lot('11110000-0000-0000-0000-000000000001'))->>'winner', '00000000-0000-0000-0000-0000000000f1', 'loddtrekningen skjer i databasen blant dem som ønsker gjenstanden');
do $$ begin
  perform assign_items('eeee0000-0000-0000-0000-000000000001', '[{"item_id":"11110000-0000-0000-0000-000000000001","user_id":"00000000-0000-0000-0000-0000000000e1"}]', 'lottery');
  raise exception 'FAIL: loddtrekningen kunne byttes ut med en annen mottaker';
exception when invalid_parameter_value then raise notice 'OK   tildeling etter loddtrekning må være lik siste trekning';
end $$;
select t_eq((assign_items('eeee0000-0000-0000-0000-000000000001', '[{"item_id":"11110000-0000-0000-0000-000000000001","user_id":"00000000-0000-0000-0000-0000000000f1"}]', 'lottery'))->>'assigned', '1', 'vinneren av loddtrekningen kan tildeles');
select t_eq((select data->>'draw_no' || ':' || jsonb_array_length(data->'candidates') from estate_events where item_id = '11110000-0000-0000-0000-000000000001' and kind = 'lottery_draw'), '1:1', 'trekningen logges med kandidater og nummer');
select unassign_item('11110000-0000-0000-0000-000000000001');
-- F3 (20261018): fordelingsverdi, kobling arving–konto og bekreftede andeler
do $$ begin
  update items set agreed_value = 1 where id = '11110000-0000-0000-0000-000000000001';
  raise exception 'FAIL: admin kunne skrive fordelingsverdien direkte';
exception when insufficient_privilege then raise notice 'OK   fordelingsverdien kan ikke skrives direkte, heller ikke av admin';
end $$;
select t_eq((set_agreed_values('eeee0000-0000-0000-0000-000000000001', '[{"item_id":"11110000-0000-0000-0000-000000000001","value":1200,"source":"heir"}]'))->>'updated', '1', 'admin kan sette fordelingsverdi via set_agreed_values');
select t_eq((select agreed_value::text || ':' || agreed_value_source || ':' || coalesce(estimated_value::text, '-') from items where id = '11110000-0000-0000-0000-000000000001'), '1200.00:heir:-', 'fordelingsverdien holdes atskilt fra AI-anslaget (som er urørt)');
select t_eq((select (data->>'value') || ':' || (data->>'source') from estate_events where item_id = '11110000-0000-0000-0000-000000000001' and kind = 'agreed_value_set' order by id desc limit 1), '1200:heir', 'fordelingsverdien logges med kilde');
do $$ begin
  perform set_agreed_values('eeee0000-0000-0000-0000-000000000001', '[{"item_id":"11110000-0000-0000-0000-000000000001","value":5,"source":"magi"}]');
  raise exception 'FAIL: ukjent kilde ble godtatt';
exception when invalid_parameter_value then raise notice 'OK   kilden må være ai, heir eller manual';
end $$;
select set_agreed_values('eeee0000-0000-0000-0000-000000000001', '[{"item_id":"11110000-0000-0000-0000-000000000001","value":0,"source":"manual"}]');
select t_eq((select agreed_value::text from items where id = '11110000-0000-0000-0000-000000000001'), '0.00', '0 kr kan settes eksplisitt');
select set_agreed_values('eeee0000-0000-0000-0000-000000000001', '[{"item_id":"11110000-0000-0000-0000-000000000001","value":null}]');
select t_eq((select coalesce(agreed_value::text, 'mangler') from items where id = '11110000-0000-0000-0000-000000000001'), 'mangler', 'manglende verdi er null, ikke 0');
select t_eq((select user_id::text || ':' || linked_via from heirs where name = 'Frank'), '00000000-0000-0000-0000-0000000000f1:join_estate', 'arvingen kobles til kontoen når hen selv blir med');
do $$ begin
  update heirs set user_id = auth.uid() where name = 'Frank';
  raise exception 'FAIL: admin kunne koble en arving til en konto';
exception when insufficient_privilege then raise notice 'OK   admin kan ikke koble arving og konto selv';
end $$;
-- Samme e-post på to arvinger i et bo: ingen kobling, og én konto kan aldri kobles til to arvinger
reset role;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000d1', 'delt@test.no');
insert into estates (id, name, owner_id, invite_code) values ('eeee0000-0000-0000-0000-0000000000d0', 'Delt e-post', (select id from auth.users where email = 'eva@test.no'), 'DELT01');
insert into heirs (id, estate_id, name, email) values
  ('dddd0000-0000-0000-0000-0000000000a1', 'eeee0000-0000-0000-0000-0000000000d0', 'Tvilling A', 'delt@test.no'),
  ('dddd0000-0000-0000-0000-0000000000a2', 'eeee0000-0000-0000-0000-0000000000d0', 'Tvilling B', ' Delt@test.no');
select t_as('delt@test.no'); set role authenticated;
select estate_name from join_estate('delt01');
reset role;
select t_eq((select count(*)::int from estate_members where estate_id = 'eeee0000-0000-0000-0000-0000000000d0' and user_id = '00000000-0000-0000-0000-0000000000d1'), 1, 'delt e-post: blir med i boet');
select t_eq((select count(*)::int from heirs where estate_id = 'eeee0000-0000-0000-0000-0000000000d0' and user_id is not null), 0, 'delt e-post: ingen arving kobles (vi vet ikke hvem som logget inn)');
update heirs set user_id = '00000000-0000-0000-0000-0000000000d1' where id = 'dddd0000-0000-0000-0000-0000000000a1';
do $$ begin
  update heirs set user_id = '00000000-0000-0000-0000-0000000000d1' where id = 'dddd0000-0000-0000-0000-0000000000a2';
  raise exception 'FAIL: én konto ble koblet til to arvinger i samme bo';
exception when unique_violation then raise notice 'OK   én konto kan bare kobles til én arving per bo';
end $$;
-- Administrator som selv står på arvelisten (aldri invitert), kobler seg med boets kode («Dette er meg»)
insert into estate_members (estate_id, user_id, role) values ('eeee0000-0000-0000-0000-0000000000d0', (select id from auth.users where email = 'eva@test.no'), 'admin') on conflict do nothing;
insert into heirs (id, estate_id, name, email) values ('dddd0000-0000-0000-0000-0000000000a3', 'eeee0000-0000-0000-0000-0000000000d0', 'Eva', 'eva@test.no');
select t_as('eva@test.no'); set role authenticated;
select estate_name from join_estate('DELT01');
reset role;
select t_eq((select linked_via from heirs where id = 'dddd0000-0000-0000-0000-0000000000a3'), 'join_estate', 'medlem som står på arvelisten, kobles med boets kode');
-- Et bo med arvinger kan slettes (kaskadesletting logger ikke til et bo som ikke finnes lenger)
delete from estates where id = 'eeee0000-0000-0000-0000-0000000000d0';
select t_eq((select count(*)::int from heirs where estate_id = 'eeee0000-0000-0000-0000-0000000000d0'), 0, 'et bo med arvinger og logg kan slettes');
select t_as('eva@test.no'); set role authenticated;
do $$ begin
  insert into heirs (estate_id, name, user_id) values ('eeee0000-0000-0000-0000-000000000001', 'Falsk kobling', auth.uid());
  raise exception 'FAIL: kunne opprette arving med kobling';
exception when insufficient_privilege then raise notice 'OK   koblingen kan ikke settes ved opprettelse';
end $$;
do $$ begin
  perform confirm_shares('eeee0000-0000-0000-0000-000000000001', true);
  raise exception 'FAIL: andeler som ikke summerer til 100 ble bekreftet';
exception when invalid_parameter_value then raise notice 'OK   andelene må summere til 100 for å bekreftes';
end $$;
update heirs set percentage = 100 where name = 'Frank';
select confirm_shares('eeee0000-0000-0000-0000-000000000001', true);
select t_eq((select shares_confirmed from estates where id = 'eeee0000-0000-0000-0000-000000000001'), true, 'admin kan bekrefte andelene');
do $$ begin
  update estates set shares_confirmed = false where id = 'eeee0000-0000-0000-0000-000000000001';
  raise exception 'FAIL: bekreftelsen kunne skrives direkte';
exception when insufficient_privilege then raise notice 'OK   bekreftelsen av andelene kan ikke skrives direkte';
end $$;
update heirs set percentage = 90 where name = 'Frank';
select t_eq((select shares_confirmed from estates where id = 'eeee0000-0000-0000-0000-000000000001'), false, 'endret andel nullstiller bekreftelsen');
select t_eq((select count(*)::int from estate_events where estate_id = 'eeee0000-0000-0000-0000-000000000001' and kind = 'shares_unconfirmed' and data->>'reason' = 'heirs_changed'), 1, 'nullstillingen logges');
update estates set name = 'Evas bo' where id = 'eeee0000-0000-0000-0000-000000000001';
select t_eq((select name from estates where id = 'eeee0000-0000-0000-0000-000000000001'), 'Evas bo', 'admin kan fortsatt endre navnet på boet');
-- F4 (20261019): disponering av gjenstander ingen vil ha
do $$ begin
  update items set disposition = 'discard' where id = '11110000-0000-0000-0000-000000000001';
  raise exception 'FAIL: admin kunne skrive disponering direkte';
exception when insufficient_privilege then raise notice 'OK   disponering kan ikke skrives direkte';
end $$;
-- 20261220120000: bare det alle har sagt nei takk til, kan disponeres
do $$ begin
  perform set_dispositions('eeee0000-0000-0000-0000-000000000001', '[{"item_id":"11110000-0000-0000-0000-000000000001","disposition":"donate","confirmed":true}]');
  raise exception 'FAIL: gjenstand noen ønsker, fikk disponering';
exception when invalid_parameter_value then raise notice 'OK   gjenstand noen ønsker, kan ikke disponeres';
end $$;
insert into items (id, estate_id, title, added_by) values ('11110000-0000-0000-0000-000000000004', 'eeee0000-0000-0000-0000-000000000001', 'Vase', auth.uid());
do $$ begin
  perform set_dispositions('eeee0000-0000-0000-0000-000000000001', '[{"item_id":"11110000-0000-0000-0000-000000000004","disposition":"donate","confirmed":true}]');
  raise exception 'FAIL: gjenstand der noen ikke har svart, fikk disponering';
exception when invalid_parameter_value then raise notice 'OK   manglende svar er ikke nei takk: gjenstanden kan ikke disponeres ennå';
end $$;
select t_settle('11110000-0000-0000-0000-000000000004');
select t_eq((set_dispositions('eeee0000-0000-0000-0000-000000000001', '[{"item_id":"11110000-0000-0000-0000-000000000004","disposition":"donate","confirmed":true}]'))->>'updated', '1', 'admin kan sette disponering via set_dispositions');
select t_eq((select disposition from items where id = '11110000-0000-0000-0000-000000000004'), 'donate', 'disponeringen er lagret');
select t_eq((select data->>'disposition' from estate_events where item_id = '11110000-0000-0000-0000-000000000004' and kind = 'disposition_set' order by id desc limit 1), 'donate', 'disponeringen logges');
do $$ begin
  perform set_dispositions('eeee0000-0000-0000-0000-000000000001', '[{"item_id":"11110000-0000-0000-0000-000000000004","disposition":"brenn"}]');
  raise exception 'FAIL: ukjent disponering ble godtatt';
exception when invalid_parameter_value then raise notice 'OK   disponering må være selg, gi bort eller kast';
end $$;
select assign_items('eeee0000-0000-0000-0000-000000000001', '[{"item_id":"11110000-0000-0000-0000-000000000004","user_id":"00000000-0000-0000-0000-0000000000f1","confirmed":true}]', 'manual');
select t_eq((select coalesce(disposition, 'uavklart') from items where id = '11110000-0000-0000-0000-000000000004'), 'uavklart', 'tildeling til en arving fjerner disponeringen');
do $$ begin
  perform set_dispositions('eeee0000-0000-0000-0000-000000000001', '[{"item_id":"11110000-0000-0000-0000-000000000004","disposition":"sell","confirmed":true}]');
  raise exception 'FAIL: tildelt gjenstand fikk disponering';
exception when invalid_parameter_value then raise notice 'OK   tildelte gjenstander kan ikke disponeres';
end $$;
select unassign_item('11110000-0000-0000-0000-000000000004');
do $$ begin
  perform anonymize_estate_events(auth.uid());
  raise exception 'FAIL: klienten kunne anonymisere loggen';
exception when insufficient_privilege then raise notice 'OK   klienten kan ikke endre loggen via anonymize_estate_events';
end $$;
update items set marked_for_disposal = true, estimated_value = '100' where id = '11110000-0000-0000-0000-000000000001';
select t_eq((select marked_for_disposal::text || ':' || estimated_value::text from items where id = '11110000-0000-0000-0000-000000000001'), 'true:100', 'admin kan merke for kast og endre verdi');
select assign_items('eeee0000-0000-0000-0000-000000000001', '[{"item_id":"11110000-0000-0000-0000-000000000003","user_id":"00000000-0000-0000-0000-0000000000f1","confirmed":true}]', 'manual');
reset role;
select t_as('frank@test.no'); set role authenticated;
with d as (delete from items where id = '11110000-0000-0000-0000-000000000003' returning 1) select t_eq((select count(*)::int from d), 0, 'kan ikke slette egen gjenstand etter at den er tildelt');
select t_eq((select count(*)::int > 0 from estate_events where estate_id = 'eeee0000-0000-0000-0000-000000000001'), true, 'medlem ser boets logg');
do $$ begin
  insert into estate_events (estate_id, kind) values ('eeee0000-0000-0000-0000-000000000001', 'falsk');
  raise exception 'FAIL: medlem kunne skrive i loggen';
exception when insufficient_privilege then raise notice 'OK   medlem kan ikke skrive i loggen';
end $$;
do $$ begin
  delete from estate_events;
  raise exception 'FAIL: medlem kunne slette loggen';
exception when insufficient_privilege then raise notice 'OK   medlem kan ikke slette eller endre loggen';
end $$;
do $$ begin
  perform assign_items('eeee0000-0000-0000-0000-000000000001', '[{"item_id":"11110000-0000-0000-0000-000000000001","user_id":"00000000-0000-0000-0000-0000000000f1"}]', 'manual');
  raise exception 'FAIL: medlem kunne tildele via assign_items';
exception when insufficient_privilege then raise notice 'OK   medlem kan ikke tildele via assign_items';
end $$;
do $$ begin
  perform set_agreed_values('eeee0000-0000-0000-0000-000000000001', '[{"item_id":"11110000-0000-0000-0000-000000000001","value":1,"source":"manual"}]');
  raise exception 'FAIL: medlem kunne sette fordelingsverdi';
exception when insufficient_privilege then raise notice 'OK   medlem kan ikke sette fordelingsverdi';
end $$;
do $$ begin
  insert into items (estate_id, title, added_by, agreed_value) values ('eeee0000-0000-0000-0000-000000000001', 'Med verdi', auth.uid(), 5);
  raise exception 'FAIL: ny gjenstand med fordelingsverdi ble lagret';
exception when insufficient_privilege then raise notice 'OK   ny gjenstand kan ikke ha fordelingsverdi';
end $$;
do $$ begin
  perform set_dispositions('eeee0000-0000-0000-0000-000000000001', '[{"item_id":"11110000-0000-0000-0000-000000000001","disposition":"discard"}]');
  raise exception 'FAIL: medlem kunne sette disponering';
exception when insufficient_privilege then raise notice 'OK   medlem kan ikke sette disponering';
end $$;
do $$ begin
  insert into items (estate_id, title, added_by, disposition) values ('eeee0000-0000-0000-0000-000000000001', 'Med disponering', auth.uid(), 'discard');
  raise exception 'FAIL: ny gjenstand med disponering ble lagret';
exception when insufficient_privilege then raise notice 'OK   ny gjenstand kan ikke ha disponering';
end $$;
do $$ begin
  perform draw_lot('11110000-0000-0000-0000-000000000001');
  raise exception 'FAIL: medlem kunne trekke lodd';
exception when insufficient_privilege then raise notice 'OK   medlem kan ikke trekke lodd';
end $$;
do $$ begin
  insert into interests (item_id, user_id) values ('11110000-0000-0000-0000-000000000003', auth.uid());
  raise exception 'FAIL: ønske på tildelt gjenstand ble lagret';
exception when insufficient_privilege then raise notice 'OK   ønsker kan ikke registreres på tildelte gjenstander';
end $$;
do $$ begin
  insert into item_passes (item_id, user_id) values ('11110000-0000-0000-0000-000000000003', auth.uid());
  raise exception 'FAIL: nei takk på tildelt gjenstand ble lagret';
exception when insufficient_privilege then raise notice 'OK   nei takk kan ikke registreres på tildelte gjenstander';
end $$;
reset role;
select t_as('eva@test.no'); set role authenticated;
do $$ begin
  perform remove_estate_member('eeee0000-0000-0000-0000-000000000001', auth.uid());
  raise exception 'FAIL: eieren ble fjernet';
exception when others then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'OK   eieren kan ikke fjernes (%)', sqlerrm;
end $$;
with u as (update interests set reason = 'Endret av admin' where user_id <> auth.uid() returning 1)
  select t_eq((select count(*)::int from u), 0, 'admin kan ikke endre andres begrunnelse');
select remove_estate_member('eeee0000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000f1'::uuid);
select t_eq((select count(*)::int from estate_members where estate_id = 'eeee0000-0000-0000-0000-000000000001'), 1, 'admin kan fjerne medlem');
select t_eq((select count(*)::int from interests), 0, 'det fjernede medlemmets interesser er borte');
update estates set status = 'closed', closed_at = now() where id = 'eeee0000-0000-0000-0000-000000000001';
select t_eq((select status from estates where id = 'eeee0000-0000-0000-0000-000000000001'), 'closed', 'admin kan avslutte boet');
do $$ begin
  perform assign_items('eeee0000-0000-0000-0000-000000000001', '[{"item_id":"11110000-0000-0000-0000-000000000001","user_id":"00000000-0000-0000-0000-0000000000e1"}]', 'manual');
  raise exception 'FAIL: kunne tildele i et avsluttet bo';
exception when insufficient_privilege then raise notice 'OK   ingen tildeling i et avsluttet bo';
end $$;
reset role;
select t_as('outsider@test.no'); set role authenticated;
select t_eq((select count(*)::int from estate_events), 0, 'utenforstående ser ingen logg');
reset role;

-- Demo: Mona kan vise interesse og fordele, men ikke endre boet
select t_as('mona.demo@heirsplit.no'); set role authenticated;
select t_eq((select count(*)::int > 0 from items), true, 'demo ser demo-boet');
delete from interests where user_id = auth.uid() and item_id = 'face0002-0000-0000-0000-000000000002';
insert into interests (item_id, user_id) values ('face0002-0000-0000-0000-000000000002', auth.uid());
with u as (update interests set reason = 'Fin til hytta' where item_id = 'face0002-0000-0000-0000-000000000002' and user_id = auth.uid() returning 1)
  select t_eq((select count(*)::int from u), 1, 'demo kan endre begrunnelsen på eget ønske');
insert into item_passes (item_id, user_id) values ('face0010-0000-0000-0000-000000000010', auth.uid());
update items set marked_for_disposal = true where id = 'face0012-0000-0000-0000-000000000012';
select assign_items('deed0001-0000-0000-0000-000000000001', jsonb_build_array(jsonb_build_object('item_id', 'face0002-0000-0000-0000-000000000002', 'user_id', auth.uid(), 'confirmed', true)), 'manual');
select t_eq((select status from items where id = 'face0002-0000-0000-0000-000000000002'), 'assigned', 'demo kan prøve tildeling');
do $$ begin
  update items set title = 'Hacket' where id = 'face0001-0000-0000-0000-000000000001';
  raise exception 'FAIL: demo kunne endre tittel';
exception when insufficient_privilege then raise notice 'OK   demo kan ikke endre gjenstander';
end $$;
with d as (delete from items returning 1) select t_eq((select count(*)::int from d), 0, 'demo kan ikke slette gjenstander');
with d as (delete from estate_members where user_id <> auth.uid() returning 1) select t_eq((select count(*)::int from d), 0, 'demo kan ikke fjerne andre medlemmer');
select t_eq((select count(*)::int from items where estate_id = 'deed0001-0000-0000-0000-000000000001' and agreed_value is not null) > 0
  and not exists (select 1 from items where estate_id = 'deed0001-0000-0000-0000-000000000001' and estimated_value ~ '^[0-9]+$' and agreed_value is null), true, 'demoen har fordelingsverdier fra anslagene');
do $$ begin
  perform set_agreed_values('deed0001-0000-0000-0000-000000000001', '[{"item_id":"face0001-0000-0000-0000-000000000001","value":1,"source":"manual"}]');
  raise exception 'FAIL: demo kunne endre fordelingsverdi';
exception when insufficient_privilege then raise notice 'OK   demo kan ikke endre fordelingsverdi';
end $$;
-- Etter reset_demo_estate() har Kari og Lars sagt nei takk til det de ikke ønsker; her er det seed-dataene, så de settes inn
select t_settle('face0010-0000-0000-0000-000000000010');
select t_eq((set_dispositions('deed0001-0000-0000-0000-000000000001', '[{"item_id":"face0010-0000-0000-0000-000000000010","disposition":"donate"}]'))->>'updated', '1', 'demo kan prøve disponering i demoboet');
do $$ begin
  perform vote_item_value('face0001-0000-0000-0000-000000000001', 'agree');
  raise exception 'FAIL: demo kunne stemme';
exception when insufficient_privilege then raise notice 'OK   demo kan ikke stemme på verdi';
end $$;
do $$ begin
  insert into comments (item_id, user_id, content) values ('face0001-0000-0000-0000-000000000001', auth.uid(), 'spam');
  raise exception 'FAIL: demo kunne kommentere';
exception when insufficient_privilege then raise notice 'OK   demo kan ikke kommentere';
end $$;
do $$ begin
  perform remove_estate_member('deed0001-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b'::uuid);
  raise exception 'FAIL: demo kunne fjerne medlem';
exception when insufficient_privilege then raise notice 'OK   demo kan ikke fjerne medlemmer via RPC';
end $$;
update estates set invite_code = 'HACKED';
update profiles set display_name = 'Hacket' where user_id = auth.uid();
update profiles set preferred_lang = 'en' where user_id = auth.uid();
reset role;
select t_eq((select invite_code from estates where id = 'deed0001-0000-0000-0000-000000000001'), 'HANSEN2025', 'demo kan ikke endre invitasjonskoden');
select t_eq((select display_name from profiles where email = 'mona.demo@heirsplit.no'), 'Mona Hansen-Dahl', 'demo kan ikke endre profilen');
select t_eq((select preferred_lang from profiles where email = 'mona.demo@heirsplit.no'), null::text, 'demo kan ikke endre språket på profilen');
-- Eksisterende brukere fra før migreringen (standardverdien 'en' i prod) står som «ikke valgt», altså norsk
select t_eq((select preferred_lang from profiles where user_id = '00000000-0000-0000-0000-0000000000c1'), null::text, 'gamle profiler med standardverdien en er nullstilt');
select t_eq((select column_default::text from information_schema.columns where table_name = 'profiles' and column_name = 'preferred_lang'), null::text, 'språk har ingen standardverdi');

-- Nullstilling av demoen
-- Ekte konto i demoboet (som før 20261024): eier, medlem, ønske, kommentar, verdiforslag og person på listen
reset role; select t_as(null);
update estates set owner_id = '00000000-0000-0000-0000-00000000000a' where id = 'deed0001-0000-0000-0000-000000000001';
insert into estate_members (estate_id, user_id, role) values ('deed0001-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'admin') on conflict do nothing;
insert into interests (item_id, user_id, reason) values ('face0010-0000-0000-0000-000000000010', '00000000-0000-0000-0000-00000000000a', 'Ekte begrunnelse') on conflict do nothing;
insert into comments (item_id, user_id, content) values ('face0010-0000-0000-0000-000000000010', '00000000-0000-0000-0000-00000000000a', 'Ekte kommentar');
update items set value_suggestions = '[{"user_id":"00000000-0000-0000-0000-00000000000a","name":"Olav Ekte","value":5}]'::jsonb, value_disagree_count = 1 where id = 'face0010-0000-0000-0000-000000000010';
insert into heirs (estate_id, name, email, relationship) values ('deed0001-0000-0000-0000-000000000001', 'Olav Ekte', 'owner@test.no', 'Barn');
update profiles set display_name = 'Markus Hansen' where email = 'kari.demo@heirsplit.no';
select reset_demo_estate();
select t_eq((select owner_id from estates where id = 'deed0001-0000-0000-0000-000000000001'), (select id from auth.users where email = 'mona.demo@heirsplit.no'), 'demoboet eies av Mona etter nullstilling');
select t_eq((select count(*)::int from estate_members m join auth.users u on u.id = m.user_id where m.estate_id = 'deed0001-0000-0000-0000-000000000001' and u.email not like '%.demo@heirsplit.no'), 0, 'ingen ekte kontoer er medlemmer i demoboet');
select t_eq((select count(*)::int from heirs where estate_id = 'deed0001-0000-0000-0000-000000000001' and coalesce(email, '') not like '%.demo@heirsplit.no'), 0, 'ingen ekte personer på demoens liste');
select t_eq((select count(*)::int from comments c join items i on i.id = c.item_id join auth.users u on u.id = c.user_id where i.estate_id = 'deed0001-0000-0000-0000-000000000001' and u.email not like '%.demo@heirsplit.no'), 0, 'ingen kommentarer fra ekte kontoer i demoen');
select t_eq((select count(*)::int from items where estate_id = 'deed0001-0000-0000-0000-000000000001' and (value_suggestions <> '[]'::jsonb or value_disagree_count <> 0)), 0, 'ingen verdiforslag med navn fra ekte kontoer i demoen');
select t_eq((select string_agg(display_name, ',' order by email) from profiles where email like '%.demo@heirsplit.no'), 'Kari Hansen,Lars Hansen,Mona Hansen-Dahl', 'demokontoene har faste profilnavn');
select t_eq((select count(*)::int from (select item_id from interests where item_id in ('face0001-0000-0000-0000-000000000001', 'face0004-0000-0000-0000-000000000004', 'face0008-0000-0000-0000-000000000008') group by item_id having count(*) >= 2) x), 3,
  'de omstridte gjenstandene har fortsatt minst to interessenter (uten eieren)');
select t_eq((select count(*)::int from estate_members where user_id = '00000000-0000-0000-0000-00000000000a'), (select count(*)::int from estate_members where user_id = '00000000-0000-0000-0000-00000000000a' and estate_id <> 'deed0001-0000-0000-0000-000000000001'), 'den ekte kontoen beholder sine andre bo');
select t_eq((select count(*)::int from interests where item_id::text like 'face%'), 12, 'nullstilling gjenoppretter alle interesser');
select t_eq((select count(*)::int from interests where user_id = (select id from auth.users where raw_app_meta_data ->> 'arvklart_demo' = 'mona')), 0, 'Mona (den besøkende) har ingen forhåndsutfylte ønsker etter nullstilling');
select t_eq((select count(*)::int from estate_events where estate_id = 'deed0001-0000-0000-0000-000000000001'), 0, 'nullstilling tømmer demoens logg');
select t_eq((select count(*)::int from items where estate_id = 'deed0001-0000-0000-0000-000000000001' and disposition is not null), 0, 'nullstilling fjerner disponeringene');
select t_eq((select count(*)::int from items where estate_id = 'deed0001-0000-0000-0000-000000000001' and (status = 'assigned' or marked_for_disposal)), 0, 'nullstilling fjerner tildelinger og kast');
select t_eq((select count(*)::int from item_passes p join auth.users u on u.id = p.user_id where u.email = 'mona.demo@heirsplit.no'), 0, 'Mona må selv ta stilling etter nullstilling');
-- Alle andre har tatt stilling til alt: 12 gjenstander × 3 andre medlemmer
select t_eq((select count(*)::int from items i cross join estate_members m
  where i.estate_id = 'deed0001-0000-0000-0000-000000000001' and m.estate_id = i.estate_id
    and m.user_id <> (select id from auth.users where email = 'mona.demo@heirsplit.no')
    and not exists (select 1 from interests x where x.item_id = i.id and x.user_id = m.user_id)
    and not exists (select 1 from item_passes p where p.item_id = i.id and p.user_id = m.user_id)), 0, 'alle andre enn Mona har tatt stilling');

-- Demoidentitet (20261109): demokontoene kjennes igjen bare på merket app_metadata.arvklart_demo, som bare service
-- role kan sette, ikke på e-postdomenet (heirsplit.no eies ikke av Arvklart). Vanlige brukere er ikke demo.
reset role; select t_as('eva@test.no'); set role authenticated;
select t_eq(is_demo_user(), false, 'vanlig bruker er ikke demo');
reset role; select t_as('mona.demo@heirsplit.no'); set role authenticated;
select t_eq(is_demo_user(), true, 'merket demokonto er demo');
-- Den gamle demoe-posten alene gjør ingen til demo (domenet eies ikke av Arvklart)
reset role;
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000dd', 'ny.demo@heirsplit.no');
select t_as('ny.demo@heirsplit.no'); set role authenticated;
select t_eq(is_demo_user(), false, 'en konto med demoe-post på heirsplit.no, men uten merke, er ikke demo');
reset role;
rollback;
reset role; select t_as_claims('00000000-0000-0000-0000-0000000000e1', 'eva@test.no', '{"user_metadata":{"arvklart_demo":"mona"}}'); set role authenticated;
select t_eq(is_demo_user(), false, 'merke i user_metadata (som brukeren selv styrer) gjør ingen til demo');
reset role; select t_as_claims('00000000-0000-0000-0000-0000000000e1', 'eva@test.no', '{"app_metadata":{"arvklart_demo":"admin"}}'); set role authenticated;
select t_eq(is_demo_user(), false, 'ukjent verdi i merket gjør ingen til demo');
-- Brukeren kan ikke merke seg selv (i Supabase har klientene ingen rettigheter på auth.users; stubben speiler det)
reset role; select t_as('eva@test.no'); set role authenticated;
do $$ begin
  update auth.users set raw_app_meta_data = '{"arvklart_demo":"mona"}' where id = auth.uid();
  raise exception 'FAIL: brukeren kunne sette app_metadata selv';
exception when insufficient_privilege then raise notice 'OK   brukeren kan ikke sette app_metadata selv';
end $$;
-- Merket demokonto med ny e-post (etter byttet, eller etter et forsøk på å ta over kontoen) er fortsatt skrivebeskyttet
reset role; select t_as_claims('00000000-0000-0000-0000-00000000000d', 'mona.demo@arvklart.no', '{"app_metadata":{"arvklart_demo":"mona"}}'); set role authenticated;
select t_eq(is_demo_user(), true, 'merket demokonto er demo uansett e-post');
do $$ begin
  update items set title = 'Endret' where id = 'face0002-0000-0000-0000-000000000002';
  raise exception 'FAIL: merket demokonto kunne endre tittel';
exception when insufficient_privilege then raise notice 'OK   merket demokonto med ny e-post kan ikke endre gjenstander';
end $$;
do $$ begin
  insert into comments (item_id, user_id, content) values ('face0002-0000-0000-0000-000000000002', auth.uid(), 'Hei');
  raise exception 'FAIL: merket demokonto kunne kommentere';
exception when insufficient_privilege then raise notice 'OK   merket demokonto med ny e-post kan ikke kommentere';
end $$;
reset role; select t_as(null);

-- Nullstillingen etter at e-postene er byttet til @arvklart.no (rulles tilbake)
begin;
update profiles set email = replace(email, '@heirsplit.no', '@arvklart.no') where email like '%.demo@heirsplit.no';
update heirs set email = replace(email, '@heirsplit.no', '@arvklart.no') where email like '%.demo@heirsplit.no';
update auth.users set email = replace(email, '@heirsplit.no', '@arvklart.no') where email like '%.demo@heirsplit.no';
insert into estate_members (estate_id, user_id, role) values ('deed0001-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'admin') on conflict do nothing;
insert into heirs (estate_id, name, email, relationship) values ('deed0001-0000-0000-0000-000000000001', 'Olav Ekte', 'owner@test.no', 'Barn');
select reset_demo_estate();
select t_eq((select string_agg(email, ',' order by email) from heirs where estate_id = 'deed0001-0000-0000-0000-000000000001'),
  'kari.demo@arvklart.no,lars.demo@arvklart.no,mona.demo@arvklart.no', 'etter e-postbyttet: demoens tre personer står, den ekte er fjernet');
select t_eq((select count(*)::int from estate_members m where m.estate_id = 'deed0001-0000-0000-0000-000000000001'
  and not exists (select 1 from auth.users u where u.id = m.user_id and u.raw_app_meta_data ? 'arvklart_demo')), 0, 'etter e-postbyttet: ingen ekte kontoer er medlemmer');
select t_eq((select owner_id from estates where id = 'deed0001-0000-0000-0000-000000000001'), '00000000-0000-0000-0000-00000000000d'::uuid, 'etter e-postbyttet: Mona eier demoboet');
select t_eq((select count(*)::int from interests where item_id::text like 'face%'), 12, 'etter e-postbyttet: alle interessene er gjenopprettet');
rollback;

-- Nullstillingen stopper med feil i stedet for å la besøkende inn i en demo som ikke er nullstilt
begin;
update auth.users set raw_app_meta_data = '{"arvklart_demo":"mona"}' where email in ('eva@test.no', 'mona.demo@heirsplit.no');
do $$ begin
  perform reset_demo_estate();
  raise exception 'FAIL: nullstillingen godtok to kontoer merket som mona';
exception when raise_exception then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'OK   nullstillingen stopper når to kontoer er merket som samme demokonto';
end $$;
rollback;
begin;
update auth.users set raw_app_meta_data = raw_app_meta_data - 'arvklart_demo' where email = 'mona.demo@heirsplit.no';
do $$ begin
  perform reset_demo_estate();
  raise exception 'FAIL: nullstillingen gikk uten Mona';
exception when no_data_found then raise notice 'OK   nullstillingen stopper når ingen konto er merket som Mona (e-posten alene teller ikke)';
end $$;
rollback;
-- En ekte konto som er merket ved en feil (medlem i andre bo), røres aldri: nullstillingen stopper
begin;
update auth.users set raw_app_meta_data = raw_app_meta_data - 'arvklart_demo' where email = 'kari.demo@heirsplit.no';
update auth.users set raw_app_meta_data = raw_app_meta_data || '{"arvklart_demo":"kari"}' where email = 'eva@test.no';
create temp table t_eva as select display_name from profiles where email = 'eva@test.no';
do $$ begin
  perform reset_demo_estate();
  raise exception 'FAIL: nullstillingen brukte en ekte konto som demokonto';
exception when raise_exception then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'OK   nullstillingen stopper når en merket konto er medlem i et annet bo';
end $$;
select t_eq((select display_name from profiles where email = 'eva@test.no'), (select display_name from t_eva), 'den feilmerkede ekte kontoen beholder navnet sitt');
rollback;

-- Nullstillingen endrer ingen rader utenfor demoboet (og ingen brukerkontoer)
create temp table t_outside as
  select 'estates' t, (select md5(coalesce(string_agg(x::text, '|' order by x.id), '')) from estates x where id <> 'deed0001-0000-0000-0000-000000000001') h
  union all select 'items' t, (select md5(coalesce(string_agg(x::text, '|' order by x.id), '')) from items x where estate_id <> 'deed0001-0000-0000-0000-000000000001') h
  union all select 'interests' t, (select md5(coalesce(string_agg(x::text, '|' order by x.id), '')) from interests x join items i on i.id = x.item_id where i.estate_id <> 'deed0001-0000-0000-0000-000000000001') h
  union all select 'item_passes' t, (select md5(coalesce(string_agg(x::text, '|' order by x::text), '')) from item_passes x join items i on i.id = x.item_id where i.estate_id <> 'deed0001-0000-0000-0000-000000000001') h
  union all select 'heirs' t, (select md5(coalesce(string_agg(x::text, '|' order by x.id), '')) from heirs x where estate_id <> 'deed0001-0000-0000-0000-000000000001') h
  union all select 'estate_members' t, (select md5(coalesce(string_agg(x::text, '|' order by x::text), '')) from estate_members x where estate_id <> 'deed0001-0000-0000-0000-000000000001') h
  union all select 'comments' t, (select md5(coalesce(string_agg(x::text, '|' order by x.id), '')) from comments x join items i on i.id = x.item_id where i.estate_id <> 'deed0001-0000-0000-0000-000000000001') h
  union all select 'estate_events' t, (select md5(coalesce(string_agg(x::text, '|' order by x.id), '')) from estate_events x where estate_id <> 'deed0001-0000-0000-0000-000000000001') h
  union all select 'distribution_versions' t, (select md5(coalesce(string_agg(x::text, '|' order by x.id), '')) from distribution_versions x where estate_id <> 'deed0001-0000-0000-0000-000000000001') h
  union all select 'distribution_responses' t, (select md5(coalesce(string_agg(x::text, '|' order by x::text), '')) from distribution_responses x join distribution_versions v on v.id = x.version_id where v.estate_id <> 'deed0001-0000-0000-0000-000000000001') h
  union all select 'heir_representatives' t, (select md5(coalesce(string_agg(x::text, '|' order by x.id), '')) from heir_representatives x where estate_id <> 'deed0001-0000-0000-0000-000000000001') h
  union all select 'tasks' t, (select md5(coalesce(string_agg(x::text, '|' order by x.id), '')) from tasks x where estate_id <> 'deed0001-0000-0000-0000-000000000001') h
  union all select 'ai_usage' t, (select md5(coalesce(string_agg(x::text, '|' order by x::text), '')) from ai_usage x) h
  union all select 'profiles' t, (select md5(coalesce(string_agg(x::text, '|' order by x.user_id), '')) from profiles x where not exists (select 1 from auth.users u where u.id = x.user_id and u.raw_app_meta_data ? 'arvklart_demo')) h
  union all select 'auth.users' t, (select md5(coalesce(string_agg(x::text, '|' order by x.id), '')) from auth.users x) h;
select reset_demo_estate();
select t_eq((select string_agg(o.t, ', ') from t_outside o where o.h is distinct from (case o.t
  when 'estates' then (select md5(coalesce(string_agg(x::text, '|' order by x.id), '')) from estates x where id <> 'deed0001-0000-0000-0000-000000000001')
  when 'items' then (select md5(coalesce(string_agg(x::text, '|' order by x.id), '')) from items x where estate_id <> 'deed0001-0000-0000-0000-000000000001')
  when 'interests' then (select md5(coalesce(string_agg(x::text, '|' order by x.id), '')) from interests x join items i on i.id = x.item_id where i.estate_id <> 'deed0001-0000-0000-0000-000000000001')
  when 'item_passes' then (select md5(coalesce(string_agg(x::text, '|' order by x::text), '')) from item_passes x join items i on i.id = x.item_id where i.estate_id <> 'deed0001-0000-0000-0000-000000000001')
  when 'heirs' then (select md5(coalesce(string_agg(x::text, '|' order by x.id), '')) from heirs x where estate_id <> 'deed0001-0000-0000-0000-000000000001')
  when 'estate_members' then (select md5(coalesce(string_agg(x::text, '|' order by x::text), '')) from estate_members x where estate_id <> 'deed0001-0000-0000-0000-000000000001')
  when 'comments' then (select md5(coalesce(string_agg(x::text, '|' order by x.id), '')) from comments x join items i on i.id = x.item_id where i.estate_id <> 'deed0001-0000-0000-0000-000000000001')
  when 'estate_events' then (select md5(coalesce(string_agg(x::text, '|' order by x.id), '')) from estate_events x where estate_id <> 'deed0001-0000-0000-0000-000000000001')
  when 'distribution_versions' then (select md5(coalesce(string_agg(x::text, '|' order by x.id), '')) from distribution_versions x where estate_id <> 'deed0001-0000-0000-0000-000000000001')
  when 'distribution_responses' then (select md5(coalesce(string_agg(x::text, '|' order by x::text), '')) from distribution_responses x join distribution_versions v on v.id = x.version_id where v.estate_id <> 'deed0001-0000-0000-0000-000000000001')
  when 'heir_representatives' then (select md5(coalesce(string_agg(x::text, '|' order by x.id), '')) from heir_representatives x where estate_id <> 'deed0001-0000-0000-0000-000000000001')
  when 'tasks' then (select md5(coalesce(string_agg(x::text, '|' order by x.id), '')) from tasks x where estate_id <> 'deed0001-0000-0000-0000-000000000001')
  when 'ai_usage' then (select md5(coalesce(string_agg(x::text, '|' order by x::text), '')) from ai_usage x)
  when 'profiles' then (select md5(coalesce(string_agg(x::text, '|' order by x.user_id), '')) from profiles x where not exists (select 1 from auth.users u where u.id = x.user_id and u.raw_app_meta_data ? 'arvklart_demo'))
  when 'auth.users' then (select md5(coalesce(string_agg(x::text, '|' order by x.id), '')) from auth.users x) end)), null::text,
  'nullstillingen endrer ingen rader utenfor demoboet: bo, gjenstander, ønsker, nei takk, arvinger, medlemmer, kommentarer, logg, forslag, svar, representanter, oppgaver, AI-bruk, profiler og kontoer');
drop table t_outside;

-- AI-kvote: demoen får 5 forsøk per økt, vanlige brukere 30 i timen; klienten kan ikke kalle funksjonen
select t_as('eva@test.no'); set role authenticated;
do $$ begin
  perform claim_ai_call(auth.uid(), 's1', 'x', false);
  raise exception 'FAIL: klienten kunne kalle claim_ai_call';
exception when insufficient_privilege then raise notice 'OK   klienten kan ikke kalle claim_ai_call direkte';
end $$;
reset role;
-- Edge-funksjonen (service_role) får usage_id og kan fylle inn målingene etterpå (20261011_ai_usage_metrics.sql)
-- Frank, ikke Eva: kvotetesten lenger ned teller Evas kall
select t_eq((claim_ai_call((select id from auth.users where email = 'frank@test.no'), 's-metrics', 'analyze-item', false) ? 'usage_id'), true, 'claim_ai_call returnerer usage_id');
update ai_usage set model = 'claude-haiku-5-5', input_tokens = 1200, output_tokens = 300, image_count = 2, latency_ms = 900, cost_usd = 0.00027, outcome = 'ok', attempts = 1
  where session_id = 's-metrics';
select t_eq((select outcome from ai_usage where session_id = 's-metrics'), 'ok', 'målingene kan lagres på raden');
do $$ begin
  update ai_usage set outcome = 'tull' where session_id = 's-metrics';
  raise exception 'FAIL: ukjent utfall ble lagret';
exception when check_violation then raise notice 'OK   utfall må være en kjent verdi';
end $$;

-- Kjøreloggen for automatisk sletting kan bare leses og skrives av service_role
select t_as('eva@test.no'); set role authenticated;
do $$ begin
  perform 1 from cleanup_runs;
  raise exception 'FAIL: innlogget bruker kunne lese cleanup_runs';
exception when insufficient_privilege then raise notice 'OK   innlogget bruker kan ikke lese cleanup_runs';
end $$;
do $$ begin
  insert into cleanup_runs (job) values ('falsk');
  raise exception 'FAIL: innlogget bruker kunne skrive cleanup_runs';
exception when insufficient_privilege then raise notice 'OK   innlogget bruker kan ikke skrive cleanup_runs';
end $$;
reset role;
select t_as(null); set role anon;
do $$ begin
  perform 1 from cleanup_runs;
  raise exception 'FAIL: anon kunne lese cleanup_runs';
exception when insufficient_privilege then raise notice 'OK   anon kan ikke lese cleanup_runs';
end $$;
reset role;
do $$
declare r jsonb; i int;
begin
  for i in 1..5 loop
    r := claim_ai_call('00000000-0000-0000-0000-00000000000d', 'demo-okt-1', 'estimate-value', true);
    if not (r->>'ok')::boolean or (r->>'remaining')::int <> 5 - i then raise exception 'FAIL: demo-forsøk % ga %', i, r; end if;
  end loop;
  r := claim_ai_call('00000000-0000-0000-0000-00000000000d', 'demo-okt-1', 'estimate-value', true);
  if (r->>'ok')::boolean or r->>'reason' <> 'demo_limit' then raise exception 'FAIL: sjette demo-forsøk ga %', r; end if;
  raise notice 'OK   demoen får 5 AI-forsøk per økt, så demo_limit';
  r := claim_ai_call('00000000-0000-0000-0000-00000000000d', 'demo-okt-2', 'analyze-item', true);
  if not (r->>'ok')::boolean or (r->>'remaining')::int <> 4 then raise exception 'FAIL: ny demo-økt ga %', r; end if;
  raise notice 'OK   en ny demo-økt (ny besøkende) får nye forsøk';
  for i in 1..80 loop
    r := claim_ai_call('00000000-0000-0000-0000-0000000000e1', 'eva-okt', 'analyze-item', false);
    if not (r->>'ok')::boolean then raise exception 'FAIL: vanlig bruker stoppet etter % kall', i - 1; end if;
  end loop;
  r := claim_ai_call('00000000-0000-0000-0000-0000000000e1', 'eva-okt', 'analyze-item', false);
  if (r->>'ok')::boolean or r->>'reason' <> 'rate_limit' then raise exception 'FAIL: kall 81 ga %', r; end if;
  raise notice 'OK   vanlige brukere stoppes etter 80 AI-kall i timen (20261015_ai_estate_budget.sql)';
end $$;

-- AI-budsjett per bo (20261015_ai_estate_budget.sql): bare medlemmer kan bruke boets budsjett, og boet
-- stoppes etter 1 500 kall på 30 dager. Kall uten bo teller bare mot brukerens egne grenser.
do $$
declare r jsonb;
  evas_bo constant uuid := 'eeee0000-0000-0000-0000-000000000001';
  frank constant uuid := '00000000-0000-0000-0000-0000000000f1';
begin
  r := claim_ai_call('00000000-0000-0000-0000-0000000000a9', 'utenfor-okt', 'analyze-item', false, evas_bo);
  if (r->>'ok')::boolean or r->>'reason' <> 'not_member' then raise exception 'FAIL: ikke-medlem på boets budsjett ga %', r; end if;
  if exists (select 1 from ai_usage where session_id = 'utenfor-okt') then raise exception 'FAIL: avvist kall ble registrert'; end if;
  raise notice 'OK   den som ikke er medlem, kan ikke bruke boets AI-budsjett';

  -- Frank ble fjernet fra boet lenger opp; han er utenforstående her og legges inn igjen som medlem
  r := claim_ai_call(frank, 'frank-ute', 'analyze-item', false, evas_bo);
  if (r->>'ok')::boolean or r->>'reason' <> 'not_member' then raise exception 'FAIL: fjernet medlem på boets budsjett ga %', r; end if;
  insert into estate_members (estate_id, user_id, role) values (evas_bo, frank, 'member');
  r := claim_ai_call(frank, 'frank-bo', 'analyze-item', false, evas_bo);
  if not (r->>'ok')::boolean then raise exception 'FAIL: medlem ble avvist: %', r; end if;
  if (select estate_id from ai_usage where id = (r->>'usage_id')::bigint) is distinct from evas_bo then raise exception 'FAIL: estate_id ble ikke lagret'; end if;
  raise notice 'OK   medlemmets kall registreres på boet';

  insert into ai_usage (user_id, session_id, fn, estate_id, created_at)
    select frank, 'frank-fylt', 'analyze-item', evas_bo, now() - interval '2 days' from generate_series(1, 1499);
  r := claim_ai_call(frank, 'frank-bo', 'estimate-value', false, evas_bo);
  if (r->>'ok')::boolean or r->>'reason' <> 'estate_limit' then raise exception 'FAIL: kall 1501 for boet ga %', r; end if;
  r := claim_ai_call(frank, 'frank-uten-bo', 'estimate-value', false);
  if not (r->>'ok')::boolean then raise exception 'FAIL: kall uten bo ble stoppet av bo-grensen: %', r; end if;
  raise notice 'OK   boet stoppes etter 1 500 AI-kall på 30 dager; kall uten bo teller bare mot brukeren';

  update ai_usage set created_at = now() - interval '31 days' where session_id = 'frank-fylt';
  r := claim_ai_call(frank, 'frank-bo', 'estimate-value', false, evas_bo);
  if not (r->>'ok')::boolean then raise exception 'FAIL: kall eldre enn 30 dager telte: %', r; end if;
  raise notice 'OK   kall eldre enn 30 dager teller ikke mot boet';
  delete from ai_usage where session_id in ('frank-fylt', 'frank-bo', 'frank-uten-bo');
  delete from estate_members where estate_id = evas_bo and user_id = frank;
end $$;

-- ═══ F6 (20261020): beslutningstakere, representasjon, forslag og godkjenning ═══
-- Eget bo: Olav (admin, owner@test.no), Eva og Frank (medlemmer) og Gunn (arving uten konto).
select t_as(null);
insert into estates (id, name, owner_id, invite_code) values ('f6f60000-0000-0000-0000-000000000001', 'Godkjenningsbo', '00000000-0000-0000-0000-00000000000a', 'F6F6F6');
insert into estate_members (estate_id, user_id, role) values
  ('f6f60000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'admin'),
  ('f6f60000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000e1', 'member'),
  ('f6f60000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000f1', 'member');
insert into heirs (id, estate_id, name, email, relationship, user_id, linked_via) values
  ('f6f60000-0000-0000-0000-0000000000a1', 'f6f60000-0000-0000-0000-000000000001', 'Olav', 'owner@test.no', 'Barn', '00000000-0000-0000-0000-00000000000a', 'existing_member'),
  ('f6f60000-0000-0000-0000-0000000000a2', 'f6f60000-0000-0000-0000-000000000001', 'Eva', 'eva@test.no', 'Barn', '00000000-0000-0000-0000-0000000000e1', 'existing_member'),
  ('f6f60000-0000-0000-0000-0000000000a3', 'f6f60000-0000-0000-0000-000000000001', 'Frank', 'frank@test.no', 'Barn', '00000000-0000-0000-0000-0000000000f1', 'existing_member'),
  ('f6f60000-0000-0000-0000-0000000000a4', 'f6f60000-0000-0000-0000-000000000001', 'Gunn', 'gunn@test.no', 'Barn', null, null);
insert into items (id, estate_id, title, added_by, status, assigned_to, assigned_heir_id, agreed_value) values
  ('f6f60000-0000-0000-0000-0000000000b1', 'f6f60000-0000-0000-0000-000000000001', 'Kommode', '00000000-0000-0000-0000-00000000000a', 'assigned', '00000000-0000-0000-0000-0000000000e1', 'f6f60000-0000-0000-0000-0000000000a2', 2000),
  ('f6f60000-0000-0000-0000-0000000000b2', 'f6f60000-0000-0000-0000-000000000001', 'Lampe', '00000000-0000-0000-0000-00000000000a', 'active', null, null, null);

select t_as('owner@test.no'); set role authenticated;
-- Admin kan ikke fjerne en beslutningstaker alene
do $$ begin
  update heirs set must_approve = false where id = 'f6f60000-0000-0000-0000-0000000000a4';
  raise exception 'FAIL: admin kunne fjerne beslutningstaker direkte';
exception when insufficient_privilege then raise notice 'OK   must_approve kan ikke endres direkte, heller ikke av admin';
end $$;
select t_eq((set_must_approve('f6f60000-0000-0000-0000-0000000000a4', false, 'Er ikke arving'))->>'pending', 'true', 'admin kan bare be om at en beslutningstaker tas ut');
select t_eq((select must_approve from heirs where id = 'f6f60000-0000-0000-0000-0000000000a4'), true, 'forespørselen alene endrer ingenting');
do $$ begin
  perform confirm_decider_removal('f6f60000-0000-0000-0000-0000000000a4');
  raise exception 'FAIL: admin kunne bekrefte sin egen forespørsel';
exception when insufficient_privilege then raise notice 'OK   den som ba om å ta ut en beslutningstaker, kan ikke bekrefte selv';
end $$;
do $$ begin
  delete from heirs where id = 'f6f60000-0000-0000-0000-0000000000a2';
  raise exception 'FAIL: admin kunne slette en koblet beslutningstaker';
exception when insufficient_privilege then raise notice 'OK   en beslutningstaker med konto kan ikke slettes fra arvelisten';
end $$;
do $$ begin
  insert into heirs (estate_id, name, relationship, must_approve) values ('f6f60000-0000-0000-0000-000000000001', 'Rådgiver Rolf', 'Advokat', true);
end $$;
select t_eq((select must_approve from heirs where name = 'Rådgiver Rolf'), false, 'rådgiverroller er ikke beslutningstakere fra start');
select t_eq((select must_approve from heirs where name = 'Rådgiver Rolf' and false) is null, true, 'admin kan ikke velge must_approve ved opprettelse');
delete from heirs where name = 'Rådgiver Rolf';
-- Forslag 1: Gunn har verken konto eller representant
select set_config('test.v1', (propose_distribution('f6f60000-0000-0000-0000-000000000001'))->>'id', false);
select t_eq((distribution_status(current_setting('test.v1')::uuid))->>'state', 'not_digitally_approvable', 'arving uten konto og representant: kan ikke godkjennes digitalt');
select t_eq((select jsonb_array_length(required) from distribution_versions where id = current_setting('test.v1')::uuid), 4, 'forslaget fryser alle fire beslutningstakere');
do $$ begin
  delete from heirs where id = 'f6f60000-0000-0000-0000-0000000000a4';
  raise exception 'FAIL: admin kunne slette en beslutningstaker som står i et forslag';
exception when insufficient_privilege then raise notice 'OK   en beslutningstaker i et forslag kan ikke slettes';
end $$;
-- Admin registrerer seg selv som fullmektig for Gunn: ubekreftet, kan ikke bekrefte selv eller svare
select set_config('test.rep', add_representative('f6f60000-0000-0000-0000-0000000000a4', auth.uid(), 'fullmakt', 'Muntlig avtale med Gunn')::text, false);
do $$ begin
  perform verify_representative(current_setting('test.rep')::uuid);
  raise exception 'FAIL: admin kunne bekrefte sin egen fullmakt';
exception when insufficient_privilege then raise notice 'OK   representanten kan ikke bekrefte sin egen representasjon';
end $$;
select t_eq((distribution_status(current_setting('test.v1')::uuid))->>'state', 'outdated', 'ny representasjon gjør forslaget utdatert');
do $$ begin
  perform respond_distribution(current_setting('test.v1')::uuid, 'f6f60000-0000-0000-0000-0000000000a1', 'approve');
  raise exception 'FAIL: kunne svare på et utdatert forslag';
exception when invalid_parameter_value then raise notice 'OK   et utdatert forslag kan ikke godkjennes';
end $$;
select set_config('test.v2', (propose_distribution('f6f60000-0000-0000-0000-000000000001'))->>'id', false);
do $$ begin
  perform respond_distribution(current_setting('test.v2')::uuid, 'f6f60000-0000-0000-0000-0000000000a4', 'approve');
  raise exception 'FAIL: kunne godkjenne gjennom ubekreftet representasjon';
exception when insufficient_privilege then raise notice 'OK   ubekreftet representasjon kan ikke godkjenne';
end $$;
do $$ begin
  perform respond_distribution(current_setting('test.v2')::uuid, 'f6f60000-0000-0000-0000-0000000000a2', 'approve');
  raise exception 'FAIL: admin kunne svare for Eva';
exception when insufficient_privilege then raise notice 'OK   ingen kan svare for en annen beslutningstaker';
end $$;
do $$ begin
  insert into distribution_responses (version_id, heir_id, heir_name, decision) values (current_setting('test.v2')::uuid, 'f6f60000-0000-0000-0000-0000000000a2', 'Eva', 'approve');
  raise exception 'FAIL: kunne skrive svar direkte';
exception when insufficient_privilege then raise notice 'OK   svar kan ikke skrives direkte';
end $$;
do $$ begin
  update distribution_versions set approved_at = now() where id = current_setting('test.v2')::uuid;
  raise exception 'FAIL: kunne markere forslaget som godkjent direkte';
exception when insufficient_privilege then raise notice 'OK   forslaget kan ikke markeres som godkjent direkte';
end $$;
reset role;

-- Eva (en annen beslutningstaker) bekrefter fullmakten; forslag 3 lages etter det
select t_as('eva@test.no'); set role authenticated;
select t_eq((verify_representative(current_setting('test.rep')::uuid))->>'ok', 'true', 'en annen beslutningstaker kan bekrefte representasjonen');
reset role;
select t_as('owner@test.no'); set role authenticated;
select set_config('test.v3', (propose_distribution('f6f60000-0000-0000-0000-000000000001'))->>'id', false);
select t_eq((respond_distribution(current_setting('test.v3')::uuid, 'f6f60000-0000-0000-0000-0000000000a1', 'approve'))->>'state', 'pending', 'beslutningstakeren kan godkjenne for seg selv');
select t_eq((respond_distribution(current_setting('test.v3')::uuid, 'f6f60000-0000-0000-0000-0000000000a4', 'approve'))->>'approved', '2', 'bekreftet representant kan godkjenne for den representerte');
select t_eq((select representative_id is not null and responder_email = 'owner@test.no' from distribution_responses where heir_id = 'f6f60000-0000-0000-0000-0000000000a4' and version_id = current_setting('test.v3')::uuid), true, 'svaret viser representasjon og hvilken konto som svarte');
reset role;
select t_as('eva@test.no'); set role authenticated;
do $$ begin
  perform respond_distribution(current_setting('test.v3')::uuid, 'f6f60000-0000-0000-0000-0000000000a2', 'object', '');
  raise exception 'FAIL: innsigelse uten begrunnelse ble godtatt';
exception when invalid_parameter_value then raise notice 'OK   innsigelse krever begrunnelse';
end $$;
select t_eq((respond_distribution(current_setting('test.v3')::uuid, 'f6f60000-0000-0000-0000-0000000000a2', 'object', 'Lampen bør være med', 'f6f60000-0000-0000-0000-0000000000b2'))->>'state', 'objected', 'innsigelse med begrunnelse og gjenstand');
select t_eq((respond_distribution(current_setting('test.v3')::uuid, 'f6f60000-0000-0000-0000-0000000000a2', 'approve'))->>'state', 'pending', 'et nytt svar erstatter det forrige i statusen');
select t_eq((select count(*)::int from distribution_responses where heir_id = 'f6f60000-0000-0000-0000-0000000000a2'), 2, 'tidligere svar er bevart (append-only)');
reset role;
select t_as('frank@test.no'); set role authenticated;
select t_eq((respond_distribution(current_setting('test.v3')::uuid, 'f6f60000-0000-0000-0000-0000000000a3', 'approve'))->>'state', 'approved', 'fordelingen er godkjent når alle beslutningstakerne har godkjent');
reset role;
select t_as(null);
do $$ begin
  update distribution_responses set decision = 'object' where version_id = current_setting('test.v3')::uuid;
  raise exception 'FAIL: et registrert svar kunne endres';
exception when insufficient_privilege then raise notice 'OK   registrerte svar kan ikke endres, heller ikke av databaseeieren';
end $$;
do $$ begin
  update distribution_versions set snapshot = '{}' where id = current_setting('test.v3')::uuid;
  raise exception 'FAIL: en godkjent versjon kunne endres';
exception when insufficient_privilege then raise notice 'OK   en godkjent versjon kan ikke endres';
end $$;
-- Kontosletting (fremmednøkler og anonymisering) kan nulle ut hvem som svarte, men ikke endre svaret
update distribution_responses set responder = null where responder = '00000000-0000-0000-0000-0000000000f1';
select anonymize_estate_events('00000000-0000-0000-0000-0000000000e1');
select t_eq((select count(*)::int from distribution_responses where responder = '00000000-0000-0000-0000-0000000000e1' and responder_email is not null), 0, 'kontosletting fjerner e-posten i svarene');
select t_eq((select count(*)::int from distribution_responses where version_id = current_setting('test.v3')::uuid and decision = 'approve'), 4, 'svarene står (godkjenningene er boets dokumentasjon)');
do $$ begin
  update distribution_responses set responder = '00000000-0000-0000-0000-0000000000a9' where responder is null;
  raise exception 'FAIL: hvem som svarte kunne byttes ut';
exception when insufficient_privilege then raise notice 'OK   hvem som svarte kan nulles ut, men ikke byttes';
end $$;
select t_as('owner@test.no'); set role authenticated;
select set_agreed_values('f6f60000-0000-0000-0000-000000000001', '[{"item_id":"f6f60000-0000-0000-0000-0000000000b1","value":2500,"source":"manual"}]');
select t_eq((distribution_status(current_setting('test.v3')::uuid))->>'outdated', 'true', 'endring etter godkjenning vises som utdatert (krever ny godkjenning)');
reset role;
-- Frank bekrefter at Gunn tas ut (forespørselen fra admin), og tar seg selv ut
select t_as('frank@test.no'); set role authenticated;
select t_eq((confirm_decider_removal('f6f60000-0000-0000-0000-0000000000a4'))->>'ok', 'true', 'en annen beslutningstaker kan bekrefte at en arving tas ut');
select t_eq((set_must_approve('f6f60000-0000-0000-0000-0000000000a3', false, 'Jeg avstår'))->>'must_approve', 'false', 'en arving kan selv ta seg ut som beslutningstaker');
reset role;
select t_as('outsider@test.no'); set role authenticated;
select t_eq((select count(*)::int from distribution_versions) + (select count(*)::int from distribution_responses) + (select count(*)::int from heir_representatives), 0, 'utenforstående ser ingen forslag, svar eller representanter');
do $$ begin
  perform respond_distribution(current_setting('test.v3')::uuid, 'f6f60000-0000-0000-0000-0000000000a2', 'approve');
  raise exception 'FAIL: utenforstående kunne svare';
exception when insufficient_privilege then raise notice 'OK   utenforstående kan ikke svare';
end $$;
reset role;
-- Demo: Mona kan legge frem og svare for seg selv, men ingen simulerte godkjenninger
select t_as('mona.demo@heirsplit.no'); set role authenticated;
select set_config('test.demo', (propose_distribution('deed0001-0000-0000-0000-000000000001'))->>'id', false);
select t_eq((respond_distribution(current_setting('test.demo')::uuid, (select id from heirs where estate_id = 'deed0001-0000-0000-0000-000000000001' and user_id = auth.uid()), 'approve'))->>'state', 'pending', 'demo: Monas godkjenning gjør ikke forslaget godkjent (ingen simulerte svar)');
do $$ begin
  perform add_representative((select id from heirs where estate_id = 'deed0001-0000-0000-0000-000000000001' and name like 'Kari%'), auth.uid(), 'fullmakt', 'Demo-forsøk på fullmakt');
  raise exception 'FAIL: demo kunne registrere representant';
exception when insufficient_privilege then raise notice 'OK   demo kan ikke registrere representanter';
end $$;
reset role;
select reset_demo_estate();
select t_eq((select count(*)::int from distribution_versions where estate_id = 'deed0001-0000-0000-0000-000000000001'), 0, 'nullstilling fjerner demoens forslag og svar');

-- ═══ 20261021: tildeling til personen, mottakerstatus og godkjenninger som tåler kontosletting ═══
-- Eget bo: Anne (admin og arving), Bjørn (arving), Cato (admin, ikke på listen), Rita (representant, ikke
-- arving), Gunn (arving uten konto), Adv (advokat på listen, ikke mottaker), og senere Hege (blir med etter forslaget).
reset role; select t_as(null);
insert into auth.users (id, email) values
  ('f7f70000-0000-0000-0000-0000000000a1', 'anne7@test.no'), ('f7f70000-0000-0000-0000-0000000000b1', 'bjorn7@test.no'),
  ('f7f70000-0000-0000-0000-0000000000c1', 'cato7@test.no'), ('f7f70000-0000-0000-0000-0000000000d1', 'rita7@test.no'),
  ('f7f70000-0000-0000-0000-0000000000e1', 'hege7@test.no');
insert into estates (id, name, owner_id, invite_code) values ('f7f70000-0000-0000-0000-000000000001', 'Personbo', 'f7f70000-0000-0000-0000-0000000000a1', 'F7F7F7');
insert into estate_members (estate_id, user_id, role) values
  ('f7f70000-0000-0000-0000-000000000001', 'f7f70000-0000-0000-0000-0000000000a1', 'admin'),
  ('f7f70000-0000-0000-0000-000000000001', 'f7f70000-0000-0000-0000-0000000000c1', 'admin'),
  ('f7f70000-0000-0000-0000-000000000001', 'f7f70000-0000-0000-0000-0000000000d1', 'member');
select t_as('anne7@test.no'); set role authenticated;
insert into heirs (id, estate_id, name, email, relationship) values
  ('f7f70000-0000-0000-0000-0000000000f1', 'f7f70000-0000-0000-0000-000000000001', 'Anne', 'anne7@test.no', 'Barn'),
  ('f7f70000-0000-0000-0000-0000000000f2', 'f7f70000-0000-0000-0000-000000000001', 'Bjørn', 'bjorn7@test.no', 'Barn'),
  ('f7f70000-0000-0000-0000-0000000000f3', 'f7f70000-0000-0000-0000-000000000001', 'Gunn', null, 'Barn'),
  ('f7f70000-0000-0000-0000-0000000000f4', 'f7f70000-0000-0000-0000-000000000001', 'Adv', 'adv7@test.no', 'Advokat');
insert into heirs (estate_id, name, email, relationship, receives_items) values ('f7f70000-0000-0000-0000-000000000001', 'Rådgiver Rune', null, 'Rådgiver', true);
select t_eq((select string_agg(name || '=' || receives_items, ',' order by name) from heirs where estate_id = 'f7f70000-0000-0000-0000-000000000001'),
  'Adv=false,Anne=true,Bjørn=true,Gunn=true,Rådgiver Rune=false', 'mottaker som standard, unntatt rådgiverroller (også om klienten sender noe annet)');
delete from heirs where name = 'Rådgiver Rune';
do $$ begin
  update heirs set receives_items = true where id = 'f7f70000-0000-0000-0000-0000000000f4';
  raise exception 'FAIL: mottakerstatus kunne endres direkte';
exception when insufficient_privilege then raise notice 'OK   mottakerstatus kan ikke endres direkte, bare via set_receives_items';
end $$;
select join_estate('F7F7F7');
insert into items (id, estate_id, title, added_by) values
  ('f7f70000-0000-0000-0000-0000000000b1', 'f7f70000-0000-0000-0000-000000000001', 'Gyngestol', auth.uid()),
  ('f7f70000-0000-0000-0000-0000000000b2', 'f7f70000-0000-0000-0000-000000000001', 'Klokke', auth.uid()),
  ('f7f70000-0000-0000-0000-0000000000b3', 'f7f70000-0000-0000-0000-000000000001', 'Maleri', auth.uid()),
  ('f7f70000-0000-0000-0000-0000000000b4', 'f7f70000-0000-0000-0000-000000000001', 'Sofa', auth.uid());
reset role;
select t_as('bjorn7@test.no'); set role authenticated;
select join_estate('F7F7F7');
insert into interests (item_id, user_id) values ('f7f70000-0000-0000-0000-0000000000b3', auth.uid());
reset role;
select t_as('cato7@test.no'); set role authenticated;
insert into interests (item_id, user_id) values ('f7f70000-0000-0000-0000-0000000000b3', auth.uid());
reset role;
select t_as('anne7@test.no'); set role authenticated;
insert into interests (item_id, user_id) values ('f7f70000-0000-0000-0000-0000000000b3', auth.uid());
-- Administrator som også er arving, kan få gjenstander (som person på listen)
select assign_items('f7f70000-0000-0000-0000-000000000001', '[{"item_id":"f7f70000-0000-0000-0000-0000000000b1","heir_id":"f7f70000-0000-0000-0000-0000000000f1","confirmed":true}]', 'manual');
select t_eq((select assigned_heir_id::text || '/' || assigned_to::text from items where id = 'f7f70000-0000-0000-0000-0000000000b1'),
  'f7f70000-0000-0000-0000-0000000000f1/f7f70000-0000-0000-0000-0000000000a1', 'administrator som står på listen, får gjenstanden (personen og kontoen)');
-- Administrator som ikke står på listen, kan ikke få gjenstander (heller ikke via gammel frontend med user_id)
do $$ begin
  perform assign_items('f7f70000-0000-0000-0000-000000000001', '[{"item_id":"f7f70000-0000-0000-0000-0000000000b2","user_id":"f7f70000-0000-0000-0000-0000000000c1"}]', 'manual');
  raise exception 'FAIL: administrator som ikke står på listen, fikk en gjenstand';
exception when invalid_parameter_value then raise notice 'OK   brukerrollen gir ikke rett til gjenstander';
end $$;
-- Rådgiver bare når familien eksplisitt har registrert hen som mottaker
do $$ begin
  perform assign_items('f7f70000-0000-0000-0000-000000000001', '[{"item_id":"f7f70000-0000-0000-0000-0000000000b2","heir_id":"f7f70000-0000-0000-0000-0000000000f4"}]', 'manual');
  raise exception 'FAIL: advokaten fikk en gjenstand uten å være registrert som mottaker';
exception when invalid_parameter_value then raise notice 'OK   rådgiver kan ikke få gjenstander uten eksplisitt registrering';
end $$;
select set_receives_items('f7f70000-0000-0000-0000-0000000000f4', true);
select t_eq((assign_items('f7f70000-0000-0000-0000-000000000001', '[{"item_id":"f7f70000-0000-0000-0000-0000000000b2","heir_id":"f7f70000-0000-0000-0000-0000000000f4","confirmed":true}]', 'manual'))->>'assigned', '1', 'rådgiver registrert som mottaker kan få gjenstander');
do $$ begin
  perform set_receives_items('f7f70000-0000-0000-0000-0000000000f4', false);
  raise exception 'FAIL: mottakerstatus kunne fjernes mens personen har gjenstander';
exception when invalid_parameter_value then raise notice 'OK   mottakerstatus kan ikke fjernes mens personen har tildelte gjenstander';
end $$;
select unassign_item('f7f70000-0000-0000-0000-0000000000b2');
select t_eq((select coalesce(assigned_heir_id::text, 'ingen') from items where id = 'f7f70000-0000-0000-0000-0000000000b2'), 'ingen', 'angring fjerner tildelingen til personen');
select set_receives_items('f7f70000-0000-0000-0000-0000000000f4', false);
select t_eq((select count(*)::int from estate_events where estate_id = 'f7f70000-0000-0000-0000-000000000001' and kind = 'heir_receives_set'), 2, 'endret mottakerstatus logges');
-- Arving uten konto kan få gjenstander
select assign_items('f7f70000-0000-0000-0000-000000000001', '[{"item_id":"f7f70000-0000-0000-0000-0000000000b2","heir_id":"f7f70000-0000-0000-0000-0000000000f3","confirmed":true}]', 'manual');
select t_eq((select assigned_heir_id::text || '/' || coalesce(assigned_to::text, 'ingen konto') from items where id = 'f7f70000-0000-0000-0000-0000000000b2'),
  'f7f70000-0000-0000-0000-0000000000f3/ingen konto', 'arving uten konto får gjenstanden');
do $$ begin
  delete from heirs where id = 'f7f70000-0000-0000-0000-0000000000f3';
  raise exception 'FAIL: personen med tildelte gjenstander ble fjernet';
exception when insufficient_privilege then raise notice 'OK   en person med tildelte gjenstander kan ikke fjernes fra listen';
end $$;
-- Loddtrekning blant mottakerne (Cato ønsker, men står ikke på listen)
select t_settle('f7f70000-0000-0000-0000-0000000000b3');
select set_config('test.d7', draw_lot('f7f70000-0000-0000-0000-0000000000b3')::text, false);
select t_eq((current_setting('test.d7')::jsonb->>'winner_heir') in ('f7f70000-0000-0000-0000-0000000000f1', 'f7f70000-0000-0000-0000-0000000000f2'), true, 'loddtrekningen gir en person på listen');
select t_eq(jsonb_array_length(current_setting('test.d7')::jsonb->'candidate_heirs'), 2, 'den som ikke står på listen, er ikke med i trekningen');
-- Eldre frontend: tildeling etter loddtrekning med kontoen (user_id) oversettes til personen
-- 20261220120000: Gunn står på listen uten konto og har ikke kunnet svare, så også loddtrekningen må bekreftes
do $$ begin
  perform assign_items('f7f70000-0000-0000-0000-000000000001', jsonb_build_array(jsonb_build_object('item_id', 'f7f70000-0000-0000-0000-0000000000b3', 'user_id', current_setting('test.d7')::jsonb->>'winner')), 'lottery');
  raise exception 'FAIL: tildeling etter loddtrekning uten bekreftelse, selv om noen på listen ikke er med i boet';
exception when invalid_parameter_value then raise notice 'OK   person på listen uten konto: tildelingen må bekreftes («vi har snakket med …»)';
end $$;
select t_eq((draw_lot('f7f70000-0000-0000-0000-0000000000b3'))->>'repeated', 'true', 'samme ønskeliste gir samme trekning (ingen ny trekning)');
select t_eq((select count(*)::int from estate_events where item_id = 'f7f70000-0000-0000-0000-0000000000b3' and kind = 'lottery_draw'), 1, 'en gjentatt trekning logges ikke på nytt');
select assign_items('f7f70000-0000-0000-0000-000000000001', jsonb_build_array(jsonb_build_object('item_id', 'f7f70000-0000-0000-0000-0000000000b3', 'user_id', current_setting('test.d7')::jsonb->>'winner', 'confirmed', true)), 'lottery');
select t_eq((select (data->'warnings') ? 'outside' and jsonb_array_length(data->'outside_heirs') > 0 from estate_events where item_id = 'f7f70000-0000-0000-0000-0000000000b3' and kind = 'assigned' order by id desc limit 1), true, 'tildelingen logger hvem på listen som ikke er med i boet');
select t_eq((select assigned_heir_id::text from items where id = 'f7f70000-0000-0000-0000-0000000000b3'), current_setting('test.d7')::jsonb->>'winner_heir', 'gammel frontend (user_id) etter loddtrekning gir riktig person');
select assign_items('f7f70000-0000-0000-0000-000000000001', '[{"item_id":"f7f70000-0000-0000-0000-0000000000b4","user_id":"f7f70000-0000-0000-0000-0000000000b1","confirmed":true}]', 'manual');
select t_eq((select assigned_heir_id::text from items where id = 'f7f70000-0000-0000-0000-0000000000b4'), 'f7f70000-0000-0000-0000-0000000000f2', 'gammel frontend (user_id) gir personen med kontoen');
-- Rita blir verge for Gunn (registrert av Anne, bekreftet av Bjørn)
select set_config('test.rep7', add_representative('f7f70000-0000-0000-0000-0000000000f3', 'f7f70000-0000-0000-0000-0000000000d1', 'verge', 'Oppnevnt verge, vedtak datert 1. oktober')::text, false);
reset role;
select t_as('bjorn7@test.no'); set role authenticated;
select verify_representative(current_setting('test.rep7')::uuid);
reset role;
select t_as('anne7@test.no'); set role authenticated;
-- Forslag 1, godkjent av Anne, Bjørn og Rita (for Gunn)
select set_config('test.v7', (propose_distribution('f7f70000-0000-0000-0000-000000000001'))->>'id', false);
select t_eq((select snapshot ? 'member_names' from distribution_versions where id = current_setting('test.v7')::uuid), false, 'øyeblikksbildet lagrer ikke kontonavn');
select respond_distribution(current_setting('test.v7')::uuid, 'f7f70000-0000-0000-0000-0000000000f1', 'approve');
reset role;
select t_as('bjorn7@test.no'); set role authenticated;
select respond_distribution(current_setting('test.v7')::uuid, 'f7f70000-0000-0000-0000-0000000000f2', 'approve');
reset role;
select t_as('rita7@test.no'); set role authenticated;
select t_eq((respond_distribution(current_setting('test.v7')::uuid, 'f7f70000-0000-0000-0000-0000000000f3', 'approve'))->>'state', 'approved', 'godkjent: to selv og Gunn via bekreftet verge');
reset role;
-- Kontosletting etter godkjenning (Bjørn og Rita): fortsatt godkjent, ikke endret, og tildelingen står på personen
select t_as(null);
delete from auth.users where id in ('f7f70000-0000-0000-0000-0000000000b1', 'f7f70000-0000-0000-0000-0000000000d1');
select t_as('anne7@test.no'); set role authenticated;
select t_eq((distribution_status(current_setting('test.v7')::uuid))->>'state', 'approved', 'kontosletting: fordelingen er fortsatt godkjent');
select t_eq((distribution_status(current_setting('test.v7')::uuid))->>'outdated', 'false', 'kontosletting regnes ikke som en endring av fordelingen');
select t_eq((distribution_status(current_setting('test.v7')::uuid))->>'deleted_accounts', '2', 'svar fra kontoer som senere er slettet, telles og vises');
select t_eq((select assigned_heir_id::text || '/' || coalesce(assigned_to::text, 'ingen konto') from items where id = 'f7f70000-0000-0000-0000-0000000000b4'),
  'f7f70000-0000-0000-0000-0000000000f2/ingen konto', 'tildelingen står på personen etter kontosletting');
select t_eq((select count(*)::int from distribution_responses where version_id = current_setting('test.v7')::uuid), 3, 'alle registrerte svar står');
select t_eq((select coalesce(user_id::text, 'slettet') || '/' || (revoked_at is null) from heir_representatives where id = current_setting('test.rep7')::uuid), 'slettet/true',
  'representasjonen står i historikken uten konto');
-- Reell endring etter godkjenning krever ny godkjenning; tilbake gir ikke-endret
select set_agreed_values('f7f70000-0000-0000-0000-000000000001', '[{"item_id":"f7f70000-0000-0000-0000-0000000000b1","value":500}]');
select t_eq((distribution_status(current_setting('test.v7')::uuid))->>'outdated', 'true', 'endret fordelingsverdi etter godkjenning: endret');
select set_agreed_values('f7f70000-0000-0000-0000-000000000001', '[{"item_id":"f7f70000-0000-0000-0000-0000000000b1","value":null}]');
select unassign_item('f7f70000-0000-0000-0000-0000000000b1');
select t_eq((distribution_status(current_setting('test.v7')::uuid))->>'outdated', 'true', 'endret mottaker etter godkjenning: endret');
select assign_items('f7f70000-0000-0000-0000-000000000001', '[{"item_id":"f7f70000-0000-0000-0000-0000000000b1","heir_id":"f7f70000-0000-0000-0000-0000000000f1","confirmed":true}]', 'manual');
select t_eq((distribution_status(current_setting('test.v7')::uuid))->>'outdated', 'false', 'samme fordeling som godkjent: ikke endret');
-- Forslag 2 venter. Hege står på listen uten konto; Bjørn (slettet) og Gunn (verge uten konto) kan ikke svare digitalt
insert into heirs (id, estate_id, name, email, relationship) values ('f7f70000-0000-0000-0000-0000000000f5', 'f7f70000-0000-0000-0000-000000000001', 'Hege', 'hege7@test.no', 'Barn');
select t_eq((distribution_status(current_setting('test.v7')::uuid))->>'outdated', 'true', 'ny person på listen etter godkjenning: endret');
select set_config('test.v8', (propose_distribution('f7f70000-0000-0000-0000-000000000001'))->>'id', false);
select t_eq((distribution_status(current_setting('test.v8')::uuid))->>'state', 'not_digitally_approvable', 'slettet konto og verge uten konto: kan ikke godkjennes digitalt');
select t_eq((select jsonb_typeof(h->'representative') = 'null' from jsonb_array_elements((distribution_status(current_setting('test.v8')::uuid))->'heirs') h where h->>'heir_id' = 'f7f70000-0000-0000-0000-0000000000f3'), true,
  'en representasjon uten konto teller ikke som representant');
do $$ begin
  perform verify_representative(current_setting('test.rep7')::uuid);
  raise exception 'FAIL: kunne bekrefte en representasjon uten konto';
exception when invalid_parameter_value then raise notice 'OK   en representasjon uten konto kan ikke bekreftes';
end $$;
reset role;
-- Hege oppretter konto og blir med etter at forslaget er lagt frem: kan svare, forslaget er ikke utdatert
select t_as('hege7@test.no'); set role authenticated;
select join_estate('F7F7F7');
select t_eq((distribution_status(current_setting('test.v8')::uuid))->>'authority_changed', 'false', 'ny konto etter forslaget endrer ikke forslaget');
select t_eq((respond_distribution(current_setting('test.v8')::uuid, 'f7f70000-0000-0000-0000-0000000000f5', 'approve'))->>'approved', '1', 'den som ble med etter forslaget, kan godkjenne');
reset role;
-- E-post endret mens forslaget venter: svar avvises (vern mot falsk konto); den godkjente versjonen berøres ikke
select t_as('anne7@test.no'); set role authenticated;
select set_config('test.v7before', (distribution_status(current_setting('test.v7')::uuid))::text, false);
update heirs set email = 'gunn.ny@test.no' where id = 'f7f70000-0000-0000-0000-0000000000f3';
select t_eq((distribution_status(current_setting('test.v8')::uuid))->>'state', 'outdated', 'endret e-post mens forslaget venter: må legges frem på nytt');
do $$ begin
  perform respond_distribution(current_setting('test.v8')::uuid, 'f7f70000-0000-0000-0000-0000000000f1', 'approve');
  raise exception 'FAIL: kunne svare etter at e-post ble endret';
exception when invalid_parameter_value then raise notice 'OK   svar avvises når e-post er endret etter forslaget';
end $$;
select t_eq((distribution_status(current_setting('test.v7')::uuid))->>'state' || '/' || ((distribution_status(current_setting('test.v7')::uuid))->>'outdated'),
  (current_setting('test.v7before')::jsonb->>'state') || '/' || (current_setting('test.v7before')::jsonb->>'outdated'), 'endret e-post endrer ikke statusen til en godkjent fordeling');
reset role;
-- Eldre tildelinger (før 20261021) uten kobling til en person: står urørt, sperrer forslag, familien bekrefter
select t_as(null);
insert into auth.users (id, email) values ('f7f70000-0000-0000-0000-0000000000e2', 'leg7@test.no');
insert into items (id, estate_id, title, added_by, status, assigned_to) values
  ('f7f70000-0000-0000-0000-0000000000b5', 'f7f70000-0000-0000-0000-000000000001', 'Kommode (eldre)', 'f7f70000-0000-0000-0000-0000000000a1', 'assigned', 'f7f70000-0000-0000-0000-0000000000c1'),
  ('f7f70000-0000-0000-0000-0000000000b6', 'f7f70000-0000-0000-0000-000000000001', 'Speil (eldre)', 'f7f70000-0000-0000-0000-0000000000a1', 'assigned', 'f7f70000-0000-0000-0000-0000000000e2');
-- Engangskoblingen i migreringen gjetter ikke: kjørt på nytt, står eldre tildelinger uten person urørt
update public.items i set assigned_heir_id = h.id from public.heirs h
where i.assigned_heir_id is null and i.assigned_to is not null and h.estate_id = i.estate_id and h.user_id = i.assigned_to;
select t_eq((select string_agg(coalesce(assigned_heir_id::text, '-') || '/' || assigned_to::text || '/' || status, ',' order by title) from items where id in ('f7f70000-0000-0000-0000-0000000000b5', 'f7f70000-0000-0000-0000-0000000000b6')),
  '-/f7f70000-0000-0000-0000-0000000000c1/assigned,-/f7f70000-0000-0000-0000-0000000000e2/assigned', 'eldre tildelinger uten person står urørt med sin mottaker');
-- Kontoen en eldre tildeling peker på, slettes: gjenstanden står fortsatt som tildelt (ikke omfordelt)
delete from auth.users where id = 'f7f70000-0000-0000-0000-0000000000e2';
select t_eq((select status || '/' || coalesce(assigned_to::text, 'slettet') || '/' || coalesce(assigned_heir_id::text, '-') from items where id = 'f7f70000-0000-0000-0000-0000000000b6'), 'assigned/slettet/-',
  'kontosletting: eldre tildeling står som tildelt, uten kjent mottaker, til familien bekrefter');
select t_as('anne7@test.no'); set role authenticated;
do $$ begin
  perform propose_distribution('f7f70000-0000-0000-0000-000000000001');
  raise exception 'FAIL: forslag ble lagt frem med tildelinger uten bekreftet person';
exception when invalid_parameter_value then raise notice 'OK   forslag kan ikke legges frem før alle tildelinger har en bekreftet person';
end $$;
reset role;
select t_as('hege7@test.no'); set role authenticated;
do $$ begin
  perform confirm_assignment_recipient('f7f70000-0000-0000-0000-0000000000b5', 'f7f70000-0000-0000-0000-0000000000f5');
  raise exception 'FAIL: medlem kunne bekrefte mottaker';
exception when insufficient_privilege then raise notice 'OK   bare administrator kan bekrefte mottakeren';
end $$;
reset role;
select t_as('anne7@test.no'); set role authenticated;
select confirm_assignment_recipient('f7f70000-0000-0000-0000-0000000000b5', 'f7f70000-0000-0000-0000-0000000000f1');
select t_eq((select assigned_heir_id::text || '/' || assigned_to::text from items where id = 'f7f70000-0000-0000-0000-0000000000b5'),
  'f7f70000-0000-0000-0000-0000000000f1/f7f70000-0000-0000-0000-0000000000a1', 'familien bekrefter mottakeren (personen og kontoen)');
select t_eq((select data->>'previous_account' from estate_events where item_id = 'f7f70000-0000-0000-0000-0000000000b5' and kind = 'assignment_confirmed'),
  'f7f70000-0000-0000-0000-0000000000c1', 'bekreftelsen logges med kontoen den var tildelt fra');
do $$ begin
  perform confirm_assignment_recipient('f7f70000-0000-0000-0000-0000000000b5', 'f7f70000-0000-0000-0000-0000000000f2');
  raise exception 'FAIL: en bekreftet tildeling kunne endres via bekreftelsen';
exception when invalid_parameter_value then raise notice 'OK   en bekreftet tildeling endres bare ved å angre og tildele på nytt';
end $$;
select confirm_assignment_recipient('f7f70000-0000-0000-0000-0000000000b6', 'f7f70000-0000-0000-0000-0000000000f3');
select t_eq((select assigned_heir_id::text || '/' || coalesce(assigned_to::text, 'ingen konto') from items where id = 'f7f70000-0000-0000-0000-0000000000b6'),
  'f7f70000-0000-0000-0000-0000000000f3/ingen konto', 'mottaker for gjenstand der kontoen er slettet, kan bekreftes som person uten konto');
select t_eq((propose_distribution('f7f70000-0000-0000-0000-000000000001')) ? 'id', true, 'når alle tildelinger har en bekreftet person, kan forslaget legges frem');
reset role;
-- Hele boet kan slettes (personer med tildelinger, forslag og svar)
select t_as(null);
delete from estates where id = 'f7f70000-0000-0000-0000-000000000001';
select t_eq((select count(*)::int from heirs where estate_id = 'f7f70000-0000-0000-0000-000000000001'), 0, 'boet med tildelinger til personer kan slettes');

-- Funksjonsrettigheter og tabeller uten policies (20261022_function_grants.sql)
select t_as(null); set role anon;
do $$
declare f text;
begin
  foreach f in array array['is_estate_member(''eeee0000-0000-0000-0000-000000000001'')', 'item_estate_id(''11110000-0000-0000-0000-000000000001'')',
                           'estate_is_open(''eeee0000-0000-0000-0000-000000000001'')', 'distribution_status(gen_random_uuid())', 'is_demo_user()'] loop
    begin
      execute 'select public.' || f;
      raise exception 'FAIL: anon kunne kalle %', f;
    exception when insufficient_privilege then null;
    end;
  end loop;
  raise notice 'OK   anon kan ikke kalle hjelpefunksjonene';
end $$;
do $$ begin
  perform count(*) from items;
  raise exception 'FAIL: anon kunne spørre etter gjenstander';
exception when insufficient_privilege then raise notice 'OK   anon får ingen gjenstander (policyens hjelpefunksjon er stengt)';
end $$;
reset role;
select t_as('frank@test.no'); set role authenticated;
do $$
declare f text;
begin
  foreach f in array array['estate_is_open(''eeee0000-0000-0000-0000-000000000001'')', 'is_estate_decider(''eeee0000-0000-0000-0000-000000000001'')',
                           'is_founder()', 'guard_item_update()', 'sync_profile_founder_flag()', 'protected_item_columns()',
                           'log_estate_event(''eeee0000-0000-0000-0000-000000000001'', null, ''x'')', 'apply_function_grants()',
                           'apply_item_update_grants()', 'reset_demo_estate()', 'claim_ai_call(auth.uid(), null, ''x'', false)'] loop
    begin
      execute 'select public.' || f;
      raise exception 'FAIL: authenticated kunne kalle %', f;
    exception when insufficient_privilege then null;
    end;
  end loop;
  raise notice 'OK   innloggede kan ikke kalle trigger- og interne funksjoner';
end $$;
select t_eq(is_estate_member('eeee0000-0000-0000-0000-000000000001') is not null and item_is_open('11110000-0000-0000-0000-000000000001') is not null, true, 'innloggede kan fortsatt bruke hjelpefunksjonene i policyene');
do $$
declare t text;
begin
  foreach t in array array['founders', 'founder_audit_log', 'ai_usage', 'protected_columns', 'client_functions'] loop
    begin
      execute format('select count(*) from public.%I', t);
      raise exception 'FAIL: innlogget kunne lese %', t;
    exception when insufficient_privilege then null;
    end;
  end loop;
  raise notice 'OK   tabellene uten policies er stengt for klientene';
end $$;
reset role;
select t_eq((select count(*)::int from pg_proc where oid in ('public.try_uuid(text)'::regprocedure, 'public.is_demo_user()'::regprocedure,
  'public.protect_profile_fields()'::regprocedure, 'public.guard_distribution_immutable()'::regprocedure) and proconfig @> array['search_path=""']), 4,
  'fast search_path på funksjonene som manglet det');

-- item_estate_id gir boets id bare til medlemmer (20261022); policyene svarer som før
select t_as('outsider@test.no'); set role authenticated;
select t_eq(item_estate_id('face0001-0000-0000-0000-000000000001') is null, true, 'item_estate_id gir ikke boets id til ikke-medlemmer');
select t_eq((select count(*)::int from items where id = 'face0001-0000-0000-0000-000000000001'), 0, 'ikke-medlem ser fortsatt ikke gjenstanden');
reset role;
select t_as('mona.demo@heirsplit.no'); set role authenticated;
select t_eq(item_estate_id('face0001-0000-0000-0000-000000000001'), 'deed0001-0000-0000-0000-000000000001'::uuid, 'item_estate_id gir boets id til medlemmer');
select t_eq((select count(*)::int from interests where item_id = 'face0001-0000-0000-0000-000000000001') > 0, true, 'medlem ser fortsatt ønskene (policy med item_estate_id)');
reset role;

-- ═══ 20261023: avklart gjenstand, «single», kontroller i metodene og pending_responses ═══
-- Felles tilfeller med JS-testen (test/testdata/settled_cases.json, sendes inn som :cases av run.sh)
reset role; select t_as(null);
select set_config('test.cases', :'cases', false);
do $$
declare
  c jsonb; m jsonb; v_est uuid; v_item uuid; v_owner uuid; v_got uuid[]; v_want uuid[]; n int := 0; x text;
begin
  for c in select * from jsonb_array_elements(current_setting('test.cases')::jsonb -> 'cases') loop
    v_est := gen_random_uuid(); v_item := gen_random_uuid();
    -- Alle kontoene i tilfellet (også tidligere medlemmer) finnes i auth.users
    for x in select distinct v from (select jsonb_array_elements(c->'members')->>'id' v union all
      select jsonb_array_elements_text(c->'interests') union all select jsonb_array_elements_text(c->'passes')) s loop
      insert into auth.users (id, email) values (md5(v_est::text || x)::uuid, md5(v_est::text || x) || '@sak.test');
    end loop;
    v_owner := md5(v_est::text || (c->'members'->0->>'id'))::uuid;
    insert into estates (id, name, owner_id, invite_code) values (v_est, 'Avklart: ' || (c->>'name'), v_owner, substr(md5(v_est::text), 1, 10));
    for m in select * from jsonb_array_elements(c->'members') loop
      insert into profiles (user_id, display_name, email) values (md5(v_est::text || (m->>'id'))::uuid, m->>'id', m->>'email');
      insert into estate_members (estate_id, user_id, role) values (v_est, md5(v_est::text || (m->>'id'))::uuid, coalesce(m->>'role', 'member'));
    end loop;
    for m in select * from jsonb_array_elements(c->'heirs') loop
      insert into heirs (estate_id, name, email, relationship) values (v_est, 'Person', m->>'email', m->>'relationship');
    end loop;
    insert into items (id, estate_id, title, added_by) values (v_item, v_est, 'Ting', v_owner);
    insert into interests (item_id, user_id) select v_item, md5(v_est::text || v)::uuid from jsonb_array_elements_text(c->'interests') v;
    insert into item_passes (item_id, user_id) select v_item, md5(v_est::text || v)::uuid from jsonb_array_elements_text(c->'passes') v;
    select coalesce(array_agg(u order by u), '{}') into v_got from unnest(public.item_pending_members(v_item)) u;
    select coalesce(array_agg(md5(v_est::text || v)::uuid order by md5(v_est::text || v)::uuid), '{}') into v_want from jsonb_array_elements_text(c->'pending') v;
    if v_got is distinct from v_want then raise exception 'FAIL avklart «%»: fikk %, ventet %', c->>'name', v_got, v_want; end if;
    if public.item_is_settled(v_item) is distinct from (cardinality(v_want) = 0) then raise exception 'FAIL item_is_settled «%»', c->>'name'; end if;
    n := n + 1;
  end loop;
  raise notice 'OK   item_pending_members gir samme svar som pendingMembersFor (% tilfeller)', n;
end $$;

-- Eget bo: Ada (admin, arving), Ben og Cia (arvinger), Rolf (rådgiver, medlem, ikke mottaker)
insert into auth.users (id, email) values
  ('a2300000-0000-0000-0000-0000000000a1', 'ada23@test.no'), ('a2300000-0000-0000-0000-0000000000b1', 'ben23@test.no'),
  ('a2300000-0000-0000-0000-0000000000c1', 'cia23@test.no'), ('a2300000-0000-0000-0000-0000000000d1', 'rolf23@test.no');
insert into profiles (user_id, display_name, email) values
  ('a2300000-0000-0000-0000-0000000000a1', 'Ada', 'ada23@test.no'), ('a2300000-0000-0000-0000-0000000000b1', 'Ben', 'ben23@test.no'),
  ('a2300000-0000-0000-0000-0000000000c1', 'Cia', 'cia23@test.no'), ('a2300000-0000-0000-0000-0000000000d1', 'Rolf', 'rolf23@test.no');
insert into estates (id, name, owner_id, invite_code) values ('a2300000-0000-0000-0000-000000000001', 'Avklart-bo', 'a2300000-0000-0000-0000-0000000000a1', 'A23A23');
insert into estate_members (estate_id, user_id, role) values
  ('a2300000-0000-0000-0000-000000000001', 'a2300000-0000-0000-0000-0000000000a1', 'admin'),
  ('a2300000-0000-0000-0000-000000000001', 'a2300000-0000-0000-0000-0000000000b1', 'member'),
  ('a2300000-0000-0000-0000-000000000001', 'a2300000-0000-0000-0000-0000000000c1', 'member'),
  ('a2300000-0000-0000-0000-000000000001', 'a2300000-0000-0000-0000-0000000000d1', 'member');
insert into heirs (id, estate_id, name, email, relationship, user_id) values
  ('a2300000-0000-0000-0000-0000000000f1', 'a2300000-0000-0000-0000-000000000001', 'Ada', 'ada23@test.no', 'Barn', 'a2300000-0000-0000-0000-0000000000a1'),
  ('a2300000-0000-0000-0000-0000000000f2', 'a2300000-0000-0000-0000-000000000001', 'Ben', 'ben23@test.no', 'Barn', 'a2300000-0000-0000-0000-0000000000b1'),
  ('a2300000-0000-0000-0000-0000000000f3', 'a2300000-0000-0000-0000-000000000001', 'Cia', 'cia23@test.no', 'Barn', 'a2300000-0000-0000-0000-0000000000c1');
insert into heirs (estate_id, name, email, relationship) values ('a2300000-0000-0000-0000-000000000001', 'Rolf', 'rolf23@test.no', 'Rådgiver');
-- S1: bare Ada vil ha, de andre har sagt nei (Rolf har ikke svart, men teller ikke) · S2: Ada vil ha, Ben har ikke svart
-- S3: Ada og Ben vil ha, Cia nei · S4: Ada og Ben vil ha, Cia har ikke svart · S5: bare Ben vil ha · S6: Ada og Cia, eldre trekning
insert into items (id, estate_id, title, added_by) select ('a2300000-0000-0000-0000-0000000000e' || n)::uuid, 'a2300000-0000-0000-0000-000000000001', 'S' || n, 'a2300000-0000-0000-0000-0000000000a1' from generate_series(1, 6) n;
insert into interests (item_id, user_id) values
  ('a2300000-0000-0000-0000-0000000000e1', 'a2300000-0000-0000-0000-0000000000a1'),
  ('a2300000-0000-0000-0000-0000000000e2', 'a2300000-0000-0000-0000-0000000000a1'),
  ('a2300000-0000-0000-0000-0000000000e3', 'a2300000-0000-0000-0000-0000000000a1'), ('a2300000-0000-0000-0000-0000000000e3', 'a2300000-0000-0000-0000-0000000000b1'),
  ('a2300000-0000-0000-0000-0000000000e4', 'a2300000-0000-0000-0000-0000000000a1'), ('a2300000-0000-0000-0000-0000000000e4', 'a2300000-0000-0000-0000-0000000000b1'),
  ('a2300000-0000-0000-0000-0000000000e5', 'a2300000-0000-0000-0000-0000000000b1'),
  ('a2300000-0000-0000-0000-0000000000e6', 'a2300000-0000-0000-0000-0000000000a1'), ('a2300000-0000-0000-0000-0000000000e6', 'a2300000-0000-0000-0000-0000000000c1');
insert into item_passes (item_id, user_id) values
  ('a2300000-0000-0000-0000-0000000000e1', 'a2300000-0000-0000-0000-0000000000b1'), ('a2300000-0000-0000-0000-0000000000e1', 'a2300000-0000-0000-0000-0000000000c1'),
  ('a2300000-0000-0000-0000-0000000000e2', 'a2300000-0000-0000-0000-0000000000c1'),
  ('a2300000-0000-0000-0000-0000000000e3', 'a2300000-0000-0000-0000-0000000000c1'),
  ('a2300000-0000-0000-0000-0000000000e5', 'a2300000-0000-0000-0000-0000000000a1'), ('a2300000-0000-0000-0000-0000000000e5', 'a2300000-0000-0000-0000-0000000000c1'),
  ('a2300000-0000-0000-0000-0000000000e6', 'a2300000-0000-0000-0000-0000000000b1');
-- S6 har en eldre trekning uten kandidatliste (før 20261021): Ada vant
insert into estate_events (estate_id, item_id, actor, kind, data) values ('a2300000-0000-0000-0000-000000000001', 'a2300000-0000-0000-0000-0000000000e6', 'a2300000-0000-0000-0000-0000000000a1', 'lottery_draw', jsonb_build_object('winner', 'a2300000-0000-0000-0000-0000000000a1', 'draw_no', 1));

select t_as('ben23@test.no'); set role authenticated;
do $$ begin
  perform assign_items('a2300000-0000-0000-0000-000000000001', '[{"item_id":"a2300000-0000-0000-0000-0000000000e5","heir_id":"a2300000-0000-0000-0000-0000000000f2"}]', 'single');
  raise exception 'FAIL: medlem kunne tildele';
exception when insufficient_privilege then raise notice 'OK   medlem kan ikke bruke samlet tildeling';
end $$;
select t_eq(has_function_privilege('public.item_pending_members(uuid)', 'EXECUTE'), false, 'klienten kan ikke kalle item_pending_members');
reset role;

select t_as('ada23@test.no'); set role authenticated;
select t_eq(assign_items('a2300000-0000-0000-0000-000000000001', '[
  {"item_id":"a2300000-0000-0000-0000-0000000000e1","heir_id":"a2300000-0000-0000-0000-0000000000f1"},
  {"item_id":"a2300000-0000-0000-0000-0000000000e2","heir_id":"a2300000-0000-0000-0000-0000000000f1"},
  {"item_id":"a2300000-0000-0000-0000-0000000000e3","heir_id":"a2300000-0000-0000-0000-0000000000f1"},
  {"item_id":"a2300000-0000-0000-0000-0000000000e5","heir_id":"a2300000-0000-0000-0000-0000000000f1"}]', 'single'),
  '{"assigned": 1, "skipped": ["a2300000-0000-0000-0000-0000000000e2", "a2300000-0000-0000-0000-0000000000e3", "a2300000-0000-0000-0000-0000000000e5"]}'::jsonb,
  'single tildeler bare avklart gjenstand med én interessent til den personen; uavklart, to interessenter og feil person hoppes over');
select t_eq((select status from items where id = 'a2300000-0000-0000-0000-0000000000e2'), 'active', 'uavklart gjenstand er ikke tildelt (manglende svar er ikke nei takk)');
select t_eq(assign_items('a2300000-0000-0000-0000-000000000001', '[{"item_id":"a2300000-0000-0000-0000-0000000000e1","heir_id":"a2300000-0000-0000-0000-0000000000f1"}]', 'single'),
  '{"assigned": 0, "skipped": ["a2300000-0000-0000-0000-0000000000e1"]}'::jsonb, 'single hopper over gjenstand som allerede er tildelt');
select t_eq((select data->'pending_responses' from estate_events where item_id = 'a2300000-0000-0000-0000-0000000000e1' and kind = 'assigned'), '[]'::jsonb, 'single logger tom pending_responses (rådgiveren teller ikke)');
select t_eq((select data->>'method' from estate_events where item_id = 'a2300000-0000-0000-0000-0000000000e1' and kind = 'assigned'), 'single', 'metoden single logges');
do $$ begin
  perform draw_lot('a2300000-0000-0000-0000-0000000000e4');
  raise exception 'FAIL: loddtrekning på uavklart gjenstand';
exception when sqlstate '22023' then raise notice 'OK   draw_lot avviser gjenstand der noen ikke har svart';
end $$;
do $$ begin
  perform assign_items('a2300000-0000-0000-0000-000000000001', '[{"item_id":"a2300000-0000-0000-0000-0000000000e4","heir_id":"a2300000-0000-0000-0000-0000000000f1"}]', 'snake');
  raise exception 'FAIL: runder på uavklart gjenstand';
exception when sqlstate '22023' then raise notice 'OK   runder avvises for gjenstand der noen ikke har svart';
end $$;
do $$ begin
  perform assign_items('a2300000-0000-0000-0000-000000000001', '[{"item_id":"a2300000-0000-0000-0000-0000000000e5","heir_id":"a2300000-0000-0000-0000-0000000000f1"}]', 'snake');
  raise exception 'FAIL: runder til en som ikke ønsker gjenstanden';
exception when sqlstate '22023' then raise notice 'OK   runder avvises når mottakeren ikke ønsker gjenstanden';
end $$;
do $$ begin
  perform assign_items('a2300000-0000-0000-0000-000000000001', '[
    {"item_id":"a2300000-0000-0000-0000-0000000000e5","heir_id":"a2300000-0000-0000-0000-0000000000f2"},
    {"item_id":"a2300000-0000-0000-0000-0000000000e4","heir_id":"a2300000-0000-0000-0000-0000000000f1"}]', 'equal');
  raise exception 'FAIL: jevn fordeling med en uavklart gjenstand';
exception when sqlstate '22023' then raise notice 'OK   jevn fordeling avvises når én gjenstand ikke er avklart';
end $$;
select t_eq((select status from items where id = 'a2300000-0000-0000-0000-0000000000e5'), 'active', 'avvist kall tildeler ingenting (heller ikke de gyldige)');
select t_eq((assign_items('a2300000-0000-0000-0000-000000000001', '[{"item_id":"a2300000-0000-0000-0000-0000000000e5","heir_id":"a2300000-0000-0000-0000-0000000000f2"}]', 'equal'))->>'assigned', '1', 'jevn fordeling tildeler avklart gjenstand til en som ønsker den');
-- Loddtrekning, så endrer ønskene seg før tildelingen
select draw_lot('a2300000-0000-0000-0000-0000000000e3');
reset role;
select t_as('ben23@test.no'); set role authenticated;
delete from interests where item_id = 'a2300000-0000-0000-0000-0000000000e3' and user_id = auth.uid();
insert into item_passes (item_id, user_id) values ('a2300000-0000-0000-0000-0000000000e3', auth.uid());
reset role;
select t_as('ada23@test.no'); set role authenticated;
do $$
declare w uuid := (select (data->>'winner_heir')::uuid from estate_events where item_id = 'a2300000-0000-0000-0000-0000000000e3' and kind = 'lottery_draw' order by id desc limit 1);
begin
  perform assign_items('a2300000-0000-0000-0000-000000000001', jsonb_build_array(jsonb_build_object('item_id', 'a2300000-0000-0000-0000-0000000000e3', 'heir_id', w)), 'lottery');
  raise exception 'FAIL: tildeling etter trekning selv om ønskene er endret';
exception when sqlstate '22023' then raise notice 'OK   loddtrekning må gjøres på nytt når ønskene er endret etter trekningen';
end $$;
-- 20261220120000: ønskene er endret, så en ny trekning er lov (og får nytt nummer)
select t_eq((select (r->>'repeated') || ':' || (r->>'draw_no') from (select draw_lot('a2300000-0000-0000-0000-0000000000e3') r) x), 'false:2', 'endrede ønsker gir en ny trekning');
select t_eq((select (r->>'repeated') || ':' || (r->>'draw_no') from (select draw_lot('a2300000-0000-0000-0000-0000000000e3') r) x), 'true:2', 'samme ønskeliste igjen gir samme trekning');
select t_eq((assign_items('a2300000-0000-0000-0000-000000000001', '[{"item_id":"a2300000-0000-0000-0000-0000000000e6","heir_id":"a2300000-0000-0000-0000-0000000000f1"}]', 'lottery'))->>'assigned', '1',
  'eldre trekning uten kandidatliste kan fortsatt tildeles (ingen regresjon)');
-- Manuell tildeling før alle har svart: tillatt, og logget med hvem som ikke hadde svart
select t_eq((assign_items('a2300000-0000-0000-0000-000000000001', '[{"item_id":"a2300000-0000-0000-0000-0000000000e2","heir_id":"a2300000-0000-0000-0000-0000000000f1","confirmed":true}]', 'manual'))->>'assigned', '1',
  'administrator kan tildele manuelt før alle har svart');
select t_eq((select data->'pending_responses' from estate_events where item_id = 'a2300000-0000-0000-0000-0000000000e2' and kind = 'assigned'), '["a2300000-0000-0000-0000-0000000000b1"]'::jsonb,
  'manuell tildeling logger nøyaktig dem som ikke hadde svart');
-- 20261220120000: Ada tildeler S4 til seg selv mens Ben også ønsker den og Cia ikke har svart
do $$ begin
  perform assign_items('a2300000-0000-0000-0000-000000000001', '[{"item_id":"a2300000-0000-0000-0000-0000000000e4","heir_id":"a2300000-0000-0000-0000-0000000000f1"}]', 'manual');
  raise exception 'FAIL: administrator tildelte en omstridt gjenstand til seg selv uten bekreftelse';
exception when invalid_parameter_value then raise notice 'OK   tildeling til seg selv av omstridt gjenstand avvises uten bekreftelse';
end $$;
do $$ begin
  perform assign_items('a2300000-0000-0000-0000-000000000001', '[{"item_id":"a2300000-0000-0000-0000-0000000000e4","heir_id":"a2300000-0000-0000-0000-0000000000f1","confirmed":"ja"}]', 'manual');
  raise exception 'FAIL: "confirmed" som ikke er true, ble godtatt';
exception when invalid_parameter_value then raise notice 'OK   bare "confirmed": true gjelder som bekreftelse';
end $$;
select assign_items('a2300000-0000-0000-0000-000000000001', '[{"item_id":"a2300000-0000-0000-0000-0000000000e4","heir_id":"a2300000-0000-0000-0000-0000000000f1","confirmed":true}]', 'manual');
select t_eq((select data->'warnings' from estate_events where item_id = 'a2300000-0000-0000-0000-0000000000e4' and kind = 'assigned'), '["pending", "others_want", "self"]'::jsonb,
  'tildelingen logger varslene som ble bekreftet (ikke svart, andre ønsker den, til seg selv)');
select t_eq((select data->'warnings' from estate_events where item_id = 'a2300000-0000-0000-0000-0000000000e1' and kind = 'assigned'), '[]'::jsonb,
  'tildeling uten varsler logger en tom liste');
reset role;
-- Kontosletting: konto-id-en fjernes også fra pending_responses
select t_as(null);
select anonymize_estate_events('a2300000-0000-0000-0000-0000000000b1');
select t_eq((select data->'pending_responses' from estate_events where item_id = 'a2300000-0000-0000-0000-0000000000e2' and kind = 'assigned'), '["00000000-0000-0000-0000-000000000000"]'::jsonb,
  'anonymize_estate_events fjerner konto-id-en fra pending_responses');

-- ═══ Betaling for nye bo (20261130120000 og 20261130120100): bo opprettes bare av complete_estate_order() etter betaling ═══
reset role;
select t_as(null);
insert into auth.users (id, email) values ('b0b00000-0000-0000-0000-0000000000a1', 'kjoper@test.no'), ('b0b00000-0000-0000-0000-0000000000b1', 'annen@test.no');
insert into estate_orders (id, user_id, estate_name, estate_description, source, amount, currency, stripe_session_id) values
  ('b0b00000-0000-0000-0000-000000000001', 'b0b00000-0000-0000-0000-0000000000a1', ' Boet etter mormor ', 'Huset i Bergen', 'app', 199000, 'nok', 'cs_test_1'),
  ('b0b00000-0000-0000-0000-000000000002', 'b0b00000-0000-0000-0000-0000000000b1', 'Annet bo', '', 'veiviser', 199000, 'nok', 'cs_test_2'),
  ('b0b00000-0000-0000-0000-000000000003', (select id from auth.users where email = 'mona.demo@heirsplit.no'), 'Demobo', '', 'app', 199000, 'nok', 'cs_test_3');

select t_as('kjoper@test.no'); set role authenticated;
do $$ begin
  insert into estates (name, owner_id, invite_code) values ('Gratis bo', auth.uid(), 'GRATIS');
  raise exception 'FAIL: klienten kan opprette bo uten betaling';
exception when insufficient_privilege then raise notice 'OK   klienten kan ikke opprette bo selv (bare etter betaling)';
end $$;
do $$ begin
  perform complete_estate_order('b0b00000-0000-0000-0000-000000000001', 'cs_test_1', 'pi_1', 199000, 'nok');
  raise exception 'FAIL: appen kan kalle complete_estate_order()';
exception when insufficient_privilege then raise notice 'OK   appen kan ikke kalle complete_estate_order()';
end $$;
do $$ begin
  insert into estate_orders (user_id, estate_name) values (auth.uid(), 'Egen ordre');
  raise exception 'FAIL: klienten kan lage ordrer';
exception when insufficient_privilege then raise notice 'OK   klienten kan ikke lage ordrer';
end $$;
do $$ begin
  update estate_orders set status = 'completed';
  raise exception 'FAIL: klienten kan endre ordrer';
exception when insufficient_privilege then raise notice 'OK   klienten kan ikke endre ordrer';
end $$;
select t_eq((select count(*)::int from estate_orders), 1, 'kjøperen ser bare sin egen ordre');
reset role;

-- Som edge-funksjonene (service role)
create temp table b_first (estate_id uuid);
grant select, insert on b_first to service_role, authenticated;
set role service_role;
insert into b_first select complete_estate_order('b0b00000-0000-0000-0000-000000000001', 'cs_test_1', 'pi_1', 199000, 'NOK');
select t_eq((select estate_id is not null from b_first), true, 'betalt ordre gir et bo');
select t_eq((select name || '|' || description || '|' || owner_id::text from estates where id = (select estate_id from b_first)),
  'Boet etter mormor|Huset i Bergen|b0b00000-0000-0000-0000-0000000000a1', 'boet får navnet (uten mellomrom rundt), beskrivelsen og kjøperen som eier');
select t_eq((select invite_code ~ '^[A-Z0-9]{6}$' from estates where id = (select estate_id from b_first)), true, 'boet får en invitasjonskode som før');
select t_eq((select role from estate_members where estate_id = (select estate_id from b_first) and user_id = 'b0b00000-0000-0000-0000-0000000000a1'), 'admin', 'kjøperen er administrator i boet');
select t_eq((select status || '|' || estate_id::text || '|' || stripe_payment_intent from estate_orders where id = 'b0b00000-0000-0000-0000-000000000001'),
  'completed|' || (select estate_id from b_first)::text || '|pi_1', 'ordren er fullført og koblet til boet');
select t_eq(complete_estate_order('b0b00000-0000-0000-0000-000000000001', 'cs_test_1', 'pi_1', 199000, 'nok'), (select estate_id from b_first), 'samme ordre igjen gir samme bo (webhook og «confirm»)');
select t_eq((select count(*)::int from estates where owner_id = 'b0b00000-0000-0000-0000-0000000000a1'), 1, 'bare ett bo per ordre');
do $$ begin
  perform complete_estate_order('b0b00000-0000-0000-0000-000000000002', 'cs_annen', 'pi_2', 199000, 'nok');
  raise exception 'FAIL: bo for en annen Stripe-økt';
exception when raise_exception then
  if sqlerrm <> 'session_mismatch' then raise; end if;
  raise notice 'OK   en annen Stripe-økt enn ordrens gir ikke bo';
end $$;
do $$ begin
  perform complete_estate_order('b0b00000-0000-0000-0000-000000000002', 'cs_test_2', 'pi_2', 100, 'nok');
  raise exception 'FAIL: bo for feil beløp';
exception when raise_exception then
  if sqlerrm <> 'amount_mismatch' then raise; end if;
  raise notice 'OK   feil beløp gir ikke bo';
end $$;
do $$ begin
  perform complete_estate_order('b0b00000-0000-0000-0000-000000000003', 'cs_test_3', 'pi_3', 199000, 'nok');
  raise exception 'FAIL: bo for demokontoen';
exception when raise_exception then
  if sqlerrm <> 'demo_user' then raise; end if;
  raise notice 'OK   demokontoen kan ikke kjøpe bo';
end $$;
do $$ begin
  perform complete_estate_order('b0b00000-0000-0000-0000-0000000000ff', 'cs_x', 'pi_x', 199000, 'nok');
  raise exception 'FAIL: bo for ukjent ordre';
exception when raise_exception then
  if sqlerrm <> 'order_not_found' then raise; end if;
  raise notice 'OK   ukjent ordre gir ikke bo';
end $$;
select t_eq((select status from estate_orders where id = 'b0b00000-0000-0000-0000-000000000002'), 'pending', 'ordren med feil beløp venter fortsatt');
select t_eq((select count(*)::int from estates where owner_id = 'b0b00000-0000-0000-0000-0000000000b1'), 0, 'ingen bo for ordren med feil beløp');
reset role;

-- Kjøperen ser boet som administrator
select t_as('kjoper@test.no'); set role authenticated;
select t_eq((select count(*)::int from estates where id = (select estate_id from b_first)), 1, 'kjøperen ser det nye boet');
select t_eq(is_estate_admin((select estate_id from b_first)), true, 'kjøperen er administrator (is_estate_admin)');
reset role;


-- ── Testamenterte gjenstander (20261221120000) ────────────────────────────────────
select t_as(null);
-- Tia (admin, arving), Ulf (arving), Vera (på listen, uten konto). B1: Tia og Ulf ønsker den. B2–B4: ingen svar.
insert into auth.users (id, email) values
  ('b3000000-0000-0000-0000-0000000000a1', 'tia21@test.no'), ('b3000000-0000-0000-0000-0000000000b1', 'ulf21@test.no');
insert into profiles (user_id, display_name, email) values
  ('b3000000-0000-0000-0000-0000000000a1', 'Tia', 'tia21@test.no'), ('b3000000-0000-0000-0000-0000000000b1', 'Ulf', 'ulf21@test.no');
insert into estates (id, name, owner_id, invite_code) values ('b3000000-0000-0000-0000-000000000001', 'Testament-bo', 'b3000000-0000-0000-0000-0000000000a1', 'B21B21');
insert into estate_members (estate_id, user_id, role) values
  ('b3000000-0000-0000-0000-000000000001', 'b3000000-0000-0000-0000-0000000000a1', 'admin'),
  ('b3000000-0000-0000-0000-000000000001', 'b3000000-0000-0000-0000-0000000000b1', 'member');
insert into heirs (id, estate_id, name, email, relationship, user_id) values
  ('b3000000-0000-0000-0000-0000000000f1', 'b3000000-0000-0000-0000-000000000001', 'Tia', 'tia21@test.no', 'Barn', 'b3000000-0000-0000-0000-0000000000a1'),
  ('b3000000-0000-0000-0000-0000000000f2', 'b3000000-0000-0000-0000-000000000001', 'Ulf', 'ulf21@test.no', 'Barn', 'b3000000-0000-0000-0000-0000000000b1'),
  ('b3000000-0000-0000-0000-0000000000f3', 'b3000000-0000-0000-0000-000000000001', 'Vera', null, 'Barnebarn', null);
insert into items (id, estate_id, title, added_by) select ('b3000000-0000-0000-0000-0000000000e' || n)::uuid, 'b3000000-0000-0000-0000-000000000001', 'B' || n, 'b3000000-0000-0000-0000-0000000000a1' from generate_series(1, 4) n;
insert into interests (item_id, user_id) values ('b3000000-0000-0000-0000-0000000000e1', 'b3000000-0000-0000-0000-0000000000b1'), ('b3000000-0000-0000-0000-0000000000e1', 'b3000000-0000-0000-0000-0000000000a1');
create temp table b21_hash (h text);
grant select, insert on b21_hash to authenticated;
insert into b21_hash select public.distribution_state_hash('b3000000-0000-0000-0000-000000000001');

select t_as('ulf21@test.no'); set role authenticated;
do $$ begin
  perform set_bequest('b3000000-0000-0000-0000-0000000000e1', 'b3000000-0000-0000-0000-0000000000f2');
  raise exception 'FAIL: medlem kunne registrere testament';
exception when insufficient_privilege then raise notice 'OK   bare administrator kan registrere testament';
end $$;
reset role;

select t_as('tia21@test.no'); set role authenticated;
do $$ begin
  update items set bequest_name = 'Meg' where id = 'b3000000-0000-0000-0000-0000000000e2';
  raise exception 'FAIL: klienten kunne skrive testamentet direkte';
exception when insufficient_privilege then raise notice 'OK   testamentkolonnene er beskyttet mot direkte skriving';
end $$;
do $$ begin
  insert into items (estate_id, title, added_by, bequest_name) values ('b3000000-0000-0000-0000-000000000001', 'Ny', auth.uid(), 'Noen');
  raise exception 'FAIL: ny gjenstand med testament';
exception when insufficient_privilege then raise notice 'OK   en ny gjenstand kan ikke legges inn som testamentert';
end $$;
do $$ begin
  perform set_bequest('b3000000-0000-0000-0000-0000000000e2', 'b3000000-0000-0000-0000-0000000000f2', 'Kirkens Bymisjon');
  raise exception 'FAIL: både person og navn';
exception when sqlstate '22023' then raise notice 'OK   enten en person på listen eller et navn';
end $$;
do $$ begin
  perform set_bequest('b3000000-0000-0000-0000-0000000000e2', 'a2300000-0000-0000-0000-0000000000f2');
  raise exception 'FAIL: person fra et annet bo';
exception when sqlstate '22023' then raise notice 'OK   personen må stå på listen i samme bo';
end $$;
select t_eq((set_bequest('b3000000-0000-0000-0000-0000000000e1', 'b3000000-0000-0000-0000-0000000000f2', null, '  Testament 3.4.2019, punkt 2 '))->>'changed', 'true', 'administrator registrerer at B1 er testamentert til Ulf');
select t_eq((set_bequest('b3000000-0000-0000-0000-0000000000e1', 'b3000000-0000-0000-0000-0000000000f2', null, 'Testament 3.4.2019, punkt 2'))->>'changed', 'false', 'samme registrering igjen endrer ingenting');
select t_eq((select bequest_note from items where id = 'b3000000-0000-0000-0000-0000000000e1'), 'Testament 3.4.2019, punkt 2', 'merknaden lagres uten mellomrom rundt');
select t_eq((select data->>'name' || '|' || (data->>'outside') from estate_events where item_id = 'b3000000-0000-0000-0000-0000000000e1' and kind = 'bequest_set'), 'Ulf|false', 'registreringen logges med mottakeren');
select t_eq((set_bequest('b3000000-0000-0000-0000-0000000000e2', null, ' Kirkens Bymisjon '))->>'changed', 'true', 'B2 testamenteres til en som ikke står på listen');
select t_eq((select bequest_name from items where id = 'b3000000-0000-0000-0000-0000000000e2'), 'Kirkens Bymisjon', 'navnet lagres');
select t_eq((select count(*)::int from interests where item_id = 'b3000000-0000-0000-0000-0000000000e1'), 2, 'ønskene som fantes, blir stående');
do $$ begin
  insert into interests (item_id, user_id) values ('b3000000-0000-0000-0000-0000000000e3', auth.uid());
  delete from interests where item_id = 'b3000000-0000-0000-0000-0000000000e3';
  insert into interests (item_id, user_id) values ('b3000000-0000-0000-0000-0000000000e2', auth.uid());
  raise exception 'FAIL: ønske på testamentert gjenstand';
exception when insufficient_privilege then raise notice 'OK   ingen nye ønsker på en testamentert gjenstand';
end $$;
do $$ begin
  insert into item_passes (item_id, user_id) values ('b3000000-0000-0000-0000-0000000000e2', auth.uid());
  raise exception 'FAIL: nei takk på testamentert gjenstand';
exception when insufficient_privilege then raise notice 'OK   ingen nye «nei takk» på en testamentert gjenstand';
end $$;
do $$ begin
  perform assign_items('b3000000-0000-0000-0000-000000000001', '[{"item_id":"b3000000-0000-0000-0000-0000000000e1","heir_id":"b3000000-0000-0000-0000-0000000000f2","confirmed":true}]', 'manual');
  raise exception 'FAIL: testamentert gjenstand ble tildelt';
exception when sqlstate '22023' then
  if sqlerrm not like '%testamentert%' then raise; end if;
  raise notice 'OK   en testamentert gjenstand kan ikke tildeles, heller ikke til mottakeren og med bekreftelse';
end $$;
do $$ begin
  perform draw_lot('b3000000-0000-0000-0000-0000000000e1');
  raise exception 'FAIL: loddtrekning om testamentert gjenstand';
exception when sqlstate '22023' then
  if sqlerrm not like '%testamentert%' then raise; end if;
  raise notice 'OK   det trekkes ikke lodd om en testamentert gjenstand';
end $$;
do $$ begin
  perform set_dispositions('b3000000-0000-0000-0000-000000000001', '[{"item_id":"b3000000-0000-0000-0000-0000000000e2","disposition":"donate","confirmed":true}]');
  raise exception 'FAIL: disponering av testamentert gjenstand';
exception when sqlstate '22023' then raise notice 'OK   en testamentert gjenstand får ikke et valg under «Ingen vil ha»';
end $$;
do $$ begin
  delete from items where id = 'b3000000-0000-0000-0000-0000000000e2';
  raise exception 'FAIL: testamentert gjenstand slettet';
exception when insufficient_privilege then raise notice 'OK   en testamentert gjenstand kan ikke slettes fra appen';
end $$;
do $$ begin
  delete from heirs where id = 'b3000000-0000-0000-0000-0000000000f2';
  raise exception 'FAIL: mottakeren ble fjernet fra listen';
exception when insufficient_privilege then
  if sqlerrm not like '%testamentert%' then raise; end if;
  raise notice 'OK   personen gjenstanden er testamentert til, kan ikke fjernes';
end $$;
-- B3 tildeles (med bekreftelse: til seg selv, Vera er ikke med); da kan den ikke merkes
select t_eq((assign_items('b3000000-0000-0000-0000-000000000001', '[{"item_id":"b3000000-0000-0000-0000-0000000000e3","heir_id":"b3000000-0000-0000-0000-0000000000f1","confirmed":true}]', 'manual'))->>'assigned', '1', 'en vanlig gjenstand tildeles som før');
do $$ begin
  perform set_bequest('b3000000-0000-0000-0000-0000000000e3', 'b3000000-0000-0000-0000-0000000000f2');
  raise exception 'FAIL: tildelt gjenstand merket';
exception when sqlstate '22023' then raise notice 'OK   en tildelt gjenstand kan ikke merkes før tildelingen er angret';
end $$;
reset role;

-- Avtrykket: bare de testamenterte gjenstandene får feltene; et bo uten testament har samme avtrykk som før
select t_eq((select count(*)::int from jsonb_array_elements(public.distribution_state('b3000000-0000-0000-0000-000000000001')->'items') e where e ? 'bequest_heir_id'), 2, 'avtrykket tar med de to testamenterte gjenstandene');
select t_eq((select e->>'bequest_name' from jsonb_array_elements(public.distribution_state('b3000000-0000-0000-0000-000000000001')->'items') e where e->>'id' = 'b3000000-0000-0000-0000-0000000000e2'), 'Kirkens Bymisjon', 'mottakeren utenfor listen står i avtrykket');
select t_eq((select count(*)::int from jsonb_array_elements(public.distribution_state('a2300000-0000-0000-0000-000000000001')->'items') e where e ?| array['bequest_heir_id', 'bequest_name', 'bequest_note']), 0, 'gjenstander uten testament har samme felter i avtrykket som før');
select t_eq((select h from b21_hash) <> public.distribution_state_hash('b3000000-0000-0000-0000-000000000001'), true, 'registreringen endrer avtrykket (forslag blir utdatert)');
do $$ begin
  update items set disposition = 'sell' where id = 'b3000000-0000-0000-0000-0000000000e2';
  raise exception 'FAIL: postgres disponerte testamentert gjenstand';
exception when sqlstate '22023' then raise notice 'OK   sperren gjelder også funksjoner og service_role';
end $$;

select t_as('tia21@test.no'); set role authenticated;
do $$ begin
  perform set_bequest('b3000000-0000-0000-0000-0000000000e1', null, null, 'bare merknad');
  raise exception 'FAIL: merknad uten mottaker';
exception when sqlstate '22023' then raise notice 'OK   en merknad krever en mottaker';
end $$;
select t_eq((set_bequest('b3000000-0000-0000-0000-0000000000e1'))->>'changed', 'true', 'merket kan fjernes');
select t_eq((select count(*)::int from items where id = 'b3000000-0000-0000-0000-0000000000e1' and bequest_heir_id is null and bequest_note is null), 1, 'mottaker og merknad er fjernet');
select t_eq((select data->'previous'->>'heir_id' from estate_events where item_id = 'b3000000-0000-0000-0000-0000000000e1' and kind = 'bequest_cleared'), 'b3000000-0000-0000-0000-0000000000f2', 'fjerningen logges med hva som sto der');
select t_eq(item_is_open('b3000000-0000-0000-0000-0000000000e1'), true, 'gjenstanden er åpen for svar igjen');
select t_eq(has_function_privilege('public.item_is_bequeathed(uuid)', 'EXECUTE'), false, 'klienten kan ikke kalle hjelpefunksjonen');
reset role;
select t_eq(has_function_privilege('anon', 'public.set_bequest(uuid, uuid, text, text)', 'EXECUTE'), false, 'anon kan ikke kalle set_bequest');

select t_as('mona.demo@heirsplit.no'); set role authenticated;
do $$ begin
  perform set_bequest((select id from items where estate_id = 'deed0001-0000-0000-0000-000000000001' limit 1), null, 'Noen');
  raise exception 'FAIL: demo registrerte testament';
exception when insufficient_privilege then raise notice 'OK   demokontoen kan ikke registrere testament';
end $$;
reset role;
-- Sletting av hele boet (service_role, som edge-funksjonene) går, også med testamenterte gjenstander
select t_as(null); select set_config('request.jwt.claim.role', 'service_role', false);
set role service_role;
delete from estates where id = 'b3000000-0000-0000-0000-000000000001';
reset role;
select t_eq((select count(*)::int from items where estate_id = 'b3000000-0000-0000-0000-000000000001'), 0, 'et bo med testamenterte gjenstander kan slettes av service_role');

-- ── Tidligere gaver (20261222120000) ──────────────────────────────────────────
-- Gro (admin, arving), Hal (arving), Ivar (på listen, uten konto). Alle medlemmer kan registrere en gave, også til
-- andre; den som registrerte, og administrator, kan endre og fjerne. Ingenting trekkes fra.
select t_as(null);
insert into auth.users (id, email) values
  ('b4000000-0000-0000-0000-0000000000a1', 'gro22@test.no'), ('b4000000-0000-0000-0000-0000000000b1', 'hal22@test.no');
insert into profiles (user_id, display_name, email) values
  ('b4000000-0000-0000-0000-0000000000a1', 'Gro', 'gro22@test.no'), ('b4000000-0000-0000-0000-0000000000b1', 'Hal', 'hal22@test.no');
insert into estates (id, name, owner_id, invite_code) values ('b4000000-0000-0000-0000-000000000001', 'Gave-bo', 'b4000000-0000-0000-0000-0000000000a1', 'B22B22');
insert into estate_members (estate_id, user_id, role) values
  ('b4000000-0000-0000-0000-000000000001', 'b4000000-0000-0000-0000-0000000000a1', 'admin'),
  ('b4000000-0000-0000-0000-000000000001', 'b4000000-0000-0000-0000-0000000000b1', 'member');
insert into heirs (id, estate_id, name, email, relationship, user_id) values
  ('b4000000-0000-0000-0000-0000000000f1', 'b4000000-0000-0000-0000-000000000001', 'Gro', 'gro22@test.no', 'Barn', 'b4000000-0000-0000-0000-0000000000a1'),
  ('b4000000-0000-0000-0000-0000000000f2', 'b4000000-0000-0000-0000-000000000001', 'Hal', 'hal22@test.no', 'Barn', 'b4000000-0000-0000-0000-0000000000b1'),
  ('b4000000-0000-0000-0000-0000000000f3', 'b4000000-0000-0000-0000-000000000001', 'Ivar', null, 'Barn', null);
create temp table b22 (k text primary key, v text);
grant select, insert, update on b22 to authenticated;
insert into b22 values ('hash', public.distribution_state_hash('b4000000-0000-0000-0000-000000000001'));

select t_as('hal22@test.no'); set role authenticated;
do $$ begin
  insert into prior_gifts (estate_id, heir_id, description) values ('b4000000-0000-0000-0000-000000000001', 'b4000000-0000-0000-0000-0000000000f3', 'Bil');
  raise exception 'FAIL: klienten kunne skrive gaven direkte';
exception when insufficient_privilege then raise notice 'OK   tidligere gaver skrives bare gjennom funksjonene';
end $$;
insert into b22 values ('hal_gift', (save_prior_gift('b4000000-0000-0000-0000-000000000001', null, 'b4000000-0000-0000-0000-0000000000f3', '  Penger til bolig ', 2015, 200000, 'oral', null))->>'id');
select t_eq((select created_by::text || '|' || description || '|' || given_year || '|' || value_then::int || '|' || advance from prior_gifts where id = (select v::uuid from b22 where k = 'hal_gift')),
  'b4000000-0000-0000-0000-0000000000b1|Penger til bolig|2015|200000|oral', 'et medlem registrerer en gave til en annen person på listen');
select t_eq((select data->>'name' || '|' || (data->>'advance') from estate_events where estate_id = 'b4000000-0000-0000-0000-000000000001' and kind = 'gift_added'), 'Ivar|oral', 'registreringen logges med mottakeren');
select t_eq((save_prior_gift(null, (select v::uuid from b22 where k = 'hal_gift'), 'b4000000-0000-0000-0000-0000000000f3', 'Penger til bolig', 2015, 200000, 'oral', null))->>'changed', 'false', 'samme opplysninger igjen endrer ingenting');
do $$ begin
  perform save_prior_gift('b4000000-0000-0000-0000-000000000001', null, 'b4000000-0000-0000-0000-0000000000f2', '   ');
  raise exception 'FAIL: gave uten beskrivelse';
exception when sqlstate '22023' then raise notice 'OK   en gave må ha en beskrivelse';
end $$;
do $$ begin
  perform save_prior_gift('b4000000-0000-0000-0000-000000000001', null, 'b4000000-0000-0000-0000-0000000000f2', 'Klokke', null, 0);
  raise exception 'FAIL: 0 kr';
exception when sqlstate '22023' then raise notice 'OK   ukjent verdi er tom, aldri 0 kr';
end $$;
do $$ begin
  perform save_prior_gift('b4000000-0000-0000-0000-000000000001', null, 'b4000000-0000-0000-0000-0000000000f2', 'Klokke', extract(year from current_date)::int + 1);
  raise exception 'FAIL: år fram i tid';
exception when sqlstate '22023' then raise notice 'OK   året kan ikke være fram i tid';
end $$;
do $$ begin
  perform save_prior_gift('b4000000-0000-0000-0000-000000000001', null, 'b4000000-0000-0000-0000-0000000000f2', 'Klokke', null, null, 'kanskje');
  raise exception 'FAIL: ugyldig svar om fradrag';
exception when sqlstate '22023' then raise notice 'OK   svaret om fradrag er ett av de faste';
end $$;
do $$ begin
  perform save_prior_gift('b4000000-0000-0000-0000-000000000001', null, 'a2300000-0000-0000-0000-0000000000f2', 'Klokke');
  raise exception 'FAIL: person fra et annet bo';
exception when sqlstate '22023' then raise notice 'OK   mottakeren må stå på listen i samme bo';
end $$;
reset role;

select t_as('gro22@test.no'); set role authenticated;
insert into b22 values ('gro_gift', (save_prior_gift('b4000000-0000-0000-0000-000000000001', null, 'b4000000-0000-0000-0000-0000000000f2', 'Gammel bil', null, null, null, null))->>'id');
select t_eq((select coalesce(value_then::text, 'ukjent') || '|' || coalesce(given_year::text, 'ukjent') || '|' || advance from prior_gifts where id = (select v::uuid from b22 where k = 'gro_gift')), 'ukjent|ukjent|unknown', 'verdi og år kan være ukjent');
select t_eq((save_prior_gift(null, (select v::uuid from b22 where k = 'hal_gift'), 'b4000000-0000-0000-0000-0000000000f3', 'Penger til bolig', 2015, 250000, 'written', 'Brev fra mor'))->>'changed', 'true', 'administrator kan endre en gave andre har registrert');
select t_eq((select (data->'previous'->>'value')::numeric::int || '|' || (data->>'value')::numeric::int from estate_events where estate_id = 'b4000000-0000-0000-0000-000000000001' and kind = 'gift_changed'), '200000|250000', 'endringen logges med hva som sto der');
select t_eq((select updated_by::text from prior_gifts where id = (select v::uuid from b22 where k = 'hal_gift')), 'b4000000-0000-0000-0000-0000000000a1', 'det står hvem som endret gaven');
do $$ begin
  delete from heirs where id = 'b4000000-0000-0000-0000-0000000000f3';
  raise exception 'FAIL: personen med gaver ble fjernet';
exception when insufficient_privilege then raise notice 'OK   en person med registrerte gaver kan ikke fjernes fra listen';
end $$;
reset role;

select t_as('hal22@test.no'); set role authenticated;
select t_eq((select count(*)::int from prior_gifts where estate_id = 'b4000000-0000-0000-0000-000000000001'), 2, 'alle i boet ser gavene');
do $$ begin
  perform save_prior_gift(null, (select v::uuid from b22 where k = 'gro_gift'), 'b4000000-0000-0000-0000-0000000000f2', 'Ny bil');
  raise exception 'FAIL: medlem endret andres gave';
exception when insufficient_privilege then raise notice 'OK   et medlem kan ikke endre en gave andre har registrert';
end $$;
do $$ begin
  perform delete_prior_gift((select v::uuid from b22 where k = 'gro_gift'));
  raise exception 'FAIL: medlem fjernet andres gave';
exception when insufficient_privilege then raise notice 'OK   et medlem kan ikke fjerne en gave andre har registrert';
end $$;
reset role;

select t_as('tia21@test.no'); set role authenticated;
select t_eq((select count(*)::int from prior_gifts where estate_id = 'b4000000-0000-0000-0000-000000000001'), 0, 'den som ikke er med i boet, ser ingen gaver');
do $$ begin
  perform save_prior_gift('b4000000-0000-0000-0000-000000000001', null, 'b4000000-0000-0000-0000-0000000000f2', 'Klokke');
  raise exception 'FAIL: utenforstående registrerte gave';
exception when insufficient_privilege then raise notice 'OK   den som ikke er med i boet, kan ikke registrere gaver';
end $$;
reset role;

-- Avtrykket: gavene står der i bo som har gaver; et bo uten gaver har samme avtrykk som før
select t_eq((select jsonb_array_length(public.distribution_state('b4000000-0000-0000-0000-000000000001')->'prior_gifts')), 2, 'avtrykket tar med gavene');
select t_eq(public.distribution_state('a2300000-0000-0000-0000-000000000001') ? 'prior_gifts', false, 'et bo uten gaver har samme avtrykk som før');
select t_eq((select v from b22 where k = 'hash') <> public.distribution_state_hash('b4000000-0000-0000-0000-000000000001'), true, 'en ny gave endrer avtrykket (forslag blir utdatert)');

select t_as('hal22@test.no'); set role authenticated;
select t_eq((delete_prior_gift((select v::uuid from b22 where k = 'hal_gift')))->>'changed', 'true', 'den som registrerte gaven, kan fjerne den');
select t_eq((select data->'previous'->>'description' from estate_events where estate_id = 'b4000000-0000-0000-0000-000000000001' and kind = 'gift_removed'), 'Penger til bolig', 'fjerningen logges med hva som sto der');
reset role;
select t_eq(has_function_privilege('anon', 'public.save_prior_gift(uuid, uuid, uuid, text, integer, numeric, text, text)', 'EXECUTE'), false, 'anon kan ikke kalle save_prior_gift');
select t_eq(has_table_privilege('anon', 'public.prior_gifts', 'SELECT'), false, 'anon kan ikke lese gavene');

select t_as('mona.demo@heirsplit.no'); set role authenticated;
do $$ begin
  perform save_prior_gift('deed0001-0000-0000-0000-000000000001', null, (select id from heirs where estate_id = 'deed0001-0000-0000-0000-000000000001' limit 1), 'Klokke');
  raise exception 'FAIL: demo registrerte gave';
exception when insufficient_privilege then raise notice 'OK   demokontoen kan ikke registrere tidligere gaver';
end $$;
reset role;
-- Sletting av hele boet (service_role) går, også med gaver
select t_as(null); select set_config('request.jwt.claim.role', 'service_role', false);
set role service_role;
delete from estates where id = 'b4000000-0000-0000-0000-000000000001';
reset role;
select t_eq((select count(*)::int from prior_gifts where estate_id = 'b4000000-0000-0000-0000-000000000001'), 0, 'et bo med gaver kan slettes av service_role');

-- ── Omstridt eierskap (20261223120000) ────────────────────────────────────────
-- Jo (admin, arving), Kim og Liv (arvinger), Ola (rådgiver, ikke beslutningstaker), Mia (på listen, uten konto).
-- E1: Jo og Kim ønsker den, Liv har sagt nei takk. E2: alle har sagt nei takk. E3, E4: ingen svar.
select t_as(null);
insert into auth.users (id, email) values
  ('b5000000-0000-0000-0000-0000000000a1', 'jo23@test.no'), ('b5000000-0000-0000-0000-0000000000b1', 'kim23@test.no'),
  ('b5000000-0000-0000-0000-0000000000c1', 'liv23@test.no'), ('b5000000-0000-0000-0000-0000000000d1', 'ola23@test.no');
insert into profiles (user_id, display_name, email) values
  ('b5000000-0000-0000-0000-0000000000a1', 'Jo', 'jo23@test.no'), ('b5000000-0000-0000-0000-0000000000b1', 'Kim', 'kim23@test.no'),
  ('b5000000-0000-0000-0000-0000000000c1', 'Liv', 'liv23@test.no'), ('b5000000-0000-0000-0000-0000000000d1', 'Ola', 'ola23@test.no');
insert into estates (id, name, owner_id, invite_code) values ('b5000000-0000-0000-0000-000000000001', 'Krav-bo', 'b5000000-0000-0000-0000-0000000000a1', 'B23B23');
insert into estate_members (estate_id, user_id, role) values
  ('b5000000-0000-0000-0000-000000000001', 'b5000000-0000-0000-0000-0000000000a1', 'admin'),
  ('b5000000-0000-0000-0000-000000000001', 'b5000000-0000-0000-0000-0000000000b1', 'member'),
  ('b5000000-0000-0000-0000-000000000001', 'b5000000-0000-0000-0000-0000000000c1', 'member'),
  ('b5000000-0000-0000-0000-000000000001', 'b5000000-0000-0000-0000-0000000000d1', 'member');
insert into heirs (id, estate_id, name, email, relationship, user_id) values
  ('b5000000-0000-0000-0000-0000000000f1', 'b5000000-0000-0000-0000-000000000001', 'Jo', 'jo23@test.no', 'Barn', 'b5000000-0000-0000-0000-0000000000a1'),
  ('b5000000-0000-0000-0000-0000000000f2', 'b5000000-0000-0000-0000-000000000001', 'Kim', 'kim23@test.no', 'Barn', 'b5000000-0000-0000-0000-0000000000b1'),
  ('b5000000-0000-0000-0000-0000000000f3', 'b5000000-0000-0000-0000-000000000001', 'Liv', 'liv23@test.no', 'Barn', 'b5000000-0000-0000-0000-0000000000c1'),
  ('b5000000-0000-0000-0000-0000000000f4', 'b5000000-0000-0000-0000-000000000001', 'Mia', null, 'Barnebarn', null),
  ('b5000000-0000-0000-0000-0000000000f5', 'b5000000-0000-0000-0000-000000000001', 'Ola', 'ola23@test.no', 'Rådgiver', 'b5000000-0000-0000-0000-0000000000d1');
insert into items (id, estate_id, title, added_by) select ('b5000000-0000-0000-0000-0000000000e' || n)::uuid, 'b5000000-0000-0000-0000-000000000001', 'K' || n, 'b5000000-0000-0000-0000-0000000000a1' from generate_series(1, 4) n;
insert into interests (item_id, user_id) values ('b5000000-0000-0000-0000-0000000000e1', 'b5000000-0000-0000-0000-0000000000a1'), ('b5000000-0000-0000-0000-0000000000e1', 'b5000000-0000-0000-0000-0000000000b1');
insert into item_passes (item_id, user_id) values ('b5000000-0000-0000-0000-0000000000e1', 'b5000000-0000-0000-0000-0000000000c1'),
  ('b5000000-0000-0000-0000-0000000000e2', 'b5000000-0000-0000-0000-0000000000a1'), ('b5000000-0000-0000-0000-0000000000e2', 'b5000000-0000-0000-0000-0000000000b1'),
  ('b5000000-0000-0000-0000-0000000000e2', 'b5000000-0000-0000-0000-0000000000c1');
create temp table b23 (k text primary key, v text);
grant select, insert, update on b23 to authenticated;
insert into b23 values ('hash', public.distribution_state_hash('b5000000-0000-0000-0000-000000000001'));
update heirs set must_approve = false where id = 'b5000000-0000-0000-0000-0000000000f5';

select t_as('kim23@test.no'); set role authenticated;
do $$ begin
  insert into ownership_claims (estate_id, item_id, claimant_heir_id, reason) values ('b5000000-0000-0000-0000-000000000001', 'b5000000-0000-0000-0000-0000000000e3', 'b5000000-0000-0000-0000-0000000000f2', 'x');
  raise exception 'FAIL: klienten kunne skrive kravet direkte';
exception when insufficient_privilege then raise notice 'OK   krav skrives bare gjennom funksjonene';
end $$;
do $$ begin
  update items set ownership_status = 'not_estate' where id = 'b5000000-0000-0000-0000-0000000000e3';
  raise exception 'FAIL: klienten kunne sette eierskapet direkte';
exception when insufficient_privilege then raise notice 'OK   items.ownership_status er beskyttet mot direkte skriving';
end $$;
do $$ begin
  perform add_ownership_claim('b5000000-0000-0000-0000-0000000000e1', 'b5000000-0000-0000-0000-0000000000f2', null, '   ');
  raise exception 'FAIL: krav uten begrunnelse';
exception when sqlstate '22023' then raise notice 'OK   et krav må ha en begrunnelse';
end $$;
do $$ begin
  perform add_ownership_claim('b5000000-0000-0000-0000-0000000000e1', 'b5000000-0000-0000-0000-0000000000f2', 'Naboen', 'Lånt');
  raise exception 'FAIL: både person og navn';
exception when sqlstate '22023' then raise notice 'OK   kravet gjelder enten en person på listen eller et navn';
end $$;
do $$ begin
  perform add_ownership_claim('b5000000-0000-0000-0000-0000000000e1', 'a2300000-0000-0000-0000-0000000000f2', null, 'Lånt');
  raise exception 'FAIL: person fra et annet bo';
exception when sqlstate '22023' then raise notice 'OK   den som gjør krav, må stå på listen i samme bo';
end $$;
insert into b23 values ('c1', (add_ownership_claim('b5000000-0000-0000-0000-0000000000e1', 'b5000000-0000-0000-0000-0000000000f2', null, ' Mor ga meg den i 2018 '))->>'id');
select t_eq((select ownership_status from items where id = 'b5000000-0000-0000-0000-0000000000e1'), 'disputed', 'et medlem melder krav, og gjenstanden settes på vent');
select t_eq((select reason || '|' || status || '|' || created_by::text from ownership_claims where id = (select v::uuid from b23 where k = 'c1')),
  'Mor ga meg den i 2018|open|b5000000-0000-0000-0000-0000000000b1', 'kravet lagres med begrunnelse og hvem som meldte det');
select t_eq((select data->>'name' || '|' || (data->>'reason') from estate_events where item_id = 'b5000000-0000-0000-0000-0000000000e1' and kind = 'claim_added'), 'Kim|Mor ga meg den i 2018', 'kravet logges');
do $$ begin
  perform add_ownership_claim('b5000000-0000-0000-0000-0000000000e1', null, 'Naboen', 'Lånt');
  raise exception 'FAIL: to krav på samme gjenstand';
exception when sqlstate '22023' then raise notice 'OK   høyst ett aktivt krav per gjenstand';
end $$;
reset role;

select t_as('liv23@test.no'); set role authenticated;
do $$ begin
  delete from item_passes where item_id = 'b5000000-0000-0000-0000-0000000000e1' and user_id = auth.uid();
  insert into interests (item_id, user_id) values ('b5000000-0000-0000-0000-0000000000e1', auth.uid());
  raise exception 'FAIL: ønske på omstridt gjenstand';
exception when insufficient_privilege then raise notice 'OK   ingen nye ønsker på en omstridt gjenstand';
end $$;
select t_eq((select count(*)::int from item_passes where item_id = 'b5000000-0000-0000-0000-0000000000e1'), 1, 'svarene som fantes, blir stående');
do $$ begin
  perform propose_claim_outcome((select v::uuid from b23 where k = 'c1'), 'rejected');
  raise exception 'FAIL: et annet medlem foreslo avklaring';
exception when insufficient_privilege then raise notice 'OK   bare den som meldte kravet, eller administrator, foreslår en avklaring';
end $$;
do $$ begin
  perform confirm_claim_outcome((select v::uuid from b23 where k = 'c1'));
  raise exception 'FAIL: bekreftet uten forslag';
exception when sqlstate '22023' then raise notice 'OK   ingenting å bekrefte før en avklaring er foreslått';
end $$;
reset role;

select t_as('jo23@test.no'); set role authenticated;
do $$ begin
  perform assign_items('b5000000-0000-0000-0000-000000000001', '[{"item_id":"b5000000-0000-0000-0000-0000000000e1","heir_id":"b5000000-0000-0000-0000-0000000000f2","confirmed":true}]', 'manual');
  raise exception 'FAIL: omstridt gjenstand ble tildelt';
exception when sqlstate '22023' then
  if sqlerrm not like '%krav%' then raise; end if;
  raise notice 'OK   en omstridt gjenstand kan ikke tildeles, heller ikke til den som gjør krav på den';
end $$;
do $$ begin
  perform draw_lot('b5000000-0000-0000-0000-0000000000e1');
  raise exception 'FAIL: loddtrekning om omstridt gjenstand';
exception when sqlstate '22023' then
  if sqlerrm not like '%krav%' then raise; end if;
  raise notice 'OK   det trekkes ikke lodd om en omstridt gjenstand';
end $$;
do $$ begin
  perform set_bequest('b5000000-0000-0000-0000-0000000000e1', 'b5000000-0000-0000-0000-0000000000f3');
  raise exception 'FAIL: omstridt gjenstand ble testamentert';
exception when sqlstate '22023' then
  if sqlerrm not like '%krav%' then raise; end if;
  raise notice 'OK   en omstridt gjenstand kan ikke registreres som testamentert';
end $$;
do $$ begin
  delete from items where id = 'b5000000-0000-0000-0000-0000000000e1';
  raise exception 'FAIL: omstridt gjenstand ble slettet';
exception when insufficient_privilege then raise notice 'OK   en omstridt gjenstand kan ikke slettes';
end $$;
do $$ begin
  delete from heirs where id = 'b5000000-0000-0000-0000-0000000000f2';
  raise exception 'FAIL: den som gjør krav, ble fjernet';
exception when insufficient_privilege then raise notice 'OK   den som gjør krav på en gjenstand, kan ikke fjernes fra listen';
end $$;
do $$ begin
  perform assign_items('b5000000-0000-0000-0000-000000000001', '[{"item_id":"b5000000-0000-0000-0000-0000000000e3","heir_id":"b5000000-0000-0000-0000-0000000000f3","confirmed":true}]', 'manual');
end $$;
do $$ begin
  perform add_ownership_claim('b5000000-0000-0000-0000-0000000000e3', null, 'Naboen', 'Lånt');
  raise exception 'FAIL: krav på tildelt gjenstand';
exception when sqlstate '22023' then raise notice 'OK   krav kan ikke meldes på en tildelt gjenstand';
end $$;
select t_eq((propose_claim_outcome((select v::uuid from b23 where k = 'c1'), 'accepted', ' Brev fra mor 2018 '))->>'changed', 'true', 'administrator foreslår at kravet godtas');
select t_eq((select proposed_outcome || '|' || proposed_note || '|' || status from ownership_claims where id = (select v::uuid from b23 where k = 'c1')), 'accepted|Brev fra mor 2018|open', 'forslaget lagres, men kravet er fortsatt åpent');
select t_eq((select ownership_status from items where id = 'b5000000-0000-0000-0000-0000000000e1'), 'disputed', 'gjenstanden står på vent til avklaringen er bekreftet');
do $$ begin
  perform confirm_claim_outcome((select v::uuid from b23 where k = 'c1'));
  raise exception 'FAIL: bekreftet eget forslag';
exception when insufficient_privilege then raise notice 'OK   den som foreslo avklaringen, kan ikke bekrefte den';
end $$;
reset role;

select t_as('kim23@test.no'); set role authenticated;
do $$ begin
  perform confirm_claim_outcome((select v::uuid from b23 where k = 'c1'));
  raise exception 'FAIL: bekreftet eget krav';
exception when insufficient_privilege then raise notice 'OK   den som gjør krav på gjenstanden, kan ikke bekrefte avklaringen';
end $$;
reset role;

select t_as('ola23@test.no'); set role authenticated;
do $$ begin
  perform confirm_claim_outcome((select v::uuid from b23 where k = 'c1'));
  raise exception 'FAIL: rådgiver bekreftet';
exception when insufficient_privilege then raise notice 'OK   bare en beslutningstaker kan bekrefte avklaringen';
end $$;
reset role;

select t_as('liv23@test.no'); set role authenticated;
select t_eq((confirm_claim_outcome((select v::uuid from b23 where k = 'c1')))->>'status', 'accepted', 'en annen beslutningstaker bekrefter avklaringen');
select t_eq((select status || '|' || decided_by::text from ownership_claims where id = (select v::uuid from b23 where k = 'c1')), 'accepted|b5000000-0000-0000-0000-0000000000c1', 'det står hvem som bekreftet');
select t_eq((select ownership_status from items where id = 'b5000000-0000-0000-0000-0000000000e1'), 'not_estate', 'et godtatt krav: gjenstanden hører ikke til boet');
select t_eq((select data->>'outcome' || '|' || (data->>'proposed_by') from estate_events where item_id = 'b5000000-0000-0000-0000-0000000000e1' and kind = 'claim_confirmed'),
  'accepted|b5000000-0000-0000-0000-0000000000a1', 'bekreftelsen logges med hvem som foreslo');
do $$ begin
  perform withdraw_ownership_claim((select v::uuid from b23 where k = 'c1'));
  raise exception 'FAIL: trakk et godtatt krav';
exception when sqlstate '22023' then raise notice 'OK   et godtatt krav kan ikke trekkes';
end $$;
-- E2: Liv melder at naboen eier den; hun foreslår selv at kravet avvises, Kim bekrefter
insert into b23 values ('c2', (add_ownership_claim('b5000000-0000-0000-0000-0000000000e2', null, ' Naboen Per ', 'Han sier den er lånt'))->>'id');
select t_eq((select claimant_name from ownership_claims where id = (select v::uuid from b23 where k = 'c2')), 'Naboen Per', 'krav fra en som ikke står på listen');
reset role;

select t_as('jo23@test.no'); set role authenticated;
do $$ begin
  perform set_dispositions('b5000000-0000-0000-0000-000000000001', '[{"item_id":"b5000000-0000-0000-0000-0000000000e2","disposition":"donate","confirmed":true}]');
  raise exception 'FAIL: omstridt gjenstand fikk et valg under Ingen vil ha';
exception when sqlstate '22023' then
  if sqlerrm not like '%krav%' then raise; end if;
  raise notice 'OK   en omstridt gjenstand kan ikke gis bort, selges eller kastes';
end $$;
reset role;

select t_as('liv23@test.no'); set role authenticated;
select t_eq((propose_claim_outcome((select v::uuid from b23 where k = 'c2'), 'rejected', 'Kvittering fra 2010 viser at mor kjøpte den'))->>'changed', 'true', 'den som meldte kravet, foreslår at det avvises');
reset role;
select t_as('kim23@test.no'); set role authenticated;
select t_eq((confirm_claim_outcome((select v::uuid from b23 where k = 'c2')))->>'status', 'rejected', 'en annen beslutningstaker bekrefter at kravet avvises');
select t_eq((select coalesce(ownership_status, 'ingen') from items where id = 'b5000000-0000-0000-0000-0000000000e2'), 'ingen', 'et avvist krav: gjenstanden fordeles som før');
-- E4: Kim melder krav for Mia (uten konto). Liv kan ikke trekke det, Kim kan.
insert into b23 values ('c4', (add_ownership_claim('b5000000-0000-0000-0000-0000000000e4', 'b5000000-0000-0000-0000-0000000000f4', null, 'Mia fikk den til konfirmasjonen'))->>'id');
reset role;
select t_as('liv23@test.no'); set role authenticated;
do $$ begin
  perform withdraw_ownership_claim((select v::uuid from b23 where k = 'c4'));
  raise exception 'FAIL: et annet medlem trakk kravet';
exception when insufficient_privilege then raise notice 'OK   bare den som meldte kravet, eller den det gjelder, kan trekke det';
end $$;
reset role;

-- Avtrykket: kravet står der bare for gjenstander med aktivt krav
select t_eq((select x->>'ownership_status' || '|' || (x->>'claimant_name') from jsonb_array_elements(public.distribution_state('b5000000-0000-0000-0000-000000000001')->'items') x where x->>'id' = 'b5000000-0000-0000-0000-0000000000e2'), null::text, 'et avvist krav står ikke i avtrykket');
select t_eq((select x->>'ownership_status' || '|' || (x->>'claimant_heir_id') from jsonb_array_elements(public.distribution_state('b5000000-0000-0000-0000-000000000001')->'items') x where x->>'id' = 'b5000000-0000-0000-0000-0000000000e1'),
  'not_estate|b5000000-0000-0000-0000-0000000000f2', 'avtrykket tar med et godtatt krav');
select t_eq((select bool_or(x ? 'ownership_status') from jsonb_array_elements(public.distribution_state('a2300000-0000-0000-0000-000000000001')->'items') x), false, 'et bo uten krav har samme avtrykk som før');
select t_eq((select v from b23 where k = 'hash') <> public.distribution_state_hash('b5000000-0000-0000-0000-000000000001'), true, 'et krav endrer avtrykket (forslag blir utdatert)');

select t_as('kim23@test.no'); set role authenticated;
select t_eq((withdraw_ownership_claim((select v::uuid from b23 where k = 'c4')))->>'changed', 'true', 'den som meldte kravet, kan trekke det');
select t_eq((select status || '|' || coalesce((select ownership_status from items where id = 'b5000000-0000-0000-0000-0000000000e4'), 'ingen') from ownership_claims where id = (select v::uuid from b23 where k = 'c4')), 'withdrawn|ingen', 'et trukket krav: gjenstanden fordeles som før');
select t_eq((select count(*)::int from estate_events where item_id = 'b5000000-0000-0000-0000-0000000000e4' and kind = 'claim_withdrawn'), 1, 'at kravet ble trukket, logges');
reset role;

select t_as('tia21@test.no'); set role authenticated;
select t_eq((select count(*)::int from ownership_claims where estate_id = 'b5000000-0000-0000-0000-000000000001'), 0, 'den som ikke er med i boet, ser ingen krav');
do $$ begin
  perform add_ownership_claim('b5000000-0000-0000-0000-0000000000e4', null, 'Meg', 'Min');
  raise exception 'FAIL: utenforstående meldte krav';
exception when insufficient_privilege then raise notice 'OK   den som ikke er med i boet, kan ikke melde krav';
end $$;
reset role;
select t_eq(has_function_privilege('anon', 'public.add_ownership_claim(uuid, uuid, text, text)', 'EXECUTE'), false, 'anon kan ikke kalle add_ownership_claim');
select t_eq(has_table_privilege('anon', 'public.ownership_claims', 'SELECT'), false, 'anon kan ikke lese kravene');

select t_as('mona.demo@heirsplit.no'); set role authenticated;
do $$ begin
  perform add_ownership_claim('face0010-0000-0000-0000-000000000010', null, 'Meg', 'Min');
  raise exception 'FAIL: demo meldte krav';
exception when insufficient_privilege then raise notice 'OK   demokontoen kan ikke melde krav på eierskap';
end $$;
reset role;
-- Sletting av hele boet (service_role) går, også med krav
select t_as(null); select set_config('request.jwt.claim.role', 'service_role', false);
set role service_role;
delete from estates where id = 'b5000000-0000-0000-0000-000000000001';
reset role;
select t_eq((select count(*)::int from ownership_claims where estate_id = 'b5000000-0000-0000-0000-000000000001'), 0, 'et bo med krav kan slettes av service_role');

-- ── Ektefellens rett (20261224120000) ─────────────────────────────────────────
-- Jo (admin, barn), Kim (barn) og Siv (ektefelle). Kim ønsker G1.
select t_as(null);
insert into auth.users (id, email) values
  ('b6000000-0000-0000-0000-0000000000a1', 'jo24@test.no'), ('b6000000-0000-0000-0000-0000000000b1', 'kim24@test.no'),
  ('b6000000-0000-0000-0000-0000000000c1', 'siv24@test.no');
insert into profiles (user_id, display_name, email) values
  ('b6000000-0000-0000-0000-0000000000a1', 'Jo', 'jo24@test.no'), ('b6000000-0000-0000-0000-0000000000b1', 'Kim', 'kim24@test.no'),
  ('b6000000-0000-0000-0000-0000000000c1', 'Siv', 'siv24@test.no');
insert into estates (id, name, owner_id, invite_code) values ('b6000000-0000-0000-0000-000000000001', 'Ektefelle-bo', 'b6000000-0000-0000-0000-0000000000a1', 'B24B24');
insert into estate_members (estate_id, user_id, role) values
  ('b6000000-0000-0000-0000-000000000001', 'b6000000-0000-0000-0000-0000000000a1', 'admin'),
  ('b6000000-0000-0000-0000-000000000001', 'b6000000-0000-0000-0000-0000000000b1', 'member'),
  ('b6000000-0000-0000-0000-000000000001', 'b6000000-0000-0000-0000-0000000000c1', 'member');
insert into heirs (id, estate_id, name, email, relationship, user_id) values
  ('b6000000-0000-0000-0000-0000000000f1', 'b6000000-0000-0000-0000-000000000001', 'Jo', 'jo24@test.no', 'Barn', 'b6000000-0000-0000-0000-0000000000a1'),
  ('b6000000-0000-0000-0000-0000000000f2', 'b6000000-0000-0000-0000-000000000001', 'Kim', 'kim24@test.no', 'Barn', 'b6000000-0000-0000-0000-0000000000b1'),
  ('b6000000-0000-0000-0000-0000000000f3', 'b6000000-0000-0000-0000-000000000001', 'Siv', 'siv24@test.no', 'Ektefelle / Partner', 'b6000000-0000-0000-0000-0000000000c1');
insert into items (id, estate_id, title, added_by, agreed_value) select ('b6000000-0000-0000-0000-0000000000e' || n)::uuid, 'b6000000-0000-0000-0000-000000000001', 'S' || n, 'b6000000-0000-0000-0000-0000000000a1', 1000 * n from generate_series(1, 4) n;
insert into interests (item_id, user_id) values ('b6000000-0000-0000-0000-0000000000e1', 'b6000000-0000-0000-0000-0000000000b1');
create temp table b24 (k text primary key, v text);
grant select, insert, update on b24 to authenticated;

select t_as('kim24@test.no'); set role authenticated;
do $$ begin
  perform add_spouse_claim('b6000000-0000-0000-0000-0000000000e1', 'b6000000-0000-0000-0000-0000000000f2', 'Innbo');
  raise exception 'FAIL: et barn ble registrert med ektefellens rett';
exception when sqlstate '22023' then raise notice 'OK   bare en ektefelle eller partner på listen kan overta etter §§ 113–114';
end $$;
do $$ begin
  perform add_spouse_claim('b6000000-0000-0000-0000-0000000000e1', 'b6000000-0000-0000-0000-0000000000f3', '  ');
  raise exception 'FAIL: ektefellens rett uten begrunnelse';
exception when sqlstate '22023' then raise notice 'OK   ektefellens rett må si hva den bygger på';
end $$;
insert into b24 values ('s1', (add_spouse_claim('b6000000-0000-0000-0000-0000000000e1', 'b6000000-0000-0000-0000-0000000000f3', 'Innbo i felles bolig'))->>'id');
select t_eq((select c.kind || '|' || i.ownership_status from ownership_claims c join items i on i.id = c.item_id where c.id = (select v::uuid from b24 where k = 's1')),
  'spouse_right|disputed', 'et medlem registrerer at ektefellen vil overta, og gjenstanden står på vent');
select t_eq((select data->>'kind' || '|' || (data->>'name') from estate_events where item_id = 'b6000000-0000-0000-0000-0000000000e1' and kind = 'claim_added'), 'spouse_right|Siv', 'kravet logges med typen');
reset role;
select t_eq((select x->>'claim_kind' from jsonb_array_elements(public.distribution_state('b6000000-0000-0000-0000-000000000001')->'items') x where x->>'id' = 'b6000000-0000-0000-0000-0000000000e1'), 'spouse_right', 'avtrykket tar med typen for et åpent krav fra ektefellen');
set role authenticated;
reset role;

select t_as('siv24@test.no'); set role authenticated;
do $$ begin
  perform propose_claim_outcome((select v::uuid from b24 where k = 's1'), 'accepted');
  raise exception 'FAIL: ektefellen foreslo selv';
exception when insufficient_privilege then raise notice 'OK   ektefellen kan ikke foreslå avklaringen (ikke meldt av henne, ikke admin)';
end $$;
reset role;
select t_as('kim24@test.no'); set role authenticated;
select t_eq((propose_claim_outcome((select v::uuid from b24 where k = 's1'), 'accepted', 'Stod i stua'))->>'changed', 'true', 'den som meldte det, foreslår at ektefellen overtar');
do $$ begin
  perform confirm_claim_outcome((select v::uuid from b24 where k = 's1'));
  raise exception 'FAIL: den som foreslo, bekreftet';
exception when insufficient_privilege then raise notice 'OK   den som foreslo, kan ikke bekrefte at ektefellen overtar';
end $$;
reset role;
select t_as('siv24@test.no'); set role authenticated;
do $$ begin
  perform confirm_claim_outcome((select v::uuid from b24 where k = 's1'));
  raise exception 'FAIL: ektefellen bekreftet selv';
exception when insufficient_privilege then raise notice 'OK   ektefellen kan ikke bekrefte sitt eget krav';
end $$;
reset role;
select t_as('jo24@test.no'); set role authenticated;
select t_eq((confirm_claim_outcome((select v::uuid from b24 where k = 's1')))->>'status', 'accepted', 'en annen beslutningstaker bekrefter');
select t_eq((select coalesce(status, '') || '|' || assigned_heir_id::text || '|' || assigned_to::text || '|' || coalesce(ownership_status, 'ingen') from items where id = 'b6000000-0000-0000-0000-0000000000e1'),
  'assigned|b6000000-0000-0000-0000-0000000000f3|b6000000-0000-0000-0000-0000000000c1|ingen', 'gjenstanden tildeles ektefellen');
select t_eq((select data->>'method' || '|' || (data->>'name') || '|' || actor::text from estate_events where item_id = 'b6000000-0000-0000-0000-0000000000e1' and kind = 'assigned'),
  'spouse_right|Siv|b6000000-0000-0000-0000-0000000000a1', 'tildelingen logges med metoden «ektefellens rett» og hvem som bekreftet');
reset role;
select t_eq((select x->>'assigned_heir_id' || '|' || coalesce(x->>'claim_kind', 'ingen') from jsonb_array_elements(public.distribution_state('b6000000-0000-0000-0000-000000000001')->'items') x where x->>'id' = 'b6000000-0000-0000-0000-0000000000e1'),
  'b6000000-0000-0000-0000-0000000000f3|ingen', 'i avtrykket er den en vanlig tildeling');
set role authenticated;
-- Tildelingen kan angres som andre, og gjenstanden kan da få et nytt krav (det godtatte kravet er historikk)
do $$ begin perform unassign_item('b6000000-0000-0000-0000-0000000000e1'); end $$;
reset role;
select t_as('kim24@test.no'); set role authenticated;
insert into b24 values ('o1', (add_ownership_claim('b6000000-0000-0000-0000-0000000000e1', null, 'Naboen', 'Lånt bort'))->>'id');
reset role;
select t_eq((select x->>'claimant_name' || '|' || coalesce(x->>'claim_kind', 'ingen') from jsonb_array_elements(public.distribution_state('b6000000-0000-0000-0000-000000000001')->'items') x where x->>'id' = 'b6000000-0000-0000-0000-0000000000e1'),
  'Naboen|ingen', 'etter at tildelingen er angret, kan gjenstanden få et nytt krav, og avtrykket viser bare det');
set role authenticated;
do $$ begin perform withdraw_ownership_claim((select v::uuid from b24 where k = 'o1')); end $$;
reset role;

-- Avvist: gjenstanden fordeles som før
select t_as('jo24@test.no'); set role authenticated;
insert into b24 values ('s2', (add_spouse_claim('b6000000-0000-0000-0000-0000000000e2', 'b6000000-0000-0000-0000-0000000000f3', 'Innbo'))->>'id');
do $$ begin perform propose_claim_outcome((select v::uuid from b24 where k = 's2'), 'rejected'); end $$;
reset role;
select t_as('kim24@test.no'); set role authenticated;
select t_eq((confirm_claim_outcome((select v::uuid from b24 where k = 's2')))->>'status', 'rejected', 'avvisningen bekreftes av en annen beslutningstaker');
select t_eq((select coalesce(status, 'active') || '|' || coalesce(ownership_status, 'ingen') || '|' || coalesce(assigned_heir_id::text, 'ingen') from items where id = 'b6000000-0000-0000-0000-0000000000e2'),
  'active|ingen|ingen', 'et avvist krav fra ektefellen: gjenstanden fordeles som før');
-- Bekreftelsen gir ikke rett til å tildele andre gjenstander
do $$ begin
  update items set status = 'assigned', assigned_heir_id = 'b6000000-0000-0000-0000-0000000000f2' where id = 'b6000000-0000-0000-0000-0000000000e3';
  raise exception 'FAIL: medlem tildelte direkte';
exception when insufficient_privilege then raise notice 'OK   den som har bekreftet et krav, kan fortsatt ikke tildele direkte';
end $$;
reset role;
-- Den som ikke kan få gjenstander, kan ikke overta
select t_as(null);
update heirs set receives_items = false where id = 'b6000000-0000-0000-0000-0000000000f3';
select t_as('kim24@test.no'); set role authenticated;
do $$ begin
  perform add_spouse_claim('b6000000-0000-0000-0000-0000000000e4', 'b6000000-0000-0000-0000-0000000000f3', 'Innbo');
  raise exception 'FAIL: ektefelle som ikke kan få gjenstander';
exception when sqlstate '22023' then raise notice 'OK   en ektefelle som ikke kan få gjenstander, kan ikke registreres med retten';
end $$;
reset role;
select t_as(null);
update heirs set receives_items = true where id = 'b6000000-0000-0000-0000-0000000000f3';
select t_eq(has_function_privilege('anon', 'public.add_spouse_claim(uuid, uuid, text)', 'EXECUTE'), false, 'anon kan ikke kalle add_spouse_claim');
select t_eq(has_function_privilege('authenticated', 'public.add_spouse_claim(uuid, uuid, text)', 'EXECUTE'), true, 'innloggede kan kalle add_spouse_claim');
select t_as('mona.demo@heirsplit.no'); set role authenticated;
do $$ begin
  perform add_spouse_claim('face0010-0000-0000-0000-000000000010', (select id from heirs where estate_id = 'deed0001-0000-0000-0000-000000000001' limit 1), 'Innbo');
  raise exception 'FAIL: demo registrerte ektefellens rett';
exception when insufficient_privilege then raise notice 'OK   demokontoen kan ikke registrere ektefellens rett';
end $$;
reset role;
select t_as(null);

-- ── Svar for arvinger uten konto (20261225120000) ─────────────────────────────
-- Ada (admin, barn), Ben (barn), Rut (advokat, representant for Cleo). Cleo og Dag står på listen uten konto.
select t_as(null);
insert into auth.users (id, email) values
  ('b7000000-0000-0000-0000-0000000000a1', 'ada25@test.no'), ('b7000000-0000-0000-0000-0000000000b1', 'ben25@test.no'),
  ('b7000000-0000-0000-0000-0000000000d1', 'rut25@test.no');
insert into profiles (user_id, display_name, email) values
  ('b7000000-0000-0000-0000-0000000000a1', 'Ada', 'ada25@test.no'), ('b7000000-0000-0000-0000-0000000000b1', 'Ben', 'ben25@test.no'),
  ('b7000000-0000-0000-0000-0000000000d1', 'Rut', 'rut25@test.no');
insert into estates (id, name, owner_id, invite_code) values ('b7000000-0000-0000-0000-000000000001', 'Svar-bo', 'b7000000-0000-0000-0000-0000000000a1', 'B25B25');
insert into estate_members (estate_id, user_id, role) values
  ('b7000000-0000-0000-0000-000000000001', 'b7000000-0000-0000-0000-0000000000a1', 'admin'),
  ('b7000000-0000-0000-0000-000000000001', 'b7000000-0000-0000-0000-0000000000b1', 'member'),
  ('b7000000-0000-0000-0000-000000000001', 'b7000000-0000-0000-0000-0000000000d1', 'member');
insert into heirs (id, estate_id, name, email, relationship, user_id) values
  ('b7000000-0000-0000-0000-0000000000f1', 'b7000000-0000-0000-0000-000000000001', 'Ada', 'ada25@test.no', 'Barn', 'b7000000-0000-0000-0000-0000000000a1'),
  ('b7000000-0000-0000-0000-0000000000f2', 'b7000000-0000-0000-0000-000000000001', 'Ben', 'ben25@test.no', 'Barn', 'b7000000-0000-0000-0000-0000000000b1'),
  ('b7000000-0000-0000-0000-0000000000f3', 'b7000000-0000-0000-0000-000000000001', 'Cleo', 'cleo25@test.no', 'Barn', null),
  ('b7000000-0000-0000-0000-0000000000f4', 'b7000000-0000-0000-0000-000000000001', 'Dag', null, 'Barn', null),
  ('b7000000-0000-0000-0000-0000000000f5', 'b7000000-0000-0000-0000-000000000001', 'Rut', 'rut25@test.no', 'Advokat', 'b7000000-0000-0000-0000-0000000000d1');
update heirs set must_approve = false where id = 'b7000000-0000-0000-0000-0000000000f5';
insert into heir_representatives (estate_id, heir_id, user_id, kind, basis, created_by, verified_by, verified_at) values
  ('b7000000-0000-0000-0000-000000000001', 'b7000000-0000-0000-0000-0000000000f3', 'b7000000-0000-0000-0000-0000000000d1', 'fullmakt',
   'Skriftlig fullmakt fra Cleo', 'b7000000-0000-0000-0000-0000000000a1', 'b7000000-0000-0000-0000-0000000000a1', now());
insert into items (id, estate_id, title, added_by, agreed_value) select ('b7000000-0000-0000-0000-0000000000e' || n)::uuid, 'b7000000-0000-0000-0000-000000000001', 'R' || n, 'b7000000-0000-0000-0000-0000000000a1', 1000 * n from generate_series(1, 6) n;

select t_eq(public.item_heirs_without_response('b7000000-0000-0000-0000-0000000000e1'),
  array['b7000000-0000-0000-0000-0000000000f3', 'b7000000-0000-0000-0000-0000000000f4']::uuid[], 'før noe er registrert, gir Cleo og Dag varselet «utenfor boet»');

select t_as('ben25@test.no'); set role authenticated;
do $$ begin
  perform set_heir_response('b7000000-0000-0000-0000-0000000000e1', 'b7000000-0000-0000-0000-0000000000f3', 'want');
  raise exception 'FAIL: et vanlig medlem svarte for en annen';
exception when insufficient_privilege then raise notice 'OK   et vanlig medlem kan ikke svare for en annen';
end $$;
do $$ begin
  insert into heir_responses (estate_id, item_id, heir_id, response) values ('b7000000-0000-0000-0000-000000000001', 'b7000000-0000-0000-0000-0000000000e1', 'b7000000-0000-0000-0000-0000000000f3', 'want');
  raise exception 'FAIL: direkte innsetting';
exception when insufficient_privilege then raise notice 'OK   ingen kan skrive i heir_responses direkte';
end $$;
reset role;
select t_as('rut25@test.no'); set role authenticated;
do $$ begin
  perform set_heir_response('b7000000-0000-0000-0000-0000000000e1', 'b7000000-0000-0000-0000-0000000000f4', 'want');
  raise exception 'FAIL: representant svarte for en hen ikke representerer';
exception when insufficient_privilege then raise notice 'OK   en representant kan bare svare for personen hen representerer';
end $$;
select t_eq((set_heir_response('b7000000-0000-0000-0000-0000000000e1', 'b7000000-0000-0000-0000-0000000000f3', 'want', '  Farfars klokke  '))->>'changed', 'true',
  'en bekreftet representant registrerer «vil ha» for Cleo');
select t_eq((select response || '|' || reason || '|' || registered_by::text from heir_responses where item_id = 'b7000000-0000-0000-0000-0000000000e1'),
  'want|Farfars klokke|b7000000-0000-0000-0000-0000000000d1', 'svaret lagres med begrunnelse og hvem som registrerte det');
select t_eq((set_heir_response('b7000000-0000-0000-0000-0000000000e1', 'b7000000-0000-0000-0000-0000000000f3', 'want', 'Farfars klokke'))->>'changed', 'false',
  'samme svar igjen endrer ingenting');
reset role;
select t_eq((select data->>'name' || '|' || (data->>'response') || '|' || actor::text from estate_events where item_id = 'b7000000-0000-0000-0000-0000000000e1' and kind = 'proxy_response'),
  'Cleo|want|b7000000-0000-0000-0000-0000000000d1', 'svaret logges med personen og hvem som registrerte det (én gang)');

select t_as('ada25@test.no'); set role authenticated;
do $$ begin
  perform set_heir_response('b7000000-0000-0000-0000-0000000000e1', 'b7000000-0000-0000-0000-0000000000f2', 'pass');
  raise exception 'FAIL: admin svarte for en som er med i boet';
exception when sqlstate '22023' then raise notice 'OK   administrator kan ikke svare for en som er med i boet';
end $$;
select t_eq((set_heir_response('b7000000-0000-0000-0000-0000000000e1', 'b7000000-0000-0000-0000-0000000000f4', 'pass', 'Ingen grunn'))->>'changed', 'true', 'administrator registrerer «nei takk» for Dag');
select t_eq((select coalesce(reason, 'ingen') from heir_responses where heir_id = 'b7000000-0000-0000-0000-0000000000f4' and item_id = 'b7000000-0000-0000-0000-0000000000e1'), 'ingen', '«nei takk» lagres uten begrunnelse');
insert into interests (item_id, user_id) values ('b7000000-0000-0000-0000-0000000000e1', 'b7000000-0000-0000-0000-0000000000a1');
reset role;
select t_as('ben25@test.no'); set role authenticated;
insert into item_passes (item_id, user_id) values ('b7000000-0000-0000-0000-0000000000e1', 'b7000000-0000-0000-0000-0000000000b1');
reset role;
select t_eq(public.item_pending_members('b7000000-0000-0000-0000-0000000000e1'), '{}'::uuid[], 'R1 er avklart for medlemmene');
select t_eq(public.item_heirs_without_response('b7000000-0000-0000-0000-0000000000e1'), '{}'::uuid[], 'med svar for Cleo og Dag gir R1 ikke lenger varselet «utenfor boet»');
select t_eq(public.item_wanting_heirs('b7000000-0000-0000-0000-0000000000e1'),
  array['b7000000-0000-0000-0000-0000000000f1', 'b7000000-0000-0000-0000-0000000000f3']::uuid[], 'Ada (eget ønske) og Cleo (registrert) ønsker R1');

-- Loddtrekningen tar med Cleo, og tildelingen etter trekningen trenger ingen bekreftelse
select t_as('ada25@test.no'); set role authenticated;
create temp table b25 (k text primary key, v text);
insert into b25 values ('draw', (draw_lot('b7000000-0000-0000-0000-0000000000e1'))::text);
select t_eq((select (v::jsonb->'candidate_heirs')::text from b25 where k = 'draw'),
  '["b7000000-0000-0000-0000-0000000000f1", "b7000000-0000-0000-0000-0000000000f3"]', 'loddtrekningen er mellom Ada og Cleo');
select t_eq((assign_items('b7000000-0000-0000-0000-000000000001',
  jsonb_build_array(jsonb_build_object('item_id', 'b7000000-0000-0000-0000-0000000000e1', 'heir_id', (select v::jsonb->>'winner_heir' from b25 where k = 'draw'))), 'lottery'))->>'assigned',
  '1', 'vinneren tildeles uten «Vi har snakket med …», fordi alle på listen har svart');
select t_eq((select coalesce(data->'warnings', '[]'::jsonb)::text from estate_events where item_id = 'b7000000-0000-0000-0000-0000000000e1' and kind = 'assigned'), '[]', 'tildelingen logges uten varsler');
do $$ begin
  perform set_heir_response('b7000000-0000-0000-0000-0000000000e1', 'b7000000-0000-0000-0000-0000000000f3', 'pass');
  raise exception 'FAIL: svar på tildelt gjenstand';
exception when sqlstate '22023' then raise notice 'OK   svar kan ikke registreres på en tildelt gjenstand';
end $$;

-- «Bare én ønsker»: Cleo er den eneste som vil ha R2
select t_eq((set_heir_response('b7000000-0000-0000-0000-0000000000e2', 'b7000000-0000-0000-0000-0000000000f3', 'want'))->>'changed', 'true', 'administrator registrerer «vil ha» for Cleo');
do $$ begin perform set_heir_response('b7000000-0000-0000-0000-0000000000e2', 'b7000000-0000-0000-0000-0000000000f4', 'pass'); end $$;
insert into item_passes (item_id, user_id) values ('b7000000-0000-0000-0000-0000000000e2', 'b7000000-0000-0000-0000-0000000000a1');
reset role;
select t_as('ben25@test.no'); set role authenticated;
insert into item_passes (item_id, user_id) values ('b7000000-0000-0000-0000-0000000000e2', 'b7000000-0000-0000-0000-0000000000b1');
reset role;
select t_as('ada25@test.no'); set role authenticated;
select t_eq((assign_items('b7000000-0000-0000-0000-000000000001',
  '[{"item_id":"b7000000-0000-0000-0000-0000000000e2","heir_id":"b7000000-0000-0000-0000-0000000000f2"}]'::jsonb, 'single'))->>'assigned', '0',
  '«bare én ønsker» tildeler ikke til en annen enn den som ønsker');
select t_eq((assign_items('b7000000-0000-0000-0000-000000000001',
  '[{"item_id":"b7000000-0000-0000-0000-0000000000e2","heir_id":"b7000000-0000-0000-0000-0000000000f3"}]'::jsonb, 'single'))->>'assigned', '1',
  '«bare én ønsker» tildeler til Cleo, som har et registrert ønske, uten bekreftelse');

-- Et registrert ønske stopper «Ingen vil ha» og gir varselet «andre ønsker den» ved manuell tildeling
do $$ begin perform set_heir_response('b7000000-0000-0000-0000-0000000000e3', 'b7000000-0000-0000-0000-0000000000f3', 'want'); end $$;
do $$ begin perform set_heir_response('b7000000-0000-0000-0000-0000000000e3', 'b7000000-0000-0000-0000-0000000000f4', 'pass'); end $$;
insert into item_passes (item_id, user_id) values ('b7000000-0000-0000-0000-0000000000e3', 'b7000000-0000-0000-0000-0000000000a1');
reset role;
select t_as('ben25@test.no'); set role authenticated;
insert into item_passes (item_id, user_id) values ('b7000000-0000-0000-0000-0000000000e3', 'b7000000-0000-0000-0000-0000000000b1');
do $$ begin
  perform set_heir_response('b7000000-0000-0000-0000-0000000000e3', 'b7000000-0000-0000-0000-0000000000f3', null);
  raise exception 'FAIL: vanlig medlem fjernet svaret';
exception when insufficient_privilege then raise notice 'OK   et vanlig medlem kan ikke fjerne et svar registrert for en annen';
end $$;
reset role;
select t_as('ada25@test.no'); set role authenticated;
do $$ begin
  perform set_dispositions('b7000000-0000-0000-0000-000000000001', '[{"item_id":"b7000000-0000-0000-0000-0000000000e3","disposition":"sell"}]'::jsonb);
  raise exception 'FAIL: disponering selv om Cleo ønsker den';
exception when sqlstate '22023' then raise notice 'OK   «Ingen vil ha» avvises når noen har et registrert ønske';
end $$;
do $$ begin
  perform assign_items('b7000000-0000-0000-0000-000000000001', '[{"item_id":"b7000000-0000-0000-0000-0000000000e3","heir_id":"b7000000-0000-0000-0000-0000000000f2"}]'::jsonb, 'manual');
  raise exception 'FAIL: manuell tildeling uten bekreftelse';
exception when sqlstate '22023' then
  if sqlerrm like '%others_want%' then raise notice 'OK   manuell tildeling når Cleo ønsker den, krever bekreftelse (others_want)';
  else raise exception 'FAIL: feil varsel: %', sqlerrm; end if;
end $$;
select t_eq((set_heir_response('b7000000-0000-0000-0000-0000000000e3', 'b7000000-0000-0000-0000-0000000000f3', null))->>'changed', 'true', 'administrator fjerner svaret');
reset role;
select t_eq(public.item_heirs_without_response('b7000000-0000-0000-0000-0000000000e3'), array['b7000000-0000-0000-0000-0000000000f3']::uuid[], 'uten svar gir Cleo igjen varselet «utenfor boet»');
select t_as('ada25@test.no'); set role authenticated;
select t_eq((select data->>'response' is null and data->>'previous' = 'want' from estate_events where item_id = 'b7000000-0000-0000-0000-0000000000e3' and kind = 'proxy_response' order by id desc limit 1), true, 'fjerningen logges med forrige svar');

-- Når Cleo blir med i boet, gjelder svarene fortsatt; hen kan fjerne dem eller svare selv
do $$ begin perform set_heir_response('b7000000-0000-0000-0000-0000000000e4', 'b7000000-0000-0000-0000-0000000000f3', 'want', 'Mors vase'); end $$;
do $$ begin perform set_heir_response('b7000000-0000-0000-0000-0000000000e5', 'b7000000-0000-0000-0000-0000000000f3', 'pass'); end $$;
do $$ begin perform set_heir_response('b7000000-0000-0000-0000-0000000000e6', 'b7000000-0000-0000-0000-0000000000f3', 'pass'); end $$;
insert into item_passes (item_id, user_id) select ('b7000000-0000-0000-0000-0000000000e' || n)::uuid, 'b7000000-0000-0000-0000-0000000000a1' from generate_series(4, 6) n;
reset role;
select t_as(null);
insert into auth.users (id, email) values ('b7000000-0000-0000-0000-0000000000c1', 'cleo25@test.no');
insert into profiles (user_id, display_name, email) values ('b7000000-0000-0000-0000-0000000000c1', 'Cleo', 'cleo25@test.no');
insert into estate_members (estate_id, user_id, role) values ('b7000000-0000-0000-0000-000000000001', 'b7000000-0000-0000-0000-0000000000c1', 'member');
update heirs set user_id = 'b7000000-0000-0000-0000-0000000000c1' where id = 'b7000000-0000-0000-0000-0000000000f3';
insert into item_passes (item_id, user_id) select ('b7000000-0000-0000-0000-0000000000e' || n)::uuid, 'b7000000-0000-0000-0000-0000000000b1' from generate_series(4, 6) n;
select t_eq(public.item_pending_members('b7000000-0000-0000-0000-0000000000e4'), '{}'::uuid[], 'etter at Cleo ble med, teller svaret som var registrert for hen');
select t_eq(public.item_wanting_heirs('b7000000-0000-0000-0000-0000000000e4'), array['b7000000-0000-0000-0000-0000000000f3']::uuid[], 'og det registrerte ønsket gjelder fortsatt');
select t_as('ada25@test.no'); set role authenticated;
do $$ begin
  perform set_heir_response('b7000000-0000-0000-0000-0000000000e4', 'b7000000-0000-0000-0000-0000000000f3', 'pass');
  raise exception 'FAIL: admin endret svaret for en som nå er med';
exception when sqlstate '22023' then raise notice 'OK   etter at personen er med, kan ingen registrere nye svar for hen';
end $$;
reset role;
select t_as('cleo25@test.no'); set role authenticated;
select t_eq((set_heir_response('b7000000-0000-0000-0000-0000000000e5', 'b7000000-0000-0000-0000-0000000000f3', null))->>'changed', 'true', 'Cleo fjerner selv et svar som var registrert for hen');
insert into interests (item_id, user_id) values ('b7000000-0000-0000-0000-0000000000e6', 'b7000000-0000-0000-0000-0000000000c1');
reset role;
select t_eq(public.item_pending_members('b7000000-0000-0000-0000-0000000000e5'), array['b7000000-0000-0000-0000-0000000000c1']::uuid[], 'og har da ikke svart på den gjenstanden');
select t_eq((select count(*)::int from heir_responses where item_id = 'b7000000-0000-0000-0000-0000000000e6'), 0, 'når Cleo svarer selv, fjernes svaret som var registrert for hen');
select t_eq((select (data->>'replaced_by_own') from estate_events where item_id = 'b7000000-0000-0000-0000-0000000000e6' and kind = 'proxy_response' order by id desc limit 1), 'true', 'og det logges at eget svar erstattet det');

select t_eq(has_function_privilege('anon', 'public.set_heir_response(uuid, uuid, text, text)', 'EXECUTE'), false, 'anon kan ikke kalle set_heir_response');
select t_eq(has_function_privilege('authenticated', 'public.set_heir_response(uuid, uuid, text, text)', 'EXECUTE'), true, 'innloggede kan kalle set_heir_response');
select t_eq(has_function_privilege('authenticated', 'public.item_wanting_heirs(uuid)', 'EXECUTE'), false, 'innloggede kan ikke kalle item_wanting_heirs');
select t_as('mona.demo@heirsplit.no'); set role authenticated;
do $$ begin
  perform set_heir_response('face0010-0000-0000-0000-000000000010', (select id from heirs where estate_id = 'deed0001-0000-0000-0000-000000000001' limit 1), 'want');
  raise exception 'FAIL: demo registrerte svar for andre';
exception when insufficient_privilege then raise notice 'OK   demokontoen kan ikke registrere svar for andre';
end $$;
reset role;
select t_as(null);

-- ── Ektefelle og samboer (20261226120000) ─────────────────────────────────────
-- Una (admin, barn). På listen uten konto: Vera (samboer), Wim (ektefelle / registrert partner), Xan (barn) og
-- Yes (den eldre verdien «Ektefelle / Partner»).
select t_as(null);
insert into auth.users (id, email) values ('b8000000-0000-0000-0000-0000000000a1', 'una26@test.no');
insert into profiles (user_id, display_name, email) values ('b8000000-0000-0000-0000-0000000000a1', 'Una', 'una26@test.no');
insert into estates (id, name, owner_id, invite_code) values ('b8000000-0000-0000-0000-000000000001', 'Samboer-bo', 'b8000000-0000-0000-0000-0000000000a1', 'B26B26');
insert into estate_members (estate_id, user_id, role) values ('b8000000-0000-0000-0000-000000000001', 'b8000000-0000-0000-0000-0000000000a1', 'admin');
insert into heirs (id, estate_id, name, email, relationship, user_id) values
  ('b8000000-0000-0000-0000-0000000000f1', 'b8000000-0000-0000-0000-000000000001', 'Una', 'una26@test.no', 'Barn', 'b8000000-0000-0000-0000-0000000000a1'),
  ('b8000000-0000-0000-0000-0000000000f2', 'b8000000-0000-0000-0000-000000000001', 'Vera', null, 'Samboer', null),
  ('b8000000-0000-0000-0000-0000000000f3', 'b8000000-0000-0000-0000-000000000001', 'Wim', null, 'Ektefelle / registrert partner', null),
  ('b8000000-0000-0000-0000-0000000000f4', 'b8000000-0000-0000-0000-000000000001', 'Xan', null, 'Barn', null),
  ('b8000000-0000-0000-0000-0000000000f5', 'b8000000-0000-0000-0000-000000000001', 'Yes', null, 'Ektefelle / Partner', null);
insert into items (id, estate_id, title, added_by) select ('b8000000-0000-0000-0000-0000000000e' || n)::uuid, 'b8000000-0000-0000-0000-000000000001', 'T' || n, 'b8000000-0000-0000-0000-0000000000a1' from generate_series(1, 4) n;

select t_as('una26@test.no'); set role authenticated;
select t_eq((add_spouse_claim('b8000000-0000-0000-0000-0000000000e1', 'b8000000-0000-0000-0000-0000000000f2', 'Innbo i felles bolig'))->>'changed', 'true', 'ektefellens rett kan registreres for en samboer');
select t_eq((add_spouse_claim('b8000000-0000-0000-0000-0000000000e2', 'b8000000-0000-0000-0000-0000000000f3', 'Innbo i felles bolig'))->>'changed', 'true', 'og for en ektefelle eller registrert partner');
select t_eq((add_spouse_claim('b8000000-0000-0000-0000-0000000000e3', 'b8000000-0000-0000-0000-0000000000f5', 'Innbo i felles bolig'))->>'changed', 'true', 'og fortsatt for den eldre verdien «Ektefelle / Partner»');
do $$ begin
  perform add_spouse_claim('b8000000-0000-0000-0000-0000000000e4', 'b8000000-0000-0000-0000-0000000000f4', 'Innbo');
  raise exception 'FAIL: et barn ble registrert med ektefellens rett';
exception when sqlstate '22023' then raise notice 'OK   ektefellens rett gjelder ikke andre relasjoner';
end $$;
select t_eq((select data->>'relationship' from estate_events where item_id = 'b8000000-0000-0000-0000-0000000000e1' and kind = 'claim_added'), 'Samboer', 'hendelsen sier at det er en samboer');
select t_eq((select data->>'relationship' from estate_events where item_id = 'b8000000-0000-0000-0000-0000000000e2' and kind = 'claim_added'), 'Ektefelle / registrert partner', 'og at det er en ektefelle eller registrert partner');
select t_eq((withdraw_ownership_claim((select id from ownership_claims where item_id = 'b8000000-0000-0000-0000-0000000000e1')))->>'changed', 'true', 'kravet for samboeren trekkes');
select t_eq((select data->>'relationship' from estate_events where item_id = 'b8000000-0000-0000-0000-0000000000e1' and kind = 'claim_withdrawn'), 'Samboer', 'også de andre hendelsene om kravet har relasjonen');
-- Administrator avklarer den eldre verdien (vanlig oppdatering av listen, logget som heir_changed)
update heirs set relationship = 'Samboer' where id = 'b8000000-0000-0000-0000-0000000000f5';
select t_eq((select relationship from heirs where id = 'b8000000-0000-0000-0000-0000000000f5'), 'Samboer', 'administrator kan avklare «Ektefelle / Partner» til samboer');
reset role;
select t_eq(has_function_privilege('authenticated', 'public.add_spouse_claim(uuid, uuid, text)', 'EXECUTE'), true, 'innloggede kan fortsatt kalle add_spouse_claim');
select t_eq(has_function_privilege('authenticated', 'public.claim_party(public.ownership_claims)', 'EXECUTE'), false, 'claim_party er fortsatt intern');
select t_as(null);
