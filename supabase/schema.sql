-- Databáze CRM pro volání. Spusť jednou v Supabase → SQL Editor.
-- Přístup: bez e-mailu a hesla, tajným odkazem. V databázi je jen otisk klíče z odkazu.
-- Na tabulky přímo nikdo nemůže, všechno jde přes funkce crm_*, které klíč ověří.
begin;

create table public.crm_zaznamy (
  id text primary key check (char_length(id) between 1 and 120),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 200000),
  upraveno timestamptz not null default now()
);
alter table public.crm_zaznamy enable row level security;
revoke all on public.crm_zaznamy from public, anon, authenticated;

-- Počítadlo otázek na AI pomocníka kvůli dennímu stropu.
create table public.crm_ai_dotazy (
  id bigint generated always as identity primary key,
  kdy timestamptz not null default now()
);
create index crm_ai_dotazy_kdy on public.crm_ai_dotazy (kdy);
alter table public.crm_ai_dotazy enable row level security;
revoke all on public.crm_ai_dotazy from public, anon, authenticated;

create table if not exists public.crm_pristup (
  otisk text primary key,
  vytvoreno timestamptz not null default now()
);
alter table public.crm_pristup enable row level security;
revoke all on public.crm_pristup from public, anon, authenticated;

create function public.crm_over(klic text) returns void
language plpgsql stable security definer set search_path = '' as $fn$
begin
  if klic is null or not exists (
    select 1 from public.crm_pristup where otisk = encode(sha256(convert_to(klic, 'UTF8')), 'hex')
  ) then
    raise exception 'neplatny klic' using errcode = '42501';
  end if;
end $fn$;

create function public.crm_nacti_vse(klic text) returns setof public.crm_zaznamy
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform public.crm_over(klic);
  return query select * from public.crm_zaznamy;
end $fn$;

create function public.crm_nacti(klic text, zaznam_id text) returns setof public.crm_zaznamy
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform public.crm_over(klic);
  return query select * from public.crm_zaznamy where id = zaznam_id;
end $fn$;

create function public.crm_uloz(klic text, zaznam_id text, zaznam_data jsonb) returns setof public.crm_zaznamy
language plpgsql security definer set search_path = '' as $fn$
begin
  perform public.crm_over(klic);
  return query
    insert into public.crm_zaznamy (id, data, upraveno) values (zaznam_id, zaznam_data, now())
    on conflict (id) do update set data = excluded.data, upraveno = now()
    returning *;
end $fn$;

create function public.crm_ai_zapocti(klic text, denni_limit integer) returns boolean
language plpgsql security definer set search_path = '' as $fn$
declare
  pocet integer;
  od timestamptz := date_trunc('day', now() at time zone 'Europe/Prague') at time zone 'Europe/Prague';
begin
  perform public.crm_over(klic);
  perform pg_advisory_xact_lock(4860001);
  select count(*) into pocet from public.crm_ai_dotazy where kdy >= od;
  if pocet >= denni_limit then return false; end if;
  insert into public.crm_ai_dotazy default values;
  return true;
end $fn$;

revoke all on function public.crm_over(text), public.crm_nacti_vse(text), public.crm_nacti(text, text),
  public.crm_uloz(text, text, jsonb), public.crm_ai_zapocti(text, integer) from public, anon, authenticated;
grant execute on function public.crm_nacti_vse(text), public.crm_nacti(text, text),
  public.crm_uloz(text, text, jsonb), public.crm_ai_zapocti(text, integer) to anon, authenticated;

commit;

-- Pak:
-- 1. Authentication → Sign In / Providers → vypni „Allow new users to sign up“.
-- 2. Vyrob tajný odkaz: node scripts/novy-klic.mjs
--    Vypíše odkaz pro tým a jeden řádek SQL, který tady spustíš. Tím začne odkaz platit.
--    Stejně se odkaz mění, když někdo z týmu skončí: starý tím přestane platit.
-- 3. Project Settings → API Keys: Project URL a „publishable“ klíč patří do config.js.
--
-- AI pomocník (nepovinné, stojí peníze za každou otázku):
-- 4. Edge Functions → nová funkce „pomocnik“ s obsahem supabase/functions/pomocnik/index.ts,
--    v jejím nastavení vypni „Verify JWT with legacy secret“ (přístup ověřuje kód funkce klíčem z odkazu).
-- 5. Edge Functions → Secrets → ANTHROPIC_API_KEY (klíč z console.anthropic.com).
--    Klíč nikdy nedávej do config.js ani do chatu.
-- 6. V config.js přepni aiPomocnik na true.
