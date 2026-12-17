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

-- AI pomocník: počítadlo otázek kvůli dennímu stropu. Přímo do tabulky nikdo nevidí,
-- zapisuje se jen přes funkci níž (volá ji funkce „pomocnik“ právy přihlášeného uživatele).
create table public.crm_ai_dotazy (
  id bigint generated always as identity primary key,
  kdo uuid not null,
  kdy timestamptz not null default now()
);
create index crm_ai_dotazy_kdy on public.crm_ai_dotazy (kdy);
alter table public.crm_ai_dotazy enable row level security;
revoke all on public.crm_ai_dotazy from public, anon, authenticated;

create function public.crm_ai_zapocti(denni_limit integer) returns boolean
language plpgsql security definer set search_path = '' as $fn$
declare
  pocet integer;
  od timestamptz := date_trunc('day', now() at time zone 'Europe/Prague') at time zone 'Europe/Prague';
begin
  if auth.uid() is null then raise exception 'neprihlasen'; end if;
  perform pg_advisory_xact_lock(4860001);
  select count(*) into pocet from public.crm_ai_dotazy where kdy >= od;
  if pocet >= denni_limit then return false; end if;
  insert into public.crm_ai_dotazy (kdo) values (auth.uid());
  return true;
end $fn$;
revoke all on function public.crm_ai_zapocti(integer) from public, anon;
grant execute on function public.crm_ai_zapocti(integer) to authenticated;

commit;

-- Pak v Supabase:
-- 1. Authentication → Sign In / Providers → vypni „Allow new users to sign up“,
--    ať si účet nemůže založit nikdo cizí.
-- 2. Authentication → Users → Add user: účet pro sebe, pro Zdeňka a pro brigádníka
--    (e-mail + heslo, zaškrtni Auto Confirm User).
-- 3. Project Settings → API: zkopíruj Project URL a „publishable“ klíč do config.js.
--
-- AI pomocník (nepovinné, stojí peníze za každou otázku):
-- 4. Edge Functions → Deploy a new function → název „pomocnik“, vlož obsah souboru
--    supabase/functions/pomocnik/index.ts.
-- 5. Edge Functions → Secrets → přidej ANTHROPIC_API_KEY (klíč z console.anthropic.com).
--    Klíč nikdy nedávej do config.js ani do chatu.
-- 6. V config.js přepni aiPomocnik na true.
