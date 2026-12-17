import { uloziste, CLOUD, AI, zeptejSeAI } from './store.js';
import { VYCHOZI_NAVOD } from './navod.js';
import { ODPOVEDI, najdiOdpovedi, coRict } from './pomocnik.js';

// ---------- číselníky ----------
const OBORY = { pekarna: 'Pekárna', cukrarna: 'Cukrárna', kadernictvi: 'Kadeřnictví', barber: 'Barber', kosmetika: 'Kosmetika', kvetinarstvi: 'Květinářství', reznictvi: 'Řeznictví', kavarna: 'Kavárna', jine: 'Jiné' };
const STAVY = { nevolano: 'Nevoláno', nedovolal: 'Nedovolal se', pozdeji: 'Zavolat později', zajem: 'Má zájem', nabidka: 'Nabídka odeslána', spoluprace: 'Domluvená spolupráce', nezajem: 'Nemá zájem', nekontaktovat: 'Nekontaktovat' };
const VYSLEDKY = ['nedovolal', 'zajem', 'pozdeji', 'nezajem', 'nekontaktovat'];
const NALEZY = { 'bez-webu': 'Web nenalezen', 'jen-socialni-sit': 'Jen sociální síť', 'stary-web': 'Web není pro mobil', 'slabsi-web': 'Starší web', 'web-nejde': 'Web nefunguje', rucne: 'Přidáno ručně' };
const PRIORITY = { vysoka: 0, stredni: 1, nizka: 2 };

// ---------- stav aplikace ----------
const S = { firmy: [], zaznamy: new Map(), navod: VYCHOZI_NAVOD, poznamky: [], pohled: 'volat', filtr: { text: '', obor: '', stav: '', dnes: false }, oborVolani: '', preskocene: new Set(), jmeno: localStorage.getItem('mw-crm-jmeno') || '' };
const $ = (s) => document.querySelector(s);
const obsah = $('#obsah');

// ---------- pomůcky ----------
function h(tag, attrs = {}, ...deti) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const d of deti.flat()) if (d != null && d !== false) e.append(d.nodeType ? d : document.createTextNode(d));
  return e;
}
const dnes = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague' }).format(new Date());
const denZ = (iso) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague' }).format(new Date(iso));
const cas = (iso) => new Intl.DateTimeFormat('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Prague' }).format(new Date(iso));
const datum = (d) => new Intl.DateTimeFormat('cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric' }).format(new Date(d + 'T12:00:00'));
const bezpecnyOdkaz = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch { return ''; } };
const telOdkaz = (t) => 'tel:' + t.replace(/[^\d+]/g, '');
function hlaska(text, chyba = false) {
  const el = $('#hlaska');
  el.textContent = text; el.className = 'hlaska ukaz' + (chyba ? ' chyba' : '');
  clearTimeout(hlaska.t); hlaska.t = setTimeout(() => { el.className = 'hlaska'; }, chyba ? 6000 : 2600);
}

// ---------- data ----------
const prazdny = () => ({ stav: 'nevolano', hovory: [], poznamka: '', pokyn: '', kontakt: '', email: '', dalsi: '' });
const zaznam = (id) => ({ ...prazdny(), ...(S.zaznamy.get(id) || {}) });
const vsechnyFirmy = () => S.firmy.map((f) => ({ ...f, z: zaznam(f.id) }));

function prijmi(radky) {
  const vlastni = [];
  for (const r of radky) {
    if (r.id.startsWith('vlastni:')) vlastni.push(r.data);
    else if (r.id === 'nastaveni:navod') S.navod = r.data?.text || VYCHOZI_NAVOD;
    else if (r.id === 'nastaveni:poznamky') S.poznamky = r.data?.seznam || [];
    else S.zaznamy.set(r.id, r.data);
  }
  const zakladni = S.firmy.filter((f) => !f.vlastni);
  const idcka = new Set(zakladni.map((f) => f.id));
  S.firmy = [...zakladni, ...vlastni.filter((f) => !idcka.has(f.id))];
}

async function nacti() {
  const [r, radky] = await Promise.all([
    fetch('data/firmy.json', { cache: 'no-store' }).then((x) => (x.ok ? x.json() : { firmy: [] })).catch(() => ({ firmy: [] })),
    uloziste.nactiVse(),
  ]);
  S.firmy = r.firmy || [];
  prijmi(radky);
}

// Uloží změnu jedné firmy. Hovory slučuje s tím, co mezitím zapsal někdo jiný.
async function ulozFirmu(id, zmena, novyHovor) {
  const vzdaleny = (await uloziste.nacti(id))?.data || {};
  const zaklad = { ...prazdny(), ...vzdaleny };
  const hovory = [...(zaklad.hovory || [])];
  if (novyHovor && !hovory.some((x) => x.id === novyHovor.id)) hovory.push(novyHovor);
  const data = { ...zaklad, ...zmena, hovory };
  await uloziste.uloz(id, data);
  S.zaznamy.set(id, data);
}

// ---------- fronta k volání ----------
function fronta() {
  const ted = new Date().toISOString();
  const d = dnes();
  const volanoDnes = (z) => z.hovory.some((x) => denZ(x.kdy) === d);
  return vsechnyFirmy()
    .filter((f) => !S.preskocene.has(f.id) && (!S.oborVolani || f.obor === S.oborVolani))
    .map((f) => {
      const z = f.z;
      let poradi = -1;
      if (z.stav === 'pozdeji' && z.dalsi && z.dalsi <= ted) poradi = 0;
      else if (z.stav === 'nevolano') poradi = 1;
      else if (z.stav === 'nedovolal' && !volanoDnes(z) && z.hovory.length < 3) poradi = 2;
      return { f, poradi };
    })
    .filter((x) => x.poradi >= 0)
    .sort((a, b) => a.poradi - b.poradi
      || (PRIORITY[a.f.priorita] ?? 1) - (PRIORITY[b.f.priorita] ?? 1)
      || (b.f.pridano || '').localeCompare(a.f.pridano || ''))
    .map((x) => x.f);
}

