#!/usr/bin/env node
// Každý den přidá do data/firmy.json nové firmy k obvolání.
// Zdroj: OpenStreetMap (Overpass API, zdarma, bez klíče). Nikoho nekontaktuje.
// Použití: node scripts/najdi-firmy.mjs [--pocet 10] [--kraje CZ-10,CZ-20]
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { OBORY, KRAJE, SKUPINY, dotaz, firmaZPrvku, posudWeb, vyberNove, jenSocialniSit, prazskeDatum } from './lib.mjs';

const koren = join(dirname(fileURLToPath(import.meta.url)), '..');
const SOUBOR = join(koren, 'data', 'firmy.json');
const SOUBOR_OK = join(koren, 'data', 'weby-v-poradku.json');
const SOUBOR_ZASOBA = join(koren, 'data', 'zasoba.json');
const SERVERY = [
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];
const UA = 'crm-hledani-firem/1.0 (denni davka, male dotazy, zasoba na 14 dni)';

const arg = (jmeno, vychozi) => {
  const i = process.argv.indexOf('--' + jmeno);
  return i > 0 ? process.argv[i + 1] : vychozi;
};
const POCET = Math.max(1, Math.min(50, Number(arg('pocet', 10)) || 10));
const kraje = arg('kraje', Object.keys(KRAJE).join(',')).split(',');
const cekej = (ms) => new Promise((r) => setTimeout(r, ms));

async function nacti(soubor, vychozi) {
  try { return JSON.parse(await readFile(soubor, 'utf8')); } catch { return vychozi; }
}

async function overpass(q) {
  let posledni = '';
  for (let pokus = 0; pokus < 14; pokus++) {
    const server = SERVERY[pokus % SERVERY.length];
    try {
      const r = await fetch(server, {
        method: 'POST',
        headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'data=' + encodeURIComponent(q),
        signal: AbortSignal.timeout(90000),
      });
      if (r.ok) return (await r.json()).elements || [];
      posledni = `${server}: ${r.status}`;
    } catch (e) { posledni = `${server}: ${e.message}`; }
    console.error('Overpass neodpověděl, zkouším znovu –', posledni);
    await cekej(15000);
  }
  throw new Error('OpenStreetMap teď neodpovídá: ' + posledni);
}

