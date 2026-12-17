import test from 'node:test';
import assert from 'node:assert/strict';
import { telefon, obor, firmaZPrvku, posudWeb, vyberNove, jenSocialniSit, webAdresa } from './lib.mjs';

test('telefon: různé zápisy', () => {
  assert.equal(telefon('+420 777 123 456'), '+420 777 123 456');
  assert.equal(telefon('777123456'), '+420 777 123 456');
  assert.equal(telefon('00420777123456; 222333444'), '+420 777 123 456');
  assert.equal(telefon('420 315 622 111'), '+420 315 622 111');
  assert.equal(telefon('+49 30 123456'), '');
  assert.equal(telefon('12345'), '');
  assert.equal(telefon(''), '');
});

test('obor: barber se pozná z názvu', () => {
  assert.equal(obor({ shop: 'hairdresser', name: 'Barber Shop Mělník' }), 'barber');
  assert.equal(obor({ shop: 'hairdresser', name: 'Holičství U Karla' }), 'barber');
  assert.equal(obor({ shop: 'hairdresser', name: 'Kadeřnictví Jana' }), 'kadernictvi');
  assert.equal(obor({ shop: 'bakery' }), 'pekarna');
  assert.equal(obor({ shop: 'supermarket' }), '');
});

test('firmaZPrvku: řetězce a firmy bez telefonu vynechá', () => {
  const p = (tags) => ({ type: 'node', id: 5, tags });
  assert.equal(firmaZPrvku(p({ name: 'Paul', shop: 'bakery', phone: '777123456', brand: 'Paul' }), 'CZ-10'), null);
  assert.equal(firmaZPrvku(p({ name: 'Pekárna', shop: 'bakery' }), 'CZ-10'), null);
  assert.equal(firmaZPrvku(p({ shop: 'bakery', phone: '777123456' }), 'CZ-10'), null);
  const f = firmaZPrvku(p({ name: 'Pekárna U Nováků', shop: 'bakery', phone: '777 123 456', 'addr:city': 'Mělník', 'addr:street': 'Pražská', 'addr:housenumber': '5' }), 'CZ-20');
  assert.equal(f.id, 'osm-n5');
  assert.equal(f.telefon, '+420 777 123 456');
  assert.equal(f.adresa, 'Pražská 5, Mělník');
  assert.equal(f.kraj, 'Středočeský kraj');
  assert.equal(f.web, '');
});

test('web: adresa a sociální sítě', () => {
  assert.equal(webAdresa({ website: 'www.pekarna.cz' }), 'http://www.pekarna.cz/');
  assert.equal(webAdresa({}), '');
  assert.ok(jenSocialniSit('https://www.facebook.com/pekarna'));
  assert.ok(!jenSocialniSit('https://pekarna.cz'));
});

test('posudWeb: dobrý web není lead', () => {
  assert.equal(posudWeb({ ok: true, url: 'https://a.cz/', html: '<meta name="viewport" content="width=device-width">© 2026' }), null);
  assert.equal(posudWeb({ ok: true, url: 'https://a.cz/', html: '<html>bez mobilu</html>' }).nalez, 'stary-web');
  assert.equal(posudWeb({ ok: true, url: 'http://a.cz/', html: '<meta name="viewport" content="x">' }).nalez, 'slabsi-web');
  assert.equal(posudWeb({ ok: false, chyba: 'čas vypršel' }).nalez, 'web-nejde');
  assert.match(posudWeb({ ok: true, url: 'https://a.cz/', html: '<meta name=viewport>Copyright 2015' }).duvod, /2015/);
});

test('vyberNove: bez duplicit, střídá obory', () => {
  const f = (id, o, tel, nazev = id) => ({ id, obor: o, telefon: tel, nazev, mesto: 'X' });
  const stare = [f('a', 'pekarna', '+420 111 111 111')];
  const kandidati = [
    f('a', 'pekarna', '+420 111 111 111'),
    f('b', 'pekarna', '+420 111 111 111', 'jiný název'), // stejný telefon
    f('c', 'pekarna', '+420 222 222 222'),
    f('d', 'pekarna', '+420 333 333 333'),
    f('e', 'kadernictvi', '+420 444 444 444'),
    f('g', 'barber', '+420 555 555 555'),
  ];
  const v = vyberNove(kandidati, stare, 10);
  assert.deepEqual(v.map((x) => x.id).sort(), ['c', 'd', 'e', 'g']);
  assert.equal(vyberNove(kandidati, stare, 2).length, 2);
  assert.equal(vyberNove([], stare, 5).length, 0);
});