// ---------- společné kousky ----------
const stitek = (text, druh = '') => h('span', { class: 'stitek ' + druh }, text);
const stavStitek = (stav) => stitek(STAVY[stav] || stav, 'stav-' + stav);

const HODNOCENI = { "bez-webu": "Žádný web jsme nenašli", "jen-socialni-sit": "Vlastní web nemají, jen profil na síti", "web-nejde": "Web mají, ale nefunguje", "stary-web": "Web mají, ale na mobilu se špatně čte", "slabsi-web": "Web mají, ale je zastaralý", rucne: "Web" };
function blokWeb(f) {
  const web = bezpecnyOdkaz(f.web);
  const hledat = "https://www.google.com/search?q=" + encodeURIComponent([f.nazev, f.mesto].filter(Boolean).join(" "));
  return h("div", { class: "web-blok" + (web ? "" : " zadny") },
    h("h3", {}, "Jejich web"),
    h("p", { class: "web-verdikt" }, f.nalez === "rucne" ? (web ? "Web mají" : "Web nemají") : HODNOCENI[f.nalez] || "Web"),
    web ? h("p", { class: "web-adresa" }, new URL(web).hostname.replace(/^www\./, "")) : null,
    h("div", { class: "web-tlacitka" },
      web ? h("a", { class: "tl", href: web, target: "_blank", rel: "noopener noreferrer" }, "Otevřít jejich web") : null,
      h("a", { class: "tl" + (web ? " text" : ""), href: hledat, target: "_blank", rel: "noopener noreferrer" }, "Vyhledat firmu na Googlu")));
}

function udajeFirmy(f) {
  const zdroj = bezpecnyOdkaz(f.zdroj);
  return h('dl', { class: 'udaje' },
    f.adresa || f.mesto ? [h('dt', {}, 'Kde'), h('dd', {}, f.adresa || f.mesto)] : null,
    f.oteviraciDoba ? [h('dt', {}, 'Otevřeno'), h('dd', {}, f.oteviraciDoba)] : null,
    f.z.email || f.email ? [h('dt', {}, 'E-mail'), h('dd', {}, f.z.email || f.email)] : null,
    f.z.kontakt ? [h('dt', {}, 'Kontakt'), h('dd', {}, f.z.kontakt)] : null,
    zdroj ? [h('dt', {}, 'Zdroj'), h('dd', {}, h('a', { href: zdroj, target: '_blank', rel: 'noopener noreferrer' }, 'záznam na mapě'), f.overeno ? `, ověřeno ${datum(f.overeno)}` : '')] : null,
  );
}

function historie(z) {
  if (!z.hovory.length) return h('p', { class: 'tlumene' }, 'Zatím žádný hovor.');
  return h('ol', { class: 'historie' }, [...z.hovory].reverse().map((x) => h('li', {},
    h('div', { class: 'historie-hlava' }, stavStitek(x.vysledek), h('span', {}, cas(x.kdy)), x.kdo ? h('span', {}, x.kdo) : null),
    x.poznamka ? h('p', {}, x.poznamka) : null)));
}

// Formulář po hovoru. Vybraný výsledek ukáže jen pole, která dávají smysl.
function formularHovoru(f, poUlozeni) {
  let vysledek = '';
  const pole = h('div', { class: 'hovor-pole', hidden: true });
  const tlacitka = h('div', { class: 'vysledky', role: 'group', 'aria-label': 'Jak hovor dopadl' },
    VYSLEDKY.map((v) => h('button', { type: 'button', class: 'vysledek v-' + v, 'aria-pressed': 'false', onclick: (e) => vyber(v, e.currentTarget) }, STAVY[v])));

  function vyber(v, tl) {
    vysledek = v;
    tlacitka.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b === tl ? 'true' : 'false'));
    const zitra = new Date(Date.now() + 24 * 3600e3);
    const vychoziCas = `${new Intl.DateTimeFormat('sv-SE').format(zitra)}T10:00`;
    pole.replaceChildren(...[
      v === 'zajem' ? h('div', { class: 'dvojice' },
        h('label', {}, 'S kým jsi mluvil', h('input', { name: 'kontakt', value: f.z.kontakt, autocomplete: 'off' })),
        h('label', {}, 'E-mail, kam poslat nabídku', h('input', { name: 'email', type: 'email', value: f.z.email || f.email || '', autocomplete: 'off', inputmode: 'email' }))) : null,
      v === 'pozdeji' ? h('label', {}, 'Kdy zavolat znovu', h('input', { name: 'dalsi', type: 'datetime-local', value: vychoziCas, required: true })) : null,
      h('label', {}, v === 'zajem' ? 'Co přesně chtějí' : 'Poznámka k hovoru', h('textarea', { name: 'poznamka', rows: 3, placeholder: v === 'nedovolal' ? 'Třeba: obsazeno, schránka…' : 'Co zaznělo, na čem jste se domluvili…' })),
      v === 'nekontaktovat' ? h('p', { class: 'pozor' }, 'Firma zmizí z volání a nikdo už ji nezavolá.') : null,
      h('button', { type: 'submit', class: 'tl hlavni' }, 'Uložit hovor'),
    ].filter(Boolean));
    pole.hidden = false;
    pole.querySelector(v === 'pozdeji' ? 'textarea' : 'input, textarea')?.focus();
  }

  const form = h('form', { class: 'hovor', onsubmit: async (e) => {
    e.preventDefault();
    if (!vysledek) return;
    const d = new FormData(form);
    const tl = form.querySelector('[type=submit]');
    tl.disabled = true; tl.textContent = 'Ukládám…';
    const hovor = { id: crypto.randomUUID(), kdy: new Date().toISOString(), kdo: S.jmeno, vysledek, poznamka: (d.get('poznamka') || '').trim() };
    const zmena = { stav: vysledek, dalsi: vysledek === 'pozdeji' ? new Date(d.get('dalsi')).toISOString() : '' };
    if (vysledek === 'zajem') { zmena.kontakt = (d.get('kontakt') || '').trim(); zmena.email = (d.get('email') || '').trim(); }
    try {
      await ulozFirmu(f.id, zmena, hovor);
      hlaska(`Uloženo: ${f.nazev} – ${STAVY[vysledek]}`);
      poUlozeni();
    } catch (err) { chybaUlozeni(err); tl.disabled = false; tl.textContent = 'Uložit hovor'; }
  } }, h('p', { class: 'hovor-otazka' }, 'Jak hovor dopadl?'), tlacitka, pole);
  return form;
}

