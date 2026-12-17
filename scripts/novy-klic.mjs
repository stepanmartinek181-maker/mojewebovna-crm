// Vyrobí nový tajný odkaz do CRM. Spuštění: node scripts/novy-klic.mjs
// Vypíše odkaz pro tým a SQL, které spustíš v Supabase → SQL Editor. Starý odkaz tím přestane platit.
// Klíč se nikam neukládá: odkaz si pošli a ulož sám, do repozitáře nepatří.
import { randomBytes, createHash } from "node:crypto";

const ADRESA = "https://stepanmartinek181-maker.github.io/mojewebovna-crm/";
const klic = randomBytes(32).toString("base64url");
const otisk = createHash("sha256").update(klic, "utf8").digest("hex");

console.log("Odkaz pro tým (pošli jen lidem, kteří mají volat):\n");
console.log("  " + ADRESA + "#klic=" + klic + "\n");
console.log("V Supabase → SQL Editor spusť tenhle řádek, pak odkaz začne platit:\n");
console.log("  delete from public.crm_pristup; insert into public.crm_pristup (otisk) values ('" + otisk + "');\n");
