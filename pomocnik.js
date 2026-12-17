// Pomocník pro volajícího. Bez AI a bez internetu: hotové odpovědi a věty na míru firmě.
// Ceny jsou ze schváleného ceníku MojeWebovny a jsou orientační.

const bezDiakritiky = (t) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// Každá odpověď: název (zobrazí se jako tlačítko), slova, podle kterých se pozná, a co říct.
export const ODPOVEDI = [
  { nazev: 'Nemám čas', slova: ['cas', 'nestiham', 'specham', 'zakaznik', 'prace', 'pozdeji', 'ted ne', 'nehodi'],
    rekni: '„Rozumím, nebudu zdržovat. Kdy se vám můžu ozvat, aby se vám to hodilo?“',
    pak: 'Zapiš Zavolat později a vyber čas, který řekli.' },
  { nazev: 'Kolik to stojí?', slova: ['cena', 'stoji', 'kolik', 'penize', 'drahe', 'draho', 'korun', 'platit', 'rozpocet'],
    rekni: '„Jednoduchý web na jednu stránku stojí 6 900 Kč, web pro firmu do 5 stránek 12 900 Kč. Přesnou cenu vám potvrdí Štěpán podle toho, co budete chtít.“',
    pak: 'Slevy ani splátky neslibuj. Když chtějí e-shop nebo rezervace, řekni, že cenu jim řekne Štěpán.' },
  { nazev: 'Je to drahé', slova: ['moc', 'drahe', 'draho', 'levnej', 'levneji', 'sleva', 'slevu'],
    rekni: '„Chápu. Je to jednorázová cena a hosting už je v ní. Můžu vám nechat poslat nezávazný návrh a rozhodnete se podle něj.“',
    pak: 'Slevu neslibuj, tu řeší jen Štěpán. Zapiš do poznámky, že cena byla překážka.' },
  { nazev: 'Web nepotřebuju', slova: ['nepotrebuju', 'nepotrebujeme', 'nechci', 'stali', 'zakazniky mam', 'k nicemu', 'nezajem'],
    rekni: '„To je dobře, že máte stálé zákazníky. Web pomáhá hlavně těm, kdo vás hledají poprvé a chtějí vidět otevírací dobu a ceny. Kdybyste si to rozmysleli, stačí se ozvat.“',
    pak: 'Nepřemlouvej. Poděkuj a zapiš Nemá zájem.' },
  { nazev: 'Máme Facebook / Instagram', slova: ['facebook', 'fb', 'instagram', 'ig', 'site', 'socialni'],
    rekni: '„Facebook je fajn. Web k němu pomáhá těm, kdo vás hledají na Googlu nebo sítě nemají, a je na něm všechno na jednom místě.“',
    pak: 'Když řeknou, že jim to stačí, poděkuj a zapiš Nemá zájem.' },
  { nazev: 'Už web máme', slova: ['mame web', 'uz mame', 'mam web', 'stranky mame', 'web mam'],
    rekni: '„Díval jsem se na něj. Všiml jsem si jen, že…“ a řekni to, co je na kartě u Proč voláme. „Řešíte to nějak?“',
    pak: 'Když je web podle nich v pořádku, nehádej se. Zapiš to do poznámky.' },
  { nazev: 'Web nám dělá známý', slova: ['znamy', 'syn', 'kamarad', 'nekdo', 'rodina', 'spravuje', 'dela nam'],
    rekni: '„To je v pořádku, nechci vám do toho mluvit. Kdyby někdy potřeboval pomoct nebo neměl čas, můžeme se ozvat.“',
    pak: 'Zapiš Nemá zájem a do poznámky, kdo jim web dělá.' },
  { nazev: 'Pošlete mi to e-mailem', slova: ['email', 'mail', 'poslete', 'napiste', 'pisemne'],
    rekni: '„Rád. Na jaký e-mail to má Štěpán poslat?“ Adresu zopakuj po písmenech.',
    pak: 'Zapiš Má zájem, vyplň e-mail a napiš, co chtějí vidět. Sám nic neposílej.' },
  { nazev: 'Kdo jste? Odkud máte číslo?', slova: ['kdo', 'odkud', 'cislo', 'jak jste', 'kde jste vzali', 'firma'],
    rekni: '„Jsme MojeWebovna, Štěpán a Zdeněk, děláme weby pro menší firmy. Číslo máte veřejně uvedené u svého podniku na mapě.“',
    pak: 'Když jim to vadí, omluv se a zapiš Nekontaktovat.' },
  { nazev: 'Chci mluvit s majitelem / nejsem majitel', slova: ['majitel', 'sef', 'vedouci', 'nejsem', 'neni tu', 'zamestnanec'],
    rekni: '„Rozumím. Kdy ho zastihnu, nebo na jaké číslo mu můžu zavolat?“',
    pak: 'Zapiš Zavolat později a do poznámky jméno majitele a kdy bývá v provozu.' },
  { nazev: 'Jak dlouho to trvá?', slova: ['dlouho', 'trva', 'kdy', 'termin', 'hotove', 'rychle'],
    rekni: '„To záleží na rozsahu a na tom, jak rychle dodáte texty a fotky. Přesný termín vám řekne Štěpán.“',
    pak: 'Žádný termín neslibuj.' },
  { nazev: 'Co za to dostanu?', slova: ['dostanu', 'obsahuje', 'v cene', 'co vsechno', 'umi'],
    rekni: '„Web, který se dobře čte na mobilu: co nabízíte, otevírací doba, telefon na kliknutí a mapa. Hosting je v ceně, doménu si platíte zvlášť.“',
    pak: 'Cokoli navíc (e-shop, rezervace, cizí jazyky) zapiš Štěpánovi do poznámky.' },
  { nazev: 'Nevolejte mi', slova: ['nevolejte', 'neotravujte', 'obtezujete', 'spam', 'nahlasim', 'otravne'],
    rekni: '„Omlouvám se za vyrušení, už vás nebudeme kontaktovat. Hezký den.“',
    pak: 'Hned zapiš Nekontaktovat. Tu firmu už nikdo nezavolá.' },
  { nazev: 'Nikdo to nebere', slova: ['nebere', 'nezveda', 'obsazeno', 'schranka', 'nedostupny'],
    rekni: 'Vzkaz do schránky nenechávej.',
    pak: 'Zapiš Nedovolal se. Firma se ti nabídne znovu jiný den, nejvýš třikrát.' },
];