function chybaUlozeni(err) {
  if (err.message === 'NEPRIHLASEN') return ukazPrihlaseni();
  hlaska(err.message || 'Uložení se nepovedlo.', true);
}

// ---------- pohled: Volat ----------
function pohledVolat() {
  const f = fronta()[0];
  const zbyva = fronta().length;
  const oboryVeFronte = [...new Set(S.firmy.map((x) => x.obor))].filter((o) => OBORY[o]);
  const vyber = h('div', { class: 'cipy', role: 'group', 'aria-label': 'Obor' },
    h('button', { type: 'button', class: 'cip', 'aria-pressed': String(!S.oborVolani), onclick: () => { S.oborVolani = ''; kresli(); } }, 'Všechny obory'),
    oboryVeFronte.map((o) => h('button', { type: 'button', class: 'cip', 'aria-pressed': String(S.oborVolani === o), onclick: () => { S.oborVolani = o; kresli(); } }, OBORY[o])));

  if (!f) {
    return h('section', { class: 'volat' }, h('h1', {}, 'Volat'), vyber,
      h('div', { class: 'prazdno' },
        h('h2', {}, S.firmy.length ? 'Pro teď je hotovo' : 'Zatím tu nejsou žádné firmy'),
        h('p', {}, S.firmy.length ? 'Všechny firmy v tomhle výběru jsou obvolané. Nové přibudou zítra ráno. Zkus jiný obor, nebo se podívej do seznamu firem.' : 'První firmy se objeví po ranním hledání. Firmu můžeš přidat i ručně v seznamu firem.'),
        h('button', { type: 'button', class: 'tl', onclick: () => jdi('firmy') }, 'Otevřít seznam firem')));
  }

  const z = f.z;
  return h('section', { class: 'volat' },
    h('div', { class: 'volat-hlava' }, h('h1', {}, 'Volat'), h('p', { class: 'tlumene' }, `Ve frontě ${zbyva} ${zbyva === 1 ? 'firma' : zbyva < 5 ? 'firmy' : 'firem'}`)),
    vyber,
    h('article', { class: 'karta' },
      h('div', { class: 'karta-stitky' }, stitek(OBORY[f.obor] || f.obor, 'obor'), stitek(NALEZY[f.nalez] || 'Tip', 'nalez'), z.stav !== 'nevolano' ? stavStitek(z.stav) : null, f.pridano === dnes() ? stitek('Dnes nová', 'nova') : null),
      h('h2', { class: 'karta-nazev' }, f.nazev),
      h('p', { class: 'karta-misto' }, f.adresa || f.mesto || f.kraj || ''),
      h('a', { class: 'telefon', href: telOdkaz(f.telefon) }, h('span', { class: 'telefon-popis' }, 'Zavolat'), h('span', { class: 'telefon-cislo' }, f.telefon)),
      z.pokyn ? h('div', { class: 'pokyn' }, h('h3', {}, 'Pokyn od šéfa'), h('p', {}, z.pokyn)) : null,
      z.poznamka ? h('div', { class: 'pokyn seda' }, h('h3', {}, 'Poznámky k firmě'), h('p', {}, z.poznamka)) : null,
      blokWeb(f),
      h('div', { class: 'duvod' }, h('h3', {}, 'Proč voláme'), h('p', {}, f.duvod || 'Bez popisu.'), f.nabidka ? [h('h3', {}, 'Co nabídnout'), h('p', {}, f.nabidka)] : null),
      h('details', { class: 'corict', open: !z.hovory.length },
        h('summary', {}, 'Co říct téhle firmě'),
        h('ol', {}, coRict(f, S.jmeno).map((k) => h('li', {}, k))),
        h('button', { type: 'button', class: 'tl', onclick: () => pomocnik(f, z) }, 'Nevím, co odpovědět')),
      z.stav === 'pozdeji' && z.dalsi ? h('p', { class: 'pripominka' }, `Domluvený hovor: ${cas(z.dalsi)}`) : null,
      udajeFirmy(f),
      z.hovory.length ? h('details', { class: 'predchozi' }, h('summary', {}, `Předchozí hovory (${z.hovory.length})`), historie(z)) : null,
      formularHovoru(f, kresli),
      h('div', { class: 'karta-spodek' },
        h('button', { type: 'button', class: 'tl text', onclick: () => { S.preskocene.add(f.id); kresli(); } }, 'Přeskočit na další'),
        h('button', { type: 'button', class: 'tl text', onclick: () => detail(f.id) }, 'Poznámky a údaje'),
        h('button', { type: 'button', class: 'tl text', onclick: () => pomocnik() }, 'Pomocník'),
        h('button', { type: 'button', class: 'tl text', onclick: () => jdi('navod') }, 'Jak volat')),
    ));
}

