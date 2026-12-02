-- Betaling for nye bo (Stripe Checkout, engangsbeløp per bo).
--
-- Flyten:
--  1. Edge-funksjonen estate-checkout lager en ordre her (service role) og en Checkout-økt i Stripe.
--  2. Brukeren betaler hos Stripe og sendes tilbake til appen.
--  3. Stripe varsler stripe-webhook (eller appen spør estate-checkout med «confirm»). Begge kaller
--     complete_estate_order(), som oppretter boet med kjøperen som eier og administrator – én gang per ordre.
--
-- Denne fila endrer ingenting for appen som er i drift, og kan kjøres før betalingen testes i forhåndsvisningen
-- (som bruker samme database). At klienten ikke lenger kan opprette bo selv, kommer i neste migrering
-- (20261130120100_estates_insert_paid_only.sql), som kjøres når frontenden med betaling er i drift.
--
-- Demokontoene kan ikke kjøpe: estate-checkout avviser dem, og complete_estate_order() stopper for dem.

create table if not exists public.estate_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  estate_name text not null check (char_length(btrim(estate_name)) between 1 and 200),
  estate_description text not null default '' check (char_length(estate_description) <= 500),
  -- Hvor kjøpet startet (bare for å sende brukeren tilbake dit): «Nytt bo» på /app eller veiviseren
  source text not null default 'app' check (source in ('app', 'veiviser')),
  status text not null default 'pending' check (status in ('pending', 'completed', 'expired', 'failed')),
  -- Beløpet Stripe-økten ble laget med, i øre, og valutaen. Betalingen må være lik for at boet opprettes.
  amount integer check (amount > 0),
  currency text check (currency ~ '^[a-z]{3}$'),
  stripe_session_id text unique,
  stripe_payment_intent text,
  estate_id uuid references public.estates(id) on delete set null,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists estate_orders_user_idx on public.estate_orders (user_id, created_at desc);

alter table public.estate_orders enable row level security;

-- Brukeren ser sine egne ordrer. Ingen kan skrive fra appen; alt går gjennom edge-funksjonene (service role).
drop policy if exists "estate_orders_select_own" on public.estate_orders;
create policy "estate_orders_select_own" on public.estate_orders for select using (user_id = auth.uid());
revoke insert, update, delete on public.estate_orders from anon, authenticated;
revoke all on public.estate_orders from anon;
grant select on public.estate_orders to authenticated;
grant all on public.estate_orders to service_role;

-- Oppretter boet for en betalt ordre. Kalles bare av service role (edge-funksjonene), etter at Stripe har sagt
-- at økten er betalt. Samme ordre gir alltid samme bo: kalles den igjen (webhook og «confirm» samtidig, eller
-- Stripe som sender varselet på nytt), returneres boet som allerede er laget.
create or replace function public.complete_estate_order(
  p_order uuid, p_session_id text, p_payment_intent text, p_amount integer, p_currency text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  o estate_orders;
  v_estate uuid;
  v_code text;
begin
  select * into o from estate_orders where id = p_order for update;
  if not found then raise exception 'order_not_found'; end if;
  if o.stripe_session_id is null or o.stripe_session_id is distinct from p_session_id then raise exception 'session_mismatch'; end if;
  if o.status = 'completed' then return o.estate_id; end if;
  if p_amount is distinct from o.amount or lower(p_currency) is distinct from o.currency then raise exception 'amount_mismatch'; end if;
  if exists (select 1 from auth.users u where u.id = o.user_id
             and coalesce(u.raw_app_meta_data ->> 'arvklart_demo', '') in ('mona', 'kari', 'lars')) then
    raise exception 'demo_user';
  end if;

  -- Invitasjonskode som i appen før: seks tegn A–Z og 0–9, unik
  loop
    select string_agg(substr('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789', 1 + floor(random() * 36)::int, 1), '')
      into v_code from generate_series(1, 6);
    exit when not exists (select 1 from estates where invite_code = v_code);
  end loop;

  insert into estates (name, description, owner_id, invite_code, branding_color, status)
    values (btrim(o.estate_name), o.estate_description, o.user_id, v_code, '#1F221E', 'active')
    returning id into v_estate;
  insert into estate_members (estate_id, user_id, role) values (v_estate, o.user_id, 'admin');

  update estate_orders
     set status = 'completed', estate_id = v_estate, stripe_payment_intent = p_payment_intent, completed_at = now()
   where id = p_order;
  return v_estate;
end $$;

-- Bare service role (ikke i client_functions): appen kan aldri opprette et bo uten betaling
select public.apply_function_grants();
