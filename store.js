// Úložiště CRM. Dva režimy se stejným rozhraním:
//  - zkušební: localStorage v tomto prohlížeči
//  - cloud: Supabase (tabulka crm_zaznamy), přihlášení e-mailem a heslem
// Záznam = { id, data, upraveno }. id firmy, "vlastni:<id>" pro ručně přidanou firmu, "nastaveni:<klic>".

const cfg = window.CRM_CONFIG || {};
export const CLOUD = Boolean(cfg.supabaseUrl && cfg.supabaseKey);
// AI pomocník jde jen v cloudu: klíč ke Claude API je schovaný ve funkci v Supabase.
export const AI = CLOUD && cfg.aiPomocnik === true;
const LS = 'mw-crm-zaznamy-v1';
const LS_RELACE = 'mw-crm-relace-v1';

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

// ---------- cloud (Supabase REST, bez knihovny) ----------
let relace = ctiLS(LS_RELACE, null);

async function auth(cesta, telo) {
  const r = await fetch(`${cfg.supabaseUrl}/auth/v1/${cesta}`, {
    method: 'POST',
    headers: { apikey: cfg.supabaseKey, 'Content-Type': 'application/json' },
    body: JSON.stringify(telo),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(r.status === 400 ? 'Špatný e-mail nebo heslo.' : 'Přihlášení se nepovedlo. Zkus to za chvíli znovu.');
  relace = { access: j.access_token, refresh: j.refresh_token, do: Date.now() + (j.expires_in - 60) * 1000, email: j.user?.email || '' };
  localStorage.setItem(LS_RELACE, JSON.stringify(relace));
}

async function token() {
  if (!relace) throw new Error('NEPRIHLASEN');
  if (Date.now() > relace.do) {
    try { await auth('token?grant_type=refresh_token', { refresh_token: relace.refresh }); } catch {
      relace = null; localStorage.removeItem(LS_RELACE); throw new Error('NEPRIHLASEN');
    }
  }
  return relace.access;
}

async function rest(cesta, moznosti = {}) {
  const r = await fetch(`${cfg.supabaseUrl}/rest/v1/${cesta}`, {
    ...moznosti,
    headers: { apikey: cfg.supabaseKey, Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json', ...(moznosti.headers || {}) },
  });
  if (r.status === 401) { relace = null; localStorage.removeItem(LS_RELACE); throw new Error('NEPRIHLASEN'); }
  if (!r.ok) throw new Error('Uložení se nepovedlo. Zkontroluj internet a zkus to znovu.');
  return r.status === 204 ? null : r.json();
}

const cloud = {
  async prihlasen() { try { await token(); return true; } catch { return false; } },
  async prihlas(email, heslo) { await auth('token?grant_type=password', { email, password: heslo }); },
  odhlas() { relace = null; localStorage.removeItem(LS_RELACE); },
  email() { return relace?.email || ''; },
  async nactiVse() { return rest('crm_zaznamy?select=id,data,upraveno&limit=20000'); },
  async nacti(id) { return (await rest(`crm_zaznamy?select=id,data,upraveno&id=eq.${encodeURIComponent(id)}`))[0] || null; },
  async uloz(id, data) {
    const radek = { id, data, upraveno: new Date().toISOString() };
    const v = await rest('crm_zaznamy?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify([radek]),
    });
    return v?.[0] || radek;
  },
};

// Zeptá se AI pomocníka (funkce „pomocnik“ v Supabase). Vrací text odpovědi, při chybě vyhodí českou hlášku.
export async function zeptejSeAI(telo) {
  let r;
  try {
    r = await fetch(`${cfg.supabaseUrl}/functions/v1/pomocnik`, {
      method: "POST",
      headers: { apikey: cfg.supabaseKey, Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" },
      body: JSON.stringify(telo),
    });
  } catch (e) {
    if (e.message === "NEPRIHLASEN") throw e;
    throw new Error("AI teď není dostupná. Zkontroluj internet nebo použij hotové odpovědi.");
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.odpoved) throw new Error(j.chyba || "AI teď neodpovídá. Použij hotové odpovědi.");
  return j.odpoved;
}

export const uloziste = CLOUD ? cloud : mistni;