// ---------- pohled: Firmy ----------
function pohledFirmy() {
  const F = S.filtr;
  const hledat = F.text.trim().toLowerCase();
  const d = dnes();
  const vse = vsechnyFirmy();
  const seznam = vse.filter((f) =>
    (!F.obor || f.obor === F.obor) && (!F.stav || f.z.stav === F.stav) && (!F.dnes || f.pridano === d)
    && (!hledat || [f.nazev, f.mesto, f.adresa, f.telefon, f.z.kontakt, f.z.poznamka].join(' ').toLowerCase().includes(hledat)))
    .sort((a, b) => (b.pridano || '').localeCompare(a.pridano || '') || a.nazev.localeCompare(b.nazev, 'cs'));

  const telo = h('div', { class: 'seznam', id: 'seznam' });
  const vykresliSeznam = () => telo.replaceChildren(...(seznam.length ? seznam.map(radek) : [h('div', { class: 'prazdno' }, h('h2', {}, 'Nic tu není'), h('p', {}, vse.length ? 'Žádná firma neodpovídá výběru. Zkus zrušit filtry.' : 'Zatím tu nejsou žádné firmy.'))]));
  vykresliSeznam();

  const vyber = (klic, moznosti, popis) => h('label', { class: 'filtr' }, h('span', { class: 'skryte' }, popis),
    h('select', { onchange: (e) => { F[klic] = e.target.value; kresli(); } },
      h('option', { value: '' }, popis), Object.entries(moznosti).map(([k, v]) => h('option', { value: k, selected: F[klic] === k }, v))));

  return h('section', {},
    h('div', { class: 'radek-nadpis' }, h('h1', {}, 'Firmy'), h('button', { type: 'button', class: 'tl hlavni', onclick: pridatFirmu }, 'Přidat firmu')),
    h('div', { class: 'filtry' },
      h('label', { class: 'filtr hledani' }, h('span', { class: 'skryte' }, 'Hledat'), h('input', { type: 'search', placeholder: 'Hledat název, město, telefon…', value: F.text, oninput: (e) => { F.text = e.target.value; clearTimeout(pohledFirmy.t); pohledFirmy.t = setTimeout(() => { const p = e.target.selectionStart; kresli(); const n = document.querySelector('.hledani input'); n.focus(); n.setSelectionRange(p, p); }, 250); } })),
      vyber('obor', OBORY, 'Všechny obory'), vyber('stav', STAVY, 'Všechny stavy'),
      h('label', { class: 'zatrzitko' }, h('input', { type: 'checkbox', checked: F.dnes, onchange: (e) => { F.dnes = e.target.checked; kresli(); } }), 'Jen dnešní nové')),
    h('p', { class: 'tlumene pocet' }, `${seznam.length} z ${vse.length} firem`),
    telo);
}

function radek(f) {
  const z = f.z;
  const volano = z.hovory.length > 0;
  return h('article', { class: 'radek' + (z.stav === 'nekontaktovat' ? ' zakaz' : '') },
    h('span', { class: 'volano' + (volano ? ' ano' : ''), title: volano ? `Voláno ${z.hovory.length}×` : 'Ještě nevoláno', 'aria-label': volano ? `Voláno ${z.hovory.length}×` : 'Ještě nevoláno' }, volano ? '✓' : ''),
    h('button', { type: 'button', class: 'radek-hlavni', onclick: () => detail(f.id) },
      h('span', { class: 'radek-nazev' }, f.nazev, f.pridano === dnes() ? stitek('Nová', 'nova') : null),
      h('span', { class: 'radek-pod' }, [OBORY[f.obor] || f.obor, f.mesto || f.kraj, NALEZY[f.nalez]].filter(Boolean).join(' · '))),
    h('div', { class: 'radek-stav' }, stavStitek(z.stav), z.stav === 'pozdeji' && z.dalsi ? h('span', { class: 'tlumene' }, cas(z.dalsi)) : null),
    z.stav === 'nekontaktovat' ? h('span', { class: 'radek-tel tlumene' }, 'nevolat') : h('a', { class: 'radek-tel', href: telOdkaz(f.telefon) }, f.telefon));
}

// ---------- detail firmy ----------
function otevri(...deti) {
  const o = $('#okno');
  o.replaceChildren(...deti.flat(Infinity).filter(Boolean));
  if (!o.open) o.showModal();
  o.scrollTop = 0;
}
const zavri = () => $('#okno').close();

function detail(id) {
  const f = vsechnyFirmy().find((x) => x.id === id);
  if (!f) return;
  const z = f.z;
  const form = h('form', { class: 'detail-form', onsubmit: async (e) => {
    e.preventDefault();
    const d = new FormData(form);
    const zmena = { kontakt: d.get('kontakt').trim(), email: d.get('email').trim(), pokyn: d.get('pokyn').trim(), poznamka: d.get('poznamka').trim(), stav: d.get('stav') };
    if (zmena.stav !== 'pozdeji') zmena.dalsi = '';
    try { await ulozFirmu(f.id, zmena); hlaska('Uloženo'); zavri(); kresli(); } catch (err) { chybaUlozeni(err); }
  } },
    h('div', { class: 'dvojice' },
      h('label', {}, 'Kontaktní osoba', h('input', { name: 'kontakt', value: z.kontakt, autocomplete: 'off' })),
      h('label', {}, 'E-mail', h('input', { name: 'email', type: 'email', value: z.email || f.email || '', autocomplete: 'off' }))),
    h('label', {}, 'Stav', h('select', { name: 'stav' }, Object.entries(STAVY).map(([k, v]) => h('option', { value: k, selected: z.stav === k }, v)))),
    h('label', {}, 'Pokyn pro volajícího', h('span', { class: 'napoveda' }, 'Uvidí ho na kartě před hovorem. Třeba: chtít majitele, zmínit konkrétní věc.'), h('textarea', { name: 'pokyn', rows: 2 }, z.pokyn)),
    h('label', {}, 'Poznámky k firmě', h('textarea', { name: 'poznamka', rows: 3 }, z.poznamka)),
    h('div', { class: 'okno-tlacitka' }, h('button', { type: 'submit', class: 'tl hlavni' }, 'Uložit změny'), h('button', { type: 'button', class: 'tl', onclick: zavri }, 'Zavřít')));

  otevri(
    h('div', { class: 'okno-hlava' },
      h('div', {}, h('div', { class: 'karta-stitky' }, stitek(OBORY[f.obor] || f.obor, 'obor'), stitek(NALEZY[f.nalez] || 'Tip', 'nalez'), stavStitek(z.stav)), h('h2', { id: 'okno-nadpis' }, f.nazev)),
      h('button', { type: 'button', class: 'krizek', 'aria-label': 'Zavřít', onclick: zavri }, '×')),
    z.stav === 'nekontaktovat' ? h('p', { class: 'pozor' }, 'Tahle firma si nepřeje další hovory.') : h('a', { class: 'telefon maly', href: telOdkaz(f.telefon) }, h('span', { class: 'telefon-popis' }, 'Zavolat'), h('span', { class: 'telefon-cislo' }, f.telefon)),
    blokWeb(f),
    h('div', { class: 'duvod' }, h('h3', {}, 'Proč voláme'), h('p', {}, f.duvod || 'Bez popisu.'), f.nabidka ? [h('h3', {}, 'Co nabídnout'), h('p', {}, f.nabidka)] : null),
    udajeFirmy(f),
    h('h3', { class: 'oddil' }, 'Doplnit a upravit'), form,
    z.stav !== 'nekontaktovat' ? [h('h3', { class: 'oddil' }, 'Zapsat hovor'), formularHovoru(f, () => { kresli(); detail(id); })] : null,
    h('h3', { class: 'oddil' }, 'Historie hovorů'), historie(z));
}