async function zkusWeb(url) {
  try {
    const r = await fetch(url, {
      redirect: 'follow',
      headers: { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile Safari/604.1' },
      signal: AbortSignal.timeout(12000),
    });
    if (!r.ok) return { ok: false, docasne: r.status >= 500 || r.status === 403 || r.status === 429, chyba: 'stránka vrací chybu ' + r.status };
    const html = (await r.text()).slice(0, 400000);
    return { ok: true, url: r.url, html };
  } catch (e) {
    const kod = e.cause?.code || '';
    if (kod === 'ENOTFOUND') return { ok: false, chyba: 'adresa webu už neexistuje' };
    if (/CERT|TLS|SSL/.test(kod)) return { ok: false, chyba: 'web má neplatný bezpečnostní certifikát a prohlížeč před ním varuje' };
    return { ok: false, docasne: true, chyba: 'neodpovídá' };
  }
}

// Když nejde podstránka, zkusí úvodní stránku. Chvilkový výpadek není nález.
async function stahniWeb(url) {
  const uvod = new URL(url).origin + '/';
  let v = await zkusWeb(url);
  if (!v.ok && url !== uvod) v = await zkusWeb(uvod);
  if (!v.ok && v.docasne) { await cekej(3000); v = await zkusWeb(uvod); }
  return v;
}

const NABIDKA = {
  'bez-webu': 'Nový web na jednu stránku: co prodávají, otevírací doba, telefon na kliknutí a mapa.',
  'jen-socialni-sit': 'Vlastní web k Facebooku nebo Instagramu, ať je najde i ten, kdo sítě nemá.',
  'stary-web': 'Nový web, který se dobře čte na mobilu, s telefonem na kliknutí.',
  'slabsi-web': 'Modernizace webu a jeho správa.',
  'web-nejde': 'Zeptat se, jestli o nefunkčním webu ví, a nabídnout nový.',
};
const PRIORITA = { 'bez-webu': 'vysoka', 'jen-socialni-sit': 'vysoka', 'web-nejde': 'vysoka', 'stary-web': 'stredni', 'slabsi-web': 'nizka' };

const data = await nacti(SOUBOR, { verze: 1, aktualizovano: '', firmy: [] });
const vPoradku = new Set(await nacti(SOUBOR_OK, []));
const dnes = prazskeDatum();

// Zásoba podniků z mapy. Obnovuje se jednou za 14 dní nebo když dochází,
// takže denní běh většinou mapový server vůbec nepotřebuje.
let zasobaDat = await nacti(SOUBOR_ZASOBA, { stazeno: "", kandidati: [] });
const pouzite = new Set(data.firmy.map((f) => f.id));
const volnych = zasobaDat.kandidati.filter((f) => !pouzite.has(f.id) && !vPoradku.has(f.id)).length;
const stari = zasobaDat.stazeno ? (Date.now() - new Date(zasobaDat.stazeno)) / 864e5 : Infinity;
if (stari > 14 || volnych < POCET * 8) {
  const nalezene = new Map(zasobaDat.kandidati.map((f) => [f.id, f]));
  let povedlo = 0;
  for (const kraj of kraje) for (const skupina of SKUPINY) {
    try {
      const prvky = await overpass(dotaz(kraj, skupina));
      for (const p of prvky) { const f = firmaZPrvku(p, kraj); if (f) nalezene.set(f.id, f); }
      console.error(`${KRAJE[kraj] || kraj} ${skupina}: ${prvky.length} podniků s telefonem`);
      povedlo++;
      // Ukládat průběžně: i částečná zásoba je k užitku, když server spadne.
      await mkdir(dirname(SOUBOR_ZASOBA), { recursive: true });
      await writeFile(SOUBOR_ZASOBA, JSON.stringify({ stazeno: zasobaDat.stazeno, kandidati: [...nalezene.values()] }) + "\n");
    } catch (e) { console.error(`${KRAJE[kraj] || kraj} ${skupina}: přeskočeno – ${e.message}`); }
    await cekej(3000);
  }
  if (povedlo) {
    zasobaDat = { stazeno: povedlo === kraje.length * SKUPINY.length ? new Date().toISOString() : zasobaDat.stazeno, kandidati: [...nalezene.values()] };
    await mkdir(dirname(SOUBOR_ZASOBA), { recursive: true });
    await writeFile(SOUBOR_ZASOBA, JSON.stringify(zasobaDat) + "\n");
  } else if (!zasobaDat.kandidati.length) throw new Error("Mapa neodpovídá a zásoba firem je prázdná. Zkus to později.");
}

// Zamíchat podle data, ať se každý den bere z jiného konce seznamu, ale běh se dal zopakovat.
const semeno = [...dnes].reduce((a, z) => a + z.charCodeAt(0), 0);
const michani = (f) => (Number(f.id.replace(/\D/g, "")) % 100003) * semeno % 9973;
const kandidati = zasobaDat.kandidati.filter((f) => !vPoradku.has(f.id)).sort((a, b) => michani(a) - michani(b));

const nove = [];
const zasoba = vyberNove(kandidati, data.firmy, POCET * 8);
for (const f of zasoba) {
  if (nove.length >= POCET) break;
  let nalez, duvod;
  if (!f.web) {
    nalez = 'bez-webu';
    duvod = 'Na mapě u nich není uvedený žádný web. Před hovorem si firmu zkus vyhledat, web může existovat.';
  } else if (jenSocialniSit(f.web)) {
    nalez = 'jen-socialni-sit';
    duvod = 'Místo webu mají na mapě jen odkaz na sociální síť nebo katalog.';
  } else {
    const stazeno = await stahniWeb(f.web);
    if (!stazeno.ok && stazeno.docasne) continue; // možná jen chvilkový výpadek, zkusíme jindy
    const posudek = posudWeb(stazeno);
    if (!posudek) { vPoradku.add(f.id); continue; } // web je v pořádku, nevoláme
    ({ nalez, duvod } = posudek);
  }
  nove.push({ ...f, nalez, duvod, nabidka: NABIDKA[nalez], priorita: PRIORITA[nalez], pridano: dnes, overeno: dnes });
}

// Poctivé střídání oborů i po vyřazení dobrých webů.
data.firmy.push(...nove);
data.aktualizovano = new Date().toISOString();
await mkdir(dirname(SOUBOR), { recursive: true });
await writeFile(SOUBOR, JSON.stringify(data, null, 1) + '\n');
await writeFile(SOUBOR_OK, JSON.stringify([...vPoradku].sort()) + '\n');

const souhrn = {};
for (const f of nove) souhrn[f.obor] = (souhrn[f.obor] || 0) + 1;
console.log(JSON.stringify({ datum: dnes, pridano: nove.length, celkem: data.firmy.length, obory: souhrn, nazvyOboru: Object.fromEntries(OBORY.map((o) => [o.id, o.nazev])) }, null, 1));
if (!nove.length) console.error('Dnes se nenašla žádná nová firma (všechny už v CRM jsou, nebo mají web v pořádku).');
