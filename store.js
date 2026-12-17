// Úložiště CRM. Dva režimy se stejným rozhraním:
//  - zkušební: localStorage v tomto prohlížeči
//  - cloud: Supabase, přístup tajným odkazem (bez e-mailu a hesla)
// Záznam = { id, data, upraveno }. id firmy, "vlastni:<id>" pro ručně přidanou firmu, "nastaveni:<klic>".

const cfg = window.CRM_CONFIG || {};
export const CLOUD = Boolean(cfg.supabaseUrl && cfg.supabaseKey);
// AI pomocník jde jen v cloudu: klíč ke Claude API je schovaný ve funkci v Supabase.
export const AI = CLOUD && cfg.aiPomocnik === true;
const LS = 'mw-crm-zaznamy-v1';
const LS_KLIC = 'mw-crm-klic-v1';

function ctiLS(klic, vychozi) {
  try { return JSON.parse(localStorage.getItem(klic)) ?? vychozi; } catch { return vychozi; }
}

// ---------- zkušební režim ----------
const mistni = {
  async prihlasen() { return true; },
  async nactiVse() { return Object.values(ctiLS(LS, {})); },
  async nacti(id) { return ctiLS(LS, {})[id] || null; },
  async uloz(id, data) {
    const vse = ctiLS(LS, {});
    vse[id] = { id, data, upraveno: new Date().toISOString() };
    localStorage.setItem(LS, JSON.stringify(vse));
    return vse[id];
  },
};

// ---------- cloud (Supabase, bez knihovny a bez přihlašování) ----------
// Přístup dává tajný odkaz …/#klic=XXXX. Zařízení si klíč zapamatuje, příště stačí běžná adresa.
// Databáze klíč ověří u každého požadavku (funkce crm_* v supabase/schema.sql).
let klic = "";
try { klic = localStorage.getItem(LS_KLIC) || ""; } catch { /* soukromé okno */ }

function klicZTextu(text) {
  const m = /(?:klic=)?([A-Za-z0-9_-]{32,})\s*$/.exec(String(text).trim());
  return m ? m[1] : "";
}
function zapamatuj(novy) {
  klic = novy;
  try { localStorage.setItem(LS_KLIC, novy); } catch { /* soukromé okno */ }
}
// Klíč z odkazu si uložíme a z adresy ho hned smažeme, ať nezůstane v historii a na sdílené obrazovce.
if (CLOUD && location.hash.includes("klic=")) {
  const novy = klicZTextu(location.hash);
  if (novy) zapamatuj(novy);
  history.replaceState(null, "", location.pathname + location.search);
}

async function rpc(funkce, parametry = {}) {
  if (!klic) throw new Error("NEPRIHLASEN");
  let r;
  try {
    r = await fetch(`${cfg.supabaseUrl}/rest/v1/rpc/${funkce}`, {
      method: "POST",
      headers: { apikey: cfg.supabaseKey, Authorization: `Bearer ${cfg.supabaseKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ klic, ...parametry }),
    });
  } catch { throw new Error("Nejde to uložit ani načíst. Zkontroluj internet a zkus to znovu."); }
  if (r.status === 401 || r.status === 403) throw new Error("NEPRIHLASEN");
  if (!r.ok) throw new Error("Uložení se nepovedlo. Zkontroluj internet a zkus to znovu.");
  return r.json();
}

const cloud = {
  async prihlasen() { return Boolean(klic); },
  // Ruční vložení odkazu nebo klíče, když ho někdo neotevřel přímo.
  async prihlas(text) {
    const novy = klicZTextu(text);
    if (!novy) throw new Error("Tohle není odkaz od Štěpána. Zkopíruj ho celý.");
    const stary = klic;
    klic = novy;
    try { await rpc("crm_nacti", { zaznam_id: "nastaveni:navod" }); } catch (e) {
      klic = stary;
      throw new Error(e.message === "NEPRIHLASEN" ? "Tenhle odkaz už neplatí. Řekni si Štěpánovi o nový." : e.message);
    }
    zapamatuj(novy);
  },
  odhlas() { klic = ""; try { localStorage.removeItem(LS_KLIC); } catch { /* soukromé okno */ } },
  async nactiVse() { return rpc("crm_nacti_vse"); },
  async nacti(id) { return (await rpc("crm_nacti", { zaznam_id: id }))[0] || null; },
  async uloz(id, data) { return (await rpc("crm_uloz", { zaznam_id: id, zaznam_data: data }))[0]; },
};

// Zeptá se AI pomocníka (funkce „pomocnik“ v Supabase). Vrací text odpovědi, při chybě vyhodí českou hlášku.
export async function zeptejSeAI(telo) {
  if (!klic) throw new Error("NEPRIHLASEN");
  let r;
  try {
    r = await fetch(`${cfg.supabaseUrl}/functions/v1/pomocnik`, {
      method: "POST",
      headers: { apikey: cfg.supabaseKey, Authorization: `Bearer ${cfg.supabaseKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ...telo, klic }),
    });
  } catch { throw new Error("AI teď není dostupná. Zkontroluj internet nebo použij hotové odpovědi."); }
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) throw new Error("NEPRIHLASEN");
  if (!r.ok || !j.odpoved) throw new Error(j.chyba || "AI teď neodpovídá. Použij hotové odpovědi.");
  return j.odpoved;
}

export const uloziste = CLOUD ? cloud : mistni;