function pridatFirmu() {
  const form = h('form', { class: 'detail-form', onsubmit: async (e) => {
    e.preventDefault();
    const d = new FormData(form);
    const cislo = String(d.get('telefon')).replace(/[^\d+]/g, '');
    if (cislo.replace(/\D/g, '').length < 9) return hlaska('Telefon musí mít aspoň 9 číslic.', true);
    if (S.firmy.some((x) => x.telefon.replace(/\D/g, '').endsWith(cislo.replace(/\D/g, '').slice(-9)))) return hlaska('Firma s tímhle telefonem už v seznamu je.', true);
    const web = String(d.get('web')).trim();
    const firma = { id: 'r-' + crypto.randomUUID().slice(0, 8), vlastni: true, nazev: d.get('nazev').trim(), obor: d.get('obor'), telefon: d.get('telefon').trim(), email: d.get('email').trim(), web: web && !/^https?:\/\//i.test(web) ? 'https://' + web : web, mesto: d.get('mesto').trim(), adresa: d.get('mesto').trim(), nalez: 'rucne', duvod: d.get('duvod').trim(), nabidka: '', priorita: 'vysoka', pridano: dnes(), zdroj: '' };
    try {
      await uloziste.uloz('vlastni:' + firma.id, firma);
      S.firmy.push(firma);
      hlaska('Firma přidána'); zavri(); kresli();
    } catch (err) { chybaUlozeni(err); }
  } },
    h('label', {}, 'Název firmy', h('input', { name: 'nazev', required: true, autocomplete: 'off' })),
    h('div', { class: 'dvojice' },
      h('label', {}, 'Telefon', h('input', { name: 'telefon', type: 'tel', required: true, autocomplete: 'off', inputmode: 'tel' })),
      h('label', {}, 'Obor', h('select', { name: 'obor' }, Object.entries(OBORY).map(([k, v]) => h('option', { value: k }, v))))),
    h('div', { class: 'dvojice' },
      h('label', {}, 'Město', h('input', { name: 'mesto', autocomplete: 'off' })),
      h('label', {}, 'E-mail', h('input', { name: 'email', type: 'email', autocomplete: 'off' }))),
    h('label', {}, 'Web', h('span', { class: 'napoveda' }, 'Nech prázdné, když žádný nemají.'), h('input', { name: 'web', autocomplete: 'off', inputmode: 'url' })),
    h('label', {}, 'Proč jim volat', h('textarea', { name: 'duvod', rows: 3, required: true, placeholder: 'Třeba: web nemají, jen Facebook.' })),
    h('div', { class: 'okno-tlacitka' }, h('button', { type: 'submit', class: 'tl hlavni' }, 'Přidat firmu'), h('button', { type: 'button', class: 'tl', onclick: zavri }, 'Zrušit')));
  otevri(h('div', { class: 'okno-hlava' }, h('h2', { id: 'okno-nadpis' }, 'Přidat firmu'), h('button', { type: 'button', class: 'krizek', 'aria-label': 'Zavřít', onclick: zavri }, '×')), form);
}

// ---------- pohled: Jak volat ----------
function vykresliNavod(text) {
  const kontejner = h('div', { class: 'navod-text' });
  let seznam = null;
  const tucne = (radek) => radek.split(/(\*\*[^*]+\*\*)/).map((k) => (k.startsWith('**') && k.endsWith('**') ? h('strong', {}, k.slice(2, -2)) : k));
  for (const r of text.split('\n')) {
    const radek = r.trim();
    if (!radek) { seznam = null; continue; }
    if (radek.startsWith('## ')) { seznam = null; kontejner.append(h('h2', {}, radek.slice(3))); }
    else if (radek.startsWith('- ')) { if (!seznam) { seznam = h('ul', {}); kontejner.append(seznam); } seznam.append(h('li', {}, tucne(radek.slice(2)))); }
    else { seznam = null; kontejner.append(h('p', {}, tucne(radek))); }
  }
  return kontejner;
}

function pohledNavod(uprava = false) {
  if (uprava) {
    const pole = h('textarea', { class: 'navod-pole', rows: 24, 'aria-label': 'Text návodu' }, S.navod);
    return h('section', { class: 'navod' },
      h('div', { class: 'radek-nadpis' }, h('h1', {}, 'Upravit návod')),
      h('p', { class: 'tlumene' }, 'Řádek začínající „## “ je nadpis, řádek začínající „- “ je odrážka, **tučné** je mezi dvěma hvězdičkami.'),
      pole,
      h('div', { class: 'okno-tlacitka' },
        h('button', { type: 'button', class: 'tl hlavni', onclick: async () => { try { await uloziste.uloz('nastaveni:navod', { text: pole.value }); S.navod = pole.value; hlaska('Návod uložen'); kresli(); } catch (err) { chybaUlozeni(err); } } }, 'Uložit návod'),
        h('button', { type: 'button', class: 'tl', onclick: () => kresli() }, 'Zrušit'),
        h('button', { type: 'button', class: 'tl text', onclick: () => { if (confirm('Vrátit do pole původní text návodu? Uloží se až po kliknutí na Uložit návod.')) pole.value = VYCHOZI_NAVOD; } }, 'Vrátit původní text')));
  }
  return h('section', { class: 'navod' },
    h('div', { class: 'radek-nadpis' }, h('h1', {}, 'Jak volat'), h('button', { type: 'button', class: 'tl', onclick: () => obsah.replaceChildren(pohledNavod(true)) }, 'Upravit návod')),
    vykresliNavod(S.navod));
}

// ---------- pomocník ----------
function pomocnik(f, z) {
  const vysledky = h("div", { class: "pomocnik-vysledky", "aria-live": "polite" });
  const karta = (o) => h("article", { class: "odpoved" }, h("h3", {}, o.nazev), h("p", { class: "odpoved-rekni" }, o.rekni), h("p", { class: "tlumene" }, o.pak));
  const ukaz = (seznam, dotaz) => vysledky.replaceChildren(...(seznam.length ? seznam.map(karta)
    : [h("p", { class: "tlumene" }, dotaz ? "Na tohle hotovou odpověď nemám. Řekni: „To vám přesně řekne Štěpán, zapíšu mu to,“ a napiš to do poznámky k hovoru." : "Napiš, co ti řekli, nebo vyber z tlačítek.")]));
  const pole = h("input", { type: "search", placeholder: "Třeba: je to drahé, nemám čas, máme Facebook…", "aria-label": "Co ti řekli", autocomplete: "off", oninput: (e) => { const d = e.target.value; ukaz(d.trim().length < 2 ? [] : najdiOdpovedi(d), d.trim().length >= 2); } });
  // Opravdová AI: jen když je zapnutá v config.js. Hotové odpovědi zůstávají jako záloha.
  const aiVystup = h("div", { class: "pomocnik-vysledky", "aria-live": "polite" });
  const aiTl = AI ? h("button", { type: "submit", class: "tl hlavni" }, "Zeptat se AI") : null;
  const zeptej = async (e) => {
    e.preventDefault();
    const otazka = pole.value.trim();
    if (!AI || otazka.length < 2) return;
    aiTl.disabled = true;
    aiVystup.replaceChildren(h("p", { class: "tlumene" }, "AI přemýšlí…"));
    try {
      const odpoved = await zeptejSeAI({ otazka, navod: S.navod, firma: f ? { nazev: f.nazev, obor: f.obor, mesto: f.mesto, nalez: f.nalez, duvod: f.duvod, web: f.web, poznamka: z?.poznamka } : null });
      aiVystup.replaceChildren(h("article", { class: "odpoved ai" }, h("h3", {}, "Radí AI"), h("p", { class: "odpoved-rekni" }, odpoved), h("p", { class: "tlumene" }, "AI se může splést. Ceny a sliby ber jen z návodu.")));
    } catch (err) {
      aiVystup.replaceChildren(h("p", { class: "chyba", role: "alert" }, err.message === "NEPRIHLASEN" ? "Odkaz už neplatí. Řekni si Štěpánovi o nový." : err.message));
    }
    aiTl.disabled = false;
  };
  ukaz([], false);
  otevri(
    h("div", { class: "okno-hlava" }, h("div", {}, h("h2", { id: "okno-nadpis" }, "Pomocník"), h("p", { class: "tlumene" }, AI ? "Napiš, co ti řekli. Poradí AI, hotové odpovědi jsou hned pod ní." : "Hotové odpovědi na to, co lidi v telefonu nejčastěji říkají. Není to umělá inteligence.")), h("button", { type: "button", class: "krizek", "aria-label": "Zavřít", onclick: zavri }, "×")),
    h("form", { class: "pomocnik-form", onsubmit: zeptej }, h("label", {}, "Co ti řekli?", pole), aiTl),
    aiVystup,
    vysledky,
    h("div", { class: "cipy zalomit", role: "group", "aria-label": "Časté situace" }, ODPOVEDI.map((o) => h("button", { type: "button", class: "cip", onclick: () => { pole.value = ""; ukaz([o], true); vysledky.scrollIntoView({ block: "nearest", behavior: "smooth" }); } }, o.nazev))));
  pole.focus();
}

// ---------- pohled: Poznámky ----------
// Společná nástěnka týmu: vzkazy mezi šéfem a volajícím, co se nehodí k jedné firmě.
async function zmenPoznamky(fn) {
  const vzdalene = (await uloziste.nacti("nastaveni:poznamky"))?.data?.seznam || [];
  const seznam = fn(vzdalene);
  await uloziste.uloz("nastaveni:poznamky", { seznam });
  S.poznamky = seznam;
}

function pohledPoznamky() {
  const form = h("form", { class: "detail-form nova-poznamka", onsubmit: async (e) => {
    e.preventDefault();
    const text = new FormData(form).get("text").trim();
    if (!text) return;
    const nova = { id: crypto.randomUUID(), text, kdo: S.jmeno, kdy: new Date().toISOString(), hotovo: false };
    try { await zmenPoznamky((s) => [...s, nova]); hlaska("Poznámka přidána"); kresli(); } catch (err) { chybaUlozeni(err); }
  } },
    h("label", {}, "Nová poznámka", h("span", { class: "napoveda" }, "Vidí ji všichni, kdo CRM používají. Třeba: komu dnes nevolat, na co se lidi ptají, co se osvědčilo."), h("textarea", { name: "text", rows: 3, required: true, maxlength: 2000 })),
    h("div", { class: "okno-tlacitka" }, h("button", { type: "submit", class: "tl hlavni" }, "Přidat poznámku")));

  const serazene = [...S.poznamky].sort((a, b) => Number(a.hotovo) - Number(b.hotovo) || b.kdy.localeCompare(a.kdy));
  const karta = (p) => h("li", { class: "poznamka" + (p.hotovo ? " hotova" : "") },
    h("p", { class: "poznamka-text" }, p.text),
    h("div", { class: "poznamka-spodek" },
      h("span", { class: "tlumene" }, [p.kdo, cas(p.kdy)].filter(Boolean).join(" · ")),
      h("button", { type: "button", class: "tl text", onclick: async () => { try { await zmenPoznamky((s) => s.map((x) => (x.id === p.id ? { ...x, hotovo: !x.hotovo } : x))); kresli(); } catch (err) { chybaUlozeni(err); } } }, p.hotovo ? "Vrátit mezi aktuální" : "Vyřízeno"),
      p.hotovo ? h("button", { type: "button", class: "tl text cervene", onclick: async () => { if (!confirm("Smazat tuhle poznámku? Nejde to vrátit.")) return; try { await zmenPoznamky((s) => s.filter((x) => x.id !== p.id)); kresli(); } catch (err) { chybaUlozeni(err); } } }, "Smazat") : null));

  return h("section", { class: "poznamky" },
    h("h1", {}, "Poznámky"),
    form,
    serazene.length ? h("ul", { class: "poznamky-seznam" }, serazene.map(karta)) : h("div", { class: "prazdno" }, h("h2", {}, "Zatím žádná poznámka"), h("p", {}, "Poznámky k jedné konkrétní firmě piš u ní v seznamu firem. Sem patří vzkazy pro celý tým.")));
}

// ---------- pohled: Přehled ----------
function pohledPrehled() {
  const vse = vsechnyFirmy();
  const d = dnes();
  const hovory = vse.flatMap((f) => f.z.hovory.map((x) => ({ ...x, firma: f })));
  const dnesni = hovory.filter((x) => denZ(x.kdy) === d);
  const pocet = (stav) => vse.filter((f) => f.z.stav === stav).length;
  const dlazdice = (cislo, popis) => h('div', { class: 'dlazdice' }, h('strong', {}, String(cislo)), h('span', {}, popis));
  const zajem = vse.filter((f) => f.z.stav === 'zajem');
  const pozdeji = vse.filter((f) => f.z.stav === 'pozdeji' && f.z.dalsi).sort((a, b) => a.z.dalsi.localeCompare(b.z.dalsi));
  const polozka = (f, pod) => h('li', {}, h('button', { type: 'button', class: 'odkaz', onclick: () => detail(f.id) }, f.nazev), h('span', { class: 'tlumene' }, pod));
  const posledni = (f) => f.z.hovory[f.z.hovory.length - 1];

  return h('section', { class: 'prehled' },
    h('h1', {}, 'Přehled'),
    h('div', { class: 'dlazdice-rada' },
      dlazdice(dnesni.length, 'hovorů dnes'), dlazdice(vse.filter((f) => f.pridano === d).length, 'nových firem dnes'),
      dlazdice(pocet('nevolano'), 'čeká na první hovor'), dlazdice(zajem.length, 'má zájem')),
    h('h2', {}, 'Mají zájem – ozvat se'),
    zajem.length ? h('ul', { class: 'vypis' }, zajem.map((f) => polozka(f, [f.z.kontakt, f.z.email, posledni(f)?.poznamka].filter(Boolean).join(' · ') || 'bez poznámky')))
      : h('p', { class: 'tlumene' }, 'Zatím nikdo. Jakmile volající zapíše „Má zájem“, objeví se firma tady.'),
    h('h2', {}, 'Domluvené hovory'),
    pozdeji.length ? h('ul', { class: 'vypis' }, pozdeji.map((f) => polozka(f, cas(f.z.dalsi)))) : h('p', { class: 'tlumene' }, 'Žádný domluvený hovor.'),
    h('h2', {}, 'Dnešní hovory'),
    dnesni.length ? h('ul', { class: 'vypis' }, dnesni.sort((a, b) => b.kdy.localeCompare(a.kdy)).map((x) => polozka(x.firma, [cas(x.kdy), STAVY[x.vysledek], x.kdo].filter(Boolean).join(' · ')))) : h('p', { class: 'tlumene' }, 'Dnes ještě nikdo nevolal.'),
    h('h2', {}, 'Záloha'),
    h('p', { class: 'tlumene' }, 'Stáhne všechny firmy, hovory a poznámky do souboru.'),
    h('div', { class: 'okno-tlacitka' },
      h('button', { type: 'button', class: 'tl', onclick: () => stahni('crm-zaloha-' + d + '.json', JSON.stringify({ verze: 1, vytvoreno: new Date().toISOString(), firmy: vse }, null, 1), 'application/json') }, 'Stáhnout zálohu (JSON)'),
      h('button', { type: 'button', class: 'tl', onclick: () => stahni('crm-firmy-' + d + '.csv', csv(vse), 'text/csv') }, 'Stáhnout tabulku (CSV)'),
      CLOUD ? h('button', { type: 'button', class: 'tl text', onclick: () => { uloziste.odhlas(); ukazPrihlaseni(); } }, 'Zapomenout odkaz na tomhle zařízení') : null));
}

function csv(vse) {
  const b = (t) => { let s = String(t ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const radky = [['Firma', 'Obor', 'Město', 'Telefon', 'E-mail', 'Web', 'Stav', 'Počet hovorů', 'Poslední hovor', 'Kontakt', 'Poznámky', 'Pokyn'].map(b).join(';')];
  for (const f of vse) { const p = f.z.hovory[f.z.hovory.length - 1]; radky.push([f.nazev, OBORY[f.obor] || f.obor, f.mesto, f.telefon, f.z.email || f.email, f.web, STAVY[f.z.stav], f.z.hovory.length, p ? cas(p.kdy) + ' ' + (p.poznamka || '') : '', f.z.kontakt, f.z.poznamka, f.z.pokyn].map(b).join(';')); }
  return '﻿' + radky.join('\r\n');
}
function stahni(nazev, text, typ) {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: typ + ';charset=utf-8' })), download: nazev });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---------- jméno volajícího a přihlášení ----------
function zeptejSeNaJmeno(povinne = false) {
  const form = h('form', { class: 'detail-form', onsubmit: (e) => {
    e.preventDefault();
    const j = new FormData(form).get('jmeno').trim();
    if (!j) return;
    S.jmeno = j; localStorage.setItem('mw-crm-jmeno', j); zavri(); kresli();
  } },
    h('label', {}, 'Tvoje jméno', h('span', { class: 'napoveda' }, 'Zapíše se ke každému hovoru, ať je vidět, kdo volal.'), h('input', { name: 'jmeno', required: true, value: S.jmeno, autocomplete: 'given-name' })),
    h('div', { class: 'okno-tlacitka' }, h('button', { type: 'submit', class: 'tl hlavni' }, 'Pokračovat'), povinne ? null : h('button', { type: 'button', class: 'tl', onclick: zavri }, 'Zrušit')));
  otevri(h('div', { class: 'okno-hlava' }, h('h2', { id: 'okno-nadpis' }, 'Kdo volá?')), form);
}

