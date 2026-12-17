-- Databáze CRM pro volání. Spusť jednou v Supabase → SQL Editor.
-- Jedna tabulka: stav každé firmy (hovory, poznámky, pokyny), ručně přidané firmy a návod.
-- Přístup má jen přihlášený člen týmu. Bez přihlášení se nedá nic číst ani zapisovat.
begin;

create table public.crm_zaznamy (
  id text primary key check (char_length(id) between 1 and 120),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 200000),
  upraveno timestamptz not null default now()
);

alter table public.crm_zaznamy enable row level security;
alter table public.crm_zaznamy force row level security;

revoke all on public.crm_zaznamy from public, anon, authenticated;
grant select, insert, update on public.crm_zaznamy to authenticated;

create policy crm_cteni on public.crm_zaznamy for select to authenticated using (true);
create policy crm_vlozeni on public.crm_zaznamy for insert to authenticated with check (true);
create policy crm_uprava on public.crm_zaznamy for update to authenticated using (true) with check (true);

commit;

-- Pak v Supabase:
-- 1. Authentication → Sign In / Providers → vypni „Allow new users to sign up“,
--    ať si účet nemůže založit nikdo cizí.
-- 2. Authentication → Users → Add user: účet pro sebe, pro Zdeňka a pro brigádníka
--    (e-mail + heslo, zaškrtni Auto Confirm User).
-- 3. Project Settings → API: zkopíruj Project URL a „publishable“ klíč do config.js.
