-- Tilbakerulling av 20261130120100_estates_insert_paid_only.sql: klienten kan igjen opprette bo selv (uten betaling).
create policy "estates_insert" on public.estates for insert with check (
  owner_id = auth.uid() and not public.is_demo_user()
);