function ukazPrihlaseni() {
  if ($("#okno").open) zavri();
  const chyba = h("p", { class: "pozor", hidden: true, role: "alert" });
  const form = h("form", { class: "detail-form prihlaseni", onsubmit: async (e) => {
    e.preventDefault();
    const tl = form.querySelector("[type=submit]"); tl.disabled = true;
    try { await uloziste.prihlas(new FormData(form).get("odkaz")); await start(); } catch (err) { chyba.textContent = err.message; chyba.hidden = false; tl.disabled = false; }
  } },
    h("h1", {}, "Otevři odkaz od Štěpána"),
    h("p", { class: "tlumene" }, "CRM je jen pro tým MojeWebovny. Dovnitř se chodí odkazem, který ti poslal Štěpán. Stačí ho jednou otevřít na tomhle zařízení, nebo ho vlož sem."),
    h("label", {}, "Odkaz", h("input", { name: "odkaz", type: "text", required: true, autocomplete: "off", autocapitalize: "off", spellcheck: "false", placeholder: "https://…#klic=…" })),
    chyba, h("button", { type: "submit", class: "tl hlavni" }, "Pokračovat"));
  document.querySelector(".menu").hidden = true; $("#kdo").hidden = true;
  obsah.replaceChildren(form);
}

// ---------- kreslení a start ----------
const POHLEDY = { volat: pohledVolat, firmy: pohledFirmy, poznamky: pohledPoznamky, navod: pohledNavod, prehled: pohledPrehled };
function kresli() {
  document.querySelectorAll('.menu-tl').forEach((b) => b.setAttribute('aria-current', b.dataset.pohled === S.pohled ? 'page' : 'false'));
  $('#kdo').textContent = S.jmeno ? `Volá: ${S.jmeno}` : 'Kdo volá?';
  obsah.replaceChildren(POHLEDY[S.pohled]());
}
function jdi(pohled) {
  S.pohled = pohled; history.replaceState(null, '', '#' + pohled); kresli(); window.scrollTo(0, 0);
}