export function najdiOdpovedi(dotaz) {
  const d = bezDiakritiky(dotaz).trim();
  if (d.length < 2) return [];
  return ODPOVEDI.map((o) => {
    let body = 0;
    for (const s of o.slova) if (d.includes(s)) body += s.length;
    if (bezDiakritiky(o.nazev).includes(d)) body += 5;
    return { o, body };
  }).filter((x) => x.body > 0).sort((a, b) => b.body - a.body).slice(0, 3).map((x) => x.o);
}

const OBOR_VETA = {
  pekarna: 'co pečete a kdy máte otevřeno',
  cukrarna: 'jaké dorty a zákusky děláte a jak si je objednat',
  kadernictvi: 'ceník, otevírací dobu a jak se objednat',
  barber: 'ceník, otevírací dobu a jak se objednat',
  kosmetika: 'jaké služby nabízíte, ceník a jak se objednat',
  kvetinarstvi: 'co nabízíte a kdy máte otevřeno',
  reznictvi: 'co prodáváte a kdy máte otevřeno',
  kavarna: 'co nabízíte a kdy máte otevřeno',
};

// Věty na míru jedné firmě. Vychází jen z toho, co o firmě v CRM je.
export function coRict(f, jmeno) {
  const ja = jmeno || '[tvoje jméno]';
  const info = OBOR_VETA[f.obor] || 'co nabízíte a kdy máte otevřeno';
  const kroky = [`„Dobrý den, tady ${ja} z MojeWebovny. Volám dobře do ${f.nazev}? Máte prosím minutku?“`];
  if (f.nalez === 'bez-webu') kroky.push(`„Hledal jsem vás na internetu a vlastní web jsem nenašel. Kdo vás hledá poprvé, nedozví se ${info}.“`);
  else if (f.nalez === 'jen-socialni-sit') kroky.push(`„Našel jsem váš profil na sociální síti, ale vlastní web ne. Kdo sítě nemá, těžko zjistí ${info}.“`);
  else if (f.nalez === 'web-nejde') kroky.push('„Zkoušel jsem otevřít váš web, ale nenačetl se mi. Víte o tom?“');
  else if (f.nalez === 'stary-web') kroky.push('„Díval jsem se na váš web na mobilu a špatně se čte.“');
  else if (f.nalez === 'slabsi-web') kroky.push('„Díval jsem se na váš web a působí už starším dojmem.“ Co přesně, je na kartě u Proč voláme.');
  else kroky.push('Řekni vlastními slovy to, co je na kartě u Proč voláme.');
  kroky.push('„Řešíte to nějak, nebo vám to zatím nevadí?“ Pak mlč a poslouchej.');
  kroky.push('„Štěpán vám může poslat krátký nezávazný návrh, jak by to udělal. Na jaký e-mail to můžeme poslat?“');
  return kroky;
}
