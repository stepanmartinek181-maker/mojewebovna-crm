# MojeWebovna – CRM pro volání

Jednoduché CRM pro brigádníka, který obvolává malé podniky (pekárny, cukrárny, kadeřnictví, barbery, kosmetiku, květinářství, řeznictví, kavárny) a nabízí jim web od MojeWebovny. CRM samo nikomu nevolá ani nepíše.

## Co umí

- **Volat:** jedna firma po druhé. Telefon na kliknutí, proč voláme, co nabídnout, pokyn od šéfa. Po hovoru jedno z pěti tlačítek a poznámka.
- **Firmy:** celý seznam s hledáním a filtry, zaškrtnutí u obvolaných, detail s historií hovorů. Firmu jde přidat ručně.
- **Jak volat:** návod pro volajícího. Šéf ho přepíše přímo v CRM.
- **Přehled:** dnešní hovory, kdo má zájem (těm se ozve Štěpán), domluvené hovory, záloha do souboru.
- **Každý den nové firmy:** `scripts/najdi-firmy.mjs` vezme podniky s telefonem z OpenStreetMap (zdarma, bez klíče), vynechá řetězce a firmy, které už v CRM jsou, a zkontroluje jejich web. Firmy s webem v pořádku nepřidává.

## Jak poznat, proč je firma v seznamu

| Štítek | Co automat zjistil |
|---|---|
| Web nenalezen | na mapě u firmy není web. Může existovat, před hovorem ji vyhledej |
| Jen sociální síť | místo webu je odkaz na Facebook, Instagram nebo katalog |
| Web nefunguje | adresa neexistuje, má neplatný certifikát nebo vrací chybu |
| Web není pro mobil | stránce chybí nastavení pro malý displej |
| Starší web | bez https, starý rok v patičce nebo zastaralý kód |

Je to hrubé síto, ne rozbor webu. Co přesně říct, si volající ověří minutovým pohledem na web.

## Náhled na tomhle Macu

```bash
node serve.mjs
```

Pak otevři http://127.0.0.1:4860. Bez nastavené databáze běží **zkušební režim**: hovory a poznámky zůstávají jen v prohlížeči, kde je CRM otevřené.

Nové firmy ručně:

```bash
node scripts/najdi-firmy.mjs --pocet 10
```

Oblast je Praha a Středočeský kraj. Jiné kraje: `--kraje CZ-10,CZ-20,CZ-42` (kódy ISO 3166-2). Obory a jejich váha jsou nahoře v `scripts/lib.mjs`.

## Spuštění nonstop v cloudu (dělá se jednou, na Štěpánův pokyn)

1. **Databáze:** v Supabase spustit `supabase/schema.sql`. Přihlašování není: do CRM se chodí tajným odkazem. Nový odkaz vyrobí `node scripts/novy-klic.mjs` (vypíše odkaz a řádek SQL, který se spustí v Supabase). Když někdo z týmu skončí, vyrob nový odkaz a starý přestane platit.
2. **Nastavení:** do `config.js` doplnit adresu projektu a veřejný klíč. Tajný klíč `service_role` sem nikdy nepatří.
3. **GitHub:** nahrát složku do repozitáře a zapnout GitHub Pages z větve `main`. Workflow `Denní nové firmy` pak běží sám každý všední den ráno.

Repozitář je veřejný, takže `data/firmy.json` uvidí každý, kdo zná adresu. Jsou v něm jen veřejné údaje podniků z mapy. Hovory, poznámky a pokyny jsou v databázi a bez tajného odkazu se k nim nikdo nedostane. Kdo odkaz má, vidí a může měnit všechno, proto ho posílej jen lidem, kteří volají.

## AI pomocník (nepovinné)

Tlačítko „Nevím, co odpovědět“ umí hotové odpovědi zdarma. Opravdová AI (Claude) se zapne takhle:

1. V Supabase musí běžet databáze podle `supabase/schema.sql` (je v něm i počítadlo otázek).
2. Edge Functions → nová funkce `pomocnik` s obsahem `supabase/functions/pomocnik/index.ts`.
3. Edge Functions → Secrets → `ANTHROPIC_API_KEY`. Klíč patří jen tam, ne do `config.js`.
4. V `config.js` nastav `aiPomocnik: true`.

Platí se za každou otázku z kreditu Claude API. Výchozí je nejlevnější model `claude-haiku-5-5` a strop 100 otázek denně za celý tým; obojí jde změnit tajnými hodnotami `CRM_AI_MODEL` a `CRM_AI_DENNI_LIMIT`. AI dostane údaje o firmě z karty, návod a otázku. Hotové odpovědi zůstávají pod ní jako záloha.

## Testy

```bash
node --test scripts/lib.test.mjs
```