async function obnov() {
  if (document.hidden || $('#okno').open || document.activeElement?.closest('form')) return;
  if (obsah.querySelector('.hovor-pole:not([hidden])')) return;
  try {
    const otisk = () => JSON.stringify([[...S.zaznamy], S.poznamky]) + S.navod + S.firmy.length;
    const pred = otisk();
    await nacti();
    if (pred !== otisk()) kresli();
  } catch { /* zkusí se příště */ }
}

async function start() {
  document.querySelector('.menu').hidden = false; $('#kdo').hidden = false;
  if (!CLOUD) { const p = $('#pruh'); p.hidden = false; p.textContent = 'Zkušební režim: všechno se ukládá jen do tohoto prohlížeče. Ostatní zařízení změny neuvidí.'; }
  if (!(await uloziste.prihlasen())) return ukazPrihlaseni();
  obsah.replaceChildren(h('p', { class: 'tlumene nacitani' }, 'Načítám firmy…'));
  try { await nacti(); } catch (err) {
    if (err.message === 'NEPRIHLASEN') return ukazPrihlaseni();
    obsah.replaceChildren(h('div', { class: 'prazdno' }, h('h2', {}, 'Nepovedlo se načíst data'), h('p', {}, 'Zkontroluj připojení k internetu.'), h('button', { type: 'button', class: 'tl hlavni', onclick: start }, 'Zkusit znovu')));
    return;
  }
  const zHashe = location.hash.slice(1);
  if (POHLEDY[zHashe]) S.pohled = zHashe;
  kresli();
  if (!S.jmeno) zeptejSeNaJmeno(true);
}

document.querySelectorAll('.menu-tl').forEach((b) => b.addEventListener('click', () => jdi(b.dataset.pohled)));
$('#kdo').addEventListener('click', () => zeptejSeNaJmeno());
$('#okno').addEventListener('click', (e) => { if (e.target === e.currentTarget && S.jmeno) zavri(); });
$('#okno').addEventListener('cancel', (e) => { if (!S.jmeno) e.preventDefault(); });
window.addEventListener('hashchange', () => { const p = location.hash.slice(1); if (POHLEDY[p] && p !== S.pohled) { S.pohled = p; kresli(); } });
setInterval(obnov, 8000);
document.addEventListener('visibilitychange', obnov);
start();
