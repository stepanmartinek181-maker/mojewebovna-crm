// Čisté funkce pro hledání firem. Bez sítě, dají se testovat.

export const OBORY = [
  { id: 'pekarna', nazev: 'Pekárna', vaha: 3, filtry: ['["shop"="bakery"]'] },
  { id: 'cukrarna', nazev: 'Cukrárna', vaha: 1, filtry: ['["shop"="pastry"]', '["shop"="confectionery"]'] },
  { id: 'kadernictvi', nazev: 'Kadeřnictví', vaha: 2, filtry: ['["shop"="hairdresser"]'] },
  { id: 'barber', nazev: 'Barber', vaha: 2, filtry: [] }, // vybírá se z kadeřnictví podle názvu a štítku
  { id: 'kosmetika', nazev: 'Kosmetika', vaha: 1, filtry: ['["shop"="beauty"]'] },
  { id: 'kvetinarstvi', nazev: 'Květinářství', vaha: 1, filtry: ['["shop"="florist"]'] },
  { id: 'reznictvi', nazev: 'Řeznictví', vaha: 1, filtry: ['["shop"="butcher"]'] },
  { id: 'kavarna', nazev: 'Kavárna', vaha: 1, filtry: ['["amenity"="cafe"]'] },
];

// Kraje podle ISO 3166-2. Výchozí: Praha a Středočeský kraj.
export const KRAJE = { 'CZ-10': 'Praha', 'CZ-20': 'Středočeský kraj' };

// Malé dotazy po skupinách oborů: veřejné servery bývají přetížené a velký dotaz neprojde.
export const SKUPINY = [
  '["shop"="bakery"]',
  '["shop"="hairdresser"]',
  '["shop"~"^(pastry|confectionery|beauty)$"]',
  '["shop"~"^(florist|butcher)$"]',
  '["amenity"="cafe"]',
];
export function dotaz(kraj, skupina) {
  const radky = ['phone', 'contact:phone', 'contact:mobile'].map((k) => `nwr${skupina}["${k}"](area.a);`);
  return `[out:json][timeout:60];area["ISO3166-2"="${kraj}"]->.a;(${radky.join('')});out center tags;`;
}

// Vrátí český telefon ve tvaru +420 123 456 789, nebo '' když číslo nedává smysl.
export function telefon(text) {
  if (!text) return '';
  for (const kus of String(text).split(/[;,/]| nebo /)) {
    let c = kus.replace(/[^\d+]/g, '');
    if (c.startsWith('00420')) c = c.slice(5);
    else if (c.startsWith('+420')) c = c.slice(4);
    else if (c.startsWith('+')) continue; // cizí předvolba
    else if (c.length === 12 && c.startsWith('420')) c = c.slice(3);
    if (/^[2-7]\d{8}$/.test(c)) return `+420 ${c.slice(0, 3)} ${c.slice(3, 6)} ${c.slice(6)}`;
  }
  return '';
}

export function obor(tags) {
  const nazev = (tags.name || '').toLowerCase();
  if (tags.shop === 'hairdresser') {
    if (/barber|holi[čc]/.test(nazev) || tags.hairdresser === 'barber' || tags.male === 'only') return 'barber';
    return 'kadernictvi';
  }
  if (tags.shop === 'bakery') return 'pekarna';
  if (tags.shop === 'pastry' || tags.shop === 'confectionery') return 'cukrarna';
  if (tags.shop === 'beauty') return 'kosmetika';
  if (tags.shop === 'florist') return 'kvetinarstvi';
  if (tags.shop === 'butcher') return 'reznictvi';
  if (tags.amenity === 'cafe') return 'kavarna';
  return '';
}

const SITE_BEZ_WEBU = /(facebook\.com|fb\.com|instagram\.com|firmy\.cz|zlatestranky\.cz|google\.[a-z.]+\/maps|goo\.gl|maps\.app)/i;

