// Partie complète avec deux téléphones simulés (caméra factice, vraie liaison PeerJS).
// Usage : npm i --no-save playwright-core ; node test.mjs [adresse du site] [dossier de captures]
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium, devices } from 'playwright-core';

const [, , site, captures] = process.argv;
let url = site, serveur;
if (!url) {
  const types = { html: 'text/html', css: 'text/css', js: 'text/javascript' };
  serveur = http.createServer(async (q, r) => {
    const f = q.url === '/' ? 'index.html' : q.url.slice(1).replace(/[^\w.-]/g, '');
    try { const d = await readFile(new URL(f, import.meta.url)); r.setHeader('Content-Type', types[f.split('.').pop()]); r.end(d); }
    catch { r.statusCode = 404; r.end(); }
  }).listen(0, '127.0.0.1');
  await new Promise(ok => serveur.once('listening', ok));
  url = `http://127.0.0.1:${serveur.address().port}/`;
}
const nav = await chromium.launch({ channel: 'chrome', args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const erreurs = [];
async function telephone(nom, viewport = { width: 390, height: 780 }) {
  const c = await nav.newContext({ ...devices['Pixel 7'], viewport, permissions: ['camera'], locale: 'fr-FR' });
  const p = await c.newPage();
  p.setDefaultTimeout(40000);
  // Dictée factice : une phrase par écoute, comme Chrome.
  await p.addInitScript(() => {
    speechSynthesis.speak = u => setTimeout(() => u.onend(), 300);
    const phrases = ['Awa Steph Moussa', 'Jean-Christophe et Fatou', 'Awa Ibrahima Léa Omar Khady Paul Nico Marième Cheikh Sophie Lamine'];
    window.SpeechRecognition = window.webkitSpeechRecognition = class {
      start() { setTimeout(() => { const t = phrases.shift(); if (t) this.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: t }], { isFinal: true })] }); this.onend(); }, 50); }
      stop() {}
    };
  });
  p.on('pageerror', e => erreurs.push(`${nom} : ${e.message}`));
  p.on('response', r => { if (r.status() >= 400) erreurs.push(`${nom} : ${r.status()} ${r.url()}`); });
  p.photo = async f => {
    const trop = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (trop > 0) erreurs.push(`${nom} ${f} : déborde de ${trop}px`);
    if (captures) await p.screenshot({ path: `${captures}/${f}.png` });
  };
  return p;
}
const serie = async (p, f) => {
  await p.click('#lancer:enabled');
  await p.waitForSelector('#jeu:not([hidden])');
  await p.waitForFunction(() => document.querySelector('#compte').textContent === '5' || document.querySelector('#compte').textContent === '3');
  await p.photo(f);
};
async function deuxTelephones() {
  const cam = await telephone('fixe', { width: 780, height: 390 }), jeu = await telephone('joueurs');
  await cam.goto(url);
  await cam.click('#roleCam');
  await cam.waitForFunction(() => document.querySelector('#etatCam').textContent.startsWith('Visez'));
  await cam.photo('1-fixe-qr');
  const id = await cam.evaluate(() => S.monId);

  await jeu.goto(`${url}#tel=${id}`);
  await jeu.photo('2-joueurs-accueil');
  await jeu.click('#rejoindre');
  await jeu.click('#dicter');
  await jeu.waitForFunction(() => S.joueurs.length === 15);
  await jeu.click('#dicter');
  assert.match(await jeu.textContent('#avis'), /Déjà dans la liste : Awa\./);
  await jeu.click('#temps button:first-child');
  await jeu.photo('3-joueurs-prenoms');
  await jeu.click('#valider');
  await jeu.waitForSelector('#lancer:enabled');
  await jeu.photo('4-joueurs-pret');
  await serie(jeu, '5-joueurs-consigne');
  await cam.photo('6-fixe-compte');

  // Rechargement en pleine série : la partie reprend où elle en était.
  await jeu.waitForFunction(() => S.tours.filter(t => t.fait).length === 2);
  await jeu.reload();
  await jeu.click('#reprendre');
  await jeu.waitForSelector('#lancer:enabled');
  assert.match(await jeu.textContent('#pretTexte'), /^3 photos/);
  await jeu.click('#lancer');
  await jeu.waitForSelector('#points:not([hidden])', { timeout: 120000 });
  for (let i = 0; i < 5; i++) {
    await jeu.waitForFunction(n => document.querySelector('#pointsNumero').textContent.startsWith(`Photo ${n}`) && document.querySelector('#tirage').naturalWidth > 100, i + 1);
    await jeu.click('#gagnants button:nth-child(2)');
    if (i < 2) await jeu.click('#gagnants button:nth-child(1)');
    if (!i) await jeu.photo('7-joueurs-points');
    await jeu.click('#suivante');
  }
  await jeu.waitForSelector('#encore');
  assert.deepEqual(await jeu.$$eval('#classement li', l => l.slice(0, 4).map(x => [...x.children].map(s => s.textContent).join(' '))), ['1 Steph 5', '2 Awa 2', '3 Moussa 0', '3 Jean-Christophe 0']);
  await jeu.photo('7b-joueurs-recap');
  await jeu.click('#terminer');
  await jeu.waitForFunction(() => document.querySelectorAll('#albumFin img').length === 5);
  assert.equal(await jeu.textContent('#champion strong'), 'Steph');
  await jeu.photo('8-joueurs-fin');
  const [fichier] = await Promise.all([jeu.waitForEvent('download'), jeu.click('text=Enregistrer sur ce téléphone')]);
  assert.match(fichier.suggestedFilename(), /^clic-clac-.*-01\.jpg$/);
  assert.equal((await cam.evaluate(() => cles())).length, 5, 'le téléphone fixe garde aussi les photos');

  // Coupure : le téléphone fixe disparaît puis revient sous la même identité.
  await jeu.click('#nouvelle');
  await jeu.click('#valider');
  await cam.reload();
  await jeu.waitForSelector('#lancer:disabled');
  await cam.click('#roleCam');
  await jeu.waitForSelector('#lancer:enabled');

}