export function webAdresa(tags) {
  let w = tags.website || tags['contact:website'] || tags.url || '';
  w = String(w).split(/[;\s]/)[0].trim();
  if (!w) return '';
  if (!/^https?:\/\//i.test(w)) w = 'http://' + w;
  try { return new URL(w).href; } catch { return ''; }
}

export function jenSocialniSit(web) { return SITE_BEZ_WEBU.test(web); }

// Z prvku OpenStreetMap udělá firmu, nebo null, když se nehodí (řetězec, bez názvu, bez telefonu).
export function firmaZPrvku(prvek, kraj) {
  const t = prvek.tags || {};
  if (!t.name) return null;
  if (t.brand || t['brand:wikidata'] || t.operator && /a\.\s?s\.|s\.r\.o\./i.test(t.operator) && t.branch) return null;
  const tel = telefon(t.phone || t['contact:phone'] || t['contact:mobile']);
  if (!tel) return null;
  const o = obor(t);
  if (!o) return null;
  const mesto = (t['addr:city'] || t['addr:suburb'] || t['addr:place'] || (kraj === 'CZ-10' ? 'Praha' : '')).replace(/^Prague$/, 'Praha');
  const ulice = [t['addr:street'], t['addr:housenumber'] || t['addr:streetnumber']].filter(Boolean).join(' ');
  return {
    id: `osm-${prvek.type[0]}${prvek.id}`,
    nazev: t.name.trim(),
    obor: o,
    telefon: tel,
    email: (t.email || t['contact:email'] || '').split(';')[0].trim(),
    web: webAdresa(t),
    mesto,
    adresa: [ulice, mesto].filter(Boolean).join(', '),
    kraj: KRAJE[kraj] || kraj,
    oteviraciDoba: t.opening_hours || '',
    zdroj: `https://www.openstreetmap.org/${prvek.type}/${prvek.id}`,
  };
}

// Posoudí stažený web. Vrací { nalez, duvod } nebo null, když je web v pořádku (není proč volat).
export function posudWeb(vysledek) {
  if (!vysledek.ok) return { nalez: 'web-nejde', duvod: `Web uvedený na mapě nefunguje: ${vysledek.chyba}. Před hovorem ho zkus otevřít.` };
  const html = vysledek.html || '';
  const duvody = [];
  if (!/<meta[^>]+name=["']?viewport/i.test(html)) duvody.push('web není udělaný pro mobil (chybí nastavení pro malý displej)');
  if (vysledek.url && vysledek.url.startsWith('http://')) duvody.push('web nemá zabezpečení https (prohlížeč u něj píše „Nezabezpečeno“)');
  const rok = [...html.matchAll(/(?:©|&copy;|copyright)[^<]{0,40}?(20[0-2]\d)/gi)].map((m) => +m[1]).sort().pop();
  if (rok && rok <= 2019) duvody.push(`v patičce je rok ${rok}`);
  if (/<(frameset|marquee)|<font\s/i.test(html)) duvody.push('web je postavený starým způsobem');
  if (!duvody.length) return null;
  const hlavni = duvody.some((d) => d.includes('mobil')) ? 'stary-web' : 'slabsi-web';
  return { nalez: hlavni, duvod: 'Automat zjistil: ' + duvody.join('; ') + '.' };
}

const klic = (f) => f.telefon.replace(/\D/g, '');
const klicNazvu = (f) => (f.nazev + '|' + f.mesto).toLowerCase().replace(/\s+/g, ' ');

// Vybere až `pocet` nových firem. Střídá obory podle váhy, nikdy nevrátí firmu, která už v CRM je.
export function vyberNove(kandidati, existujici, pocet) {
  const telefony = new Set(existujici.map(klic));
  const nazvy = new Set(existujici.map(klicNazvu));
  const idcka = new Set(existujici.map((f) => f.id));
  const podleOboru = new Map();
  for (const k of kandidati) {
    if (idcka.has(k.id) || telefony.has(klic(k)) || nazvy.has(klicNazvu(k))) continue;
    telefony.add(klic(k)); nazvy.add(klicNazvu(k)); idcka.add(k.id);
    if (!podleOboru.has(k.obor)) podleOboru.set(k.obor, []);
    podleOboru.get(k.obor).push(k);
  }
  const poradi = [];
  for (const o of OBORY) for (let i = 0; i < o.vaha; i++) poradi.push(o.id);
  const vybrane = [];
  let prazdnychKol = 0;
  for (let i = 0; vybrane.length < pocet && prazdnychKol < poradi.length; i++) {
    const fronta = podleOboru.get(poradi[i % poradi.length]);
    if (fronta && fronta.length) { vybrane.push(fronta.shift()); prazdnychKol = 0; } else prazdnychKol++;
  }
  return vybrane;
}

export function prazskeDatum(okamzik = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague' }).format(okamzik);
}