// Secours, consignes et ordinateur : indépendant de la partie à deux téléphones.
async function unTelephone() {
  const solo = await telephone('solo');
  await solo.goto(url);
  await solo.photo('9-accueil');
  await solo.click('#roleSolo');
  await solo.fill('#prenom', 'Marie Claire, b et C');
  await solo.click('#ajout button');
  assert.deepEqual(await solo.evaluate(() => S.joueurs), ['Marie Claire', 'B', 'C']);
  await solo.click('#temps button:first-child');
  await solo.click('#valider');
  await solo.photo('10-solo-pret');
  await serie(solo, '11-solo-consigne');
  await solo.click('#arreter');
  await solo.waitForFunction(() => document.querySelector('#tirage').naturalWidth > 100);
  assert.equal(await solo.textContent('#pointsNumero'), 'Photo 1 sur 1');

  // Tirage : aucune répétition avant d'avoir tout vu ; consignes toutes affichables sans être coupées.
  assert.equal(await solo.evaluate(() => { const v = []; for (let i = 0; i < 10; i++) tirer(v, 5); return new Set(v).size; }), 50);
  for (const role of ['jeu', 'solo']) assert.deepEqual(await solo.evaluate(r => {
    S.role = r;
    montrer('jeu');
    return CONSIGNES.filter((_, i) => {
      const { texte, precision } = lire(i), c = $('consigne');
      c.children[0].textContent = texte; c.children[1].textContent = precision; $('compte').textContent = '10';
      ajuster();
      return c.offsetHeight > $('cadre').clientHeight || c.scrollWidth > $('cadre').clientWidth;
    });
  }, role), []);
  const pc = await telephone('ordinateur', { width: 1280, height: 800 });
  await pc.goto(url);
  await pc.photo('12-ordinateur');
}

try {
  await Promise.all([deuxTelephones(), unTelephone()]);
  assert.deepEqual(erreurs, []);
  console.log('OK : partie à deux téléphones, reprise, coupure, un seul téléphone, tirage');
} finally { await nav.close(); serveur?.close(); }
