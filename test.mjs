// Partie complète avec deux téléphones simulés (caméra factice, vraie liaison PeerJS).
// Usage : npm i --no-save playwright-core ; node test.mjs [adresse du site] [dossier de captures]
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium, devices } from 'playwright-core';

const [, , site, captures] = process.argv;
let url = site, serveur;
if (!url) {
  const types = { html: 'text/html', css: 'text/css', js: 'text/javascript', json: 'application/manifest+json', png: 'image/png' };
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
    const phrases = ['Awa Lina Moussa', 'Jean-Christophe et Fatou', 'Awa Ibrahima Léa Omar Khady Paul Nico Marième Cheikh Sophie Lamine'];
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
  // Tirage imposé : bonus sur la 2e photo, surprise pendant la 3e (après le rechargement).
  await jeu.evaluate(() => { S.tours = preparer().map((t, i) => ({ ...t, bonus: i === 1, surprise: i === 2 })); });
  await serie(jeu, '5-joueurs-consigne');
  await cam.photo('6-fixe-compte');
  assert.ok(await cam.evaluate(() => document.fullscreenElement && $('agrandir').hidden), 'plein écran sur le téléphone fixe');
  await cam.waitForFunction(() => document.querySelector('#compte').textContent === '2');
  await cam.photo('6b-fixe-visee');
  // La photo prise s'affiche aussitôt sur les deux téléphones.
  await Promise.all([cam, jeu].map(p => p.waitForFunction(() => $('revue').open && $('revue').querySelector('img').naturalWidth >= 640)));
  await jeu.photo('6c-joueurs-photo');

  // Rechargement en pleine série : le téléphone qui filme continue, l'autre le rattrape tout seul.
  await jeu.waitForFunction(() => S.tours.filter(t => t.fait).length === 2);
  await jeu.reload();
  await jeu.click('#reprendre');
  await jeu.waitForFunction(() => enSerie && !$('jeu').hidden && $('compte').textContent);
  await jeu.waitForSelector('#points:not([hidden])', { timeout: 120000 });
  for (let i = 0; i < 5; i++) {
    await jeu.waitForFunction(n => document.querySelector('#pointsNumero').textContent.startsWith(`Photo ${n}`) && document.querySelector('#tirage').naturalWidth > 100, i + 1);
    await jeu.click('#gagnants button:nth-child(2)');
    if (i < 2) await jeu.click('#gagnants button:nth-child(1)');
    if (!i) await jeu.photo('7-joueurs-points');
    await jeu.click('#suivante');
  }
  await jeu.waitForSelector('#encore');
  assert.deepEqual(await jeu.$$eval('#classement li', l => l.slice(0, 4).map(x => [...x.children].map(s => s.textContent).join(' '))), ['1 Lina 6', '2 Awa 3', '3 Moussa 0', '3 Jean-Christophe 0']);
  await jeu.photo('7b-joueurs-recap');
  await jeu.click('#terminer');
  await jeu.waitForFunction(() => document.querySelectorAll('#albumFin img').length === 6); // dont la surprise
  assert.equal(await jeu.textContent('#champion strong'), 'Lina');
  await jeu.photo('8-joueurs-fin');
  await jeu.click('#diaporama');
  await jeu.waitForFunction(() => $('revue').textContent.includes('Lina') && $('revue').querySelector('img').naturalWidth > 640);
  await jeu.photo('8b-diaporama');
  await jeu.waitForFunction(() => $('revue').textContent === 'Photo surprise !');
  await jeu.click('#revue');
  await jeu.waitForFunction(() => !$('revue').open);
  const [fichier] = await Promise.all([jeu.waitForEvent('download'), jeu.click('text=Enregistrer sur ce téléphone')]);
  assert.match(fichier.suggestedFilename(), /^clic-clac-.*-01\.jpg$/);
  assert.equal((await cam.evaluate(() => cles())).length, 6, 'le téléphone fixe garde aussi les photos');

  // Coupure : le téléphone fixe disparaît puis revient sous la même identité.
  await jeu.click('#nouvelle');
  await jeu.click('#valider');
  await cam.reload();
  await jeu.waitForSelector('#lancer:disabled');
  await cam.click('#roleCam');
  // Il s'éteint en pleine série : l'autre le voit dès son retour et propose de reprendre.
  await jeu.click('#lancer:enabled');
  await cam.waitForSelector('#jeu:not([hidden])');
  await cam.reload();
  await cam.click('#roleCam');
  await jeu.waitForSelector('#lancer:enabled');
  assert.match(await jeu.textContent('#avis'), /n'a pas été prise/);
  assert.equal(await jeu.textContent('#lancer'), 'Reprendre la série');
}

// Réseau en retard de 4 s dans les deux sens : un seul décompte sonore, et la photo part pile à zéro sur le téléphone qui filme.
async function reseauEnRetard() {
  const cam = await telephone('fixe en retard'), jeu = await telephone('joueurs en retard');
  for (const p of [cam, jeu]) await p.addInitScript(() => {
    const envoi = RTCDataChannel.prototype.send;
    RTCDataChannel.prototype.send = function (d) { setTimeout(() => { try { envoi.call(this, d); } catch {} }, 4000); };
    window.bips = 0;
    addEventListener('DOMContentLoaded', () => {
      const n = note, e = eclair, a = afficher;
      note = (...x) => { bips++; n(...x); };
      afficher = x => { if (!x) window.zero ??= performance.now(); a(x); };
      eclair = () => { window.clac ??= performance.now(); e(); };
    });
  });
  await cam.goto(url);
  await cam.click('#roleCam');
  await cam.waitForFunction(() => $('etatCam').textContent.startsWith('Visez'));
  await jeu.goto(`${url}#tel=${await cam.evaluate(() => S.monId)}`);
  await jeu.click('#rejoindre');
  await jeu.fill('#prenom', 'Awa, Lina');
  await jeu.click('#ajout button');
  await jeu.click('#temps button:first-child');
  await jeu.click('#valider');
  await jeu.click('#lancer:enabled');
  await jeu.click('#arreter');
  await cam.waitForFunction(() => window.clac);
  const retard = await cam.evaluate(() => clac - zero);
  assert.ok(retard < 300, `photo prise ${Math.round(retard)} ms après zéro`);
  await jeu.waitForFunction(() => $('revue').open);
  await jeu.waitForFunction(() => $('tirage').naturalWidth > 100);
  assert.equal(await jeu.evaluate(() => S.tours.length), 1);
  assert.ok(await cam.evaluate(() => bips) >= 5);
  assert.equal(await jeu.evaluate(() => bips), 0, 'le téléphone des joueurs reste muet');
}

// Wi-Fi lent : une photo qui met plus de 12 s à passer ne coupe pas la liaison et finit par arriver.
async function wifiLent() {
  const cam = await telephone('fixe lent'), jeu = await telephone('joueurs lent');
  await cam.addInitScript(() => {
    const envoi = RTCDataChannel.prototype.send;
    let libre = 0;
    RTCDataChannel.prototype.send = function (d) {
      libre = Math.max(libre, performance.now()) + d.byteLength / 60; // 60 Ko/s, dans l'ordre
      setTimeout(() => { try { envoi.call(this, d); } catch {} }, libre - performance.now());
    };
  });
  await cam.goto(url);
  await cam.click('#roleCam');
  await cam.waitForFunction(() => document.querySelector('#etatCam').textContent.startsWith('Visez'));
  await cam.evaluate(() => { const d = declencher; let n = 0; declencher = async () => new Blob([await d(), new Uint8Array(n++ ? 0 : 1e6)]); });
  await jeu.goto(`${url}#tel=${await cam.evaluate(() => S.monId)}`);
  await jeu.click('#rejoindre');
  await jeu.fill('#prenom', 'Awa, Lina');
  await jeu.click('#ajout button');
  await jeu.click('#temps button:first-child');
  await jeu.click('#valider');
  await jeu.click('#lancer:enabled');
  await jeu.waitForFunction(() => S.tours.filter(t => t.fait).length === 1);
  await jeu.click('#arreter');
  await jeu.waitForSelector('#attente:not([hidden])');
  await jeu.photo('13-photo-en-route');
  await jeu.evaluate(() => { window.coupures = 0; const c = couper; couper = () => { coupures++; c(); }; });
  await jeu.waitForFunction(() => document.querySelector('#tirage').naturalWidth > 100);
  assert.equal(await jeu.evaluate(() => coupures), 0, 'la liaison tient pendant une photo lente');
}

// Secours, consignes et ordinateur : indépendant de la partie à deux téléphones.
async function unTelephone() {
  const solo = await telephone('solo');
  await solo.goto(url);
  await solo.photo('9-accueil');
  await solo.click('#roleSolo');
  await solo.waitForFunction(() => document.fullscreenElement);
  await solo.fill('#prenom', 'Marie Claire, b et C');
  await solo.click('#ajout button');
  assert.deepEqual(await solo.evaluate(() => S.joueurs), ['Marie Claire', 'B', 'C']);
  await solo.click('#temps button:first-child');
  await solo.click('#valider');
  await solo.photo('10-solo-pret');
  await solo.evaluate(() => {
    CONSIGNES.forEach((c, i) => { if (c.startsWith('3#')) S.vus.push(i); }); // trop courtes pour toucher « Arrêter »
    S.tours = preparer().map((t, i) => ({ ...t, bonus: !i, surprise: !i }));
    parler = () => new Promise(ok => { window.finLecture = ok; });
  });
  await solo.click('#lancer');
  await solo.waitForSelector('#jeu:not([hidden])');
  assert.match(await solo.textContent('#numero'), /bonus/);
  await solo.photo('11a-solo-lecture');
  await solo.setViewportSize({ width: 780, height: 390 });
  await solo.photo('11a-solo-lecture-couche');
  await solo.setViewportSize({ width: 390, height: 780 });
  await solo.evaluate(() => { parler = () => wait(300); finLecture(); });
  await solo.waitForFunction(() => $('compte').textContent === '5');
  await solo.photo('11-solo-consigne');
  await solo.click('#arreter');
  await solo.waitForFunction(() => document.querySelector('#compte').textContent === '2');
  assert.deepEqual(await solo.evaluate(() => ['cadre', 'arreter', 'compte'].map(i => getComputedStyle($(i)).visibility)), ['hidden', 'hidden', 'visible']);
  assert.equal(await solo.evaluate(() => $('numero').offsetHeight), 0);
  await solo.photo('11b-solo-visee');
  await solo.waitForFunction(() => $('revue').open);
  await solo.photo('11c-solo-photo');
  await solo.waitForFunction(() => document.querySelector('#tirage').naturalWidth > 100);
  assert.equal(await solo.textContent('#pointsNumero'), 'Photo 1 sur 1');
  assert.equal(await solo.textContent('#valeur'), 'Bonus : 2 points chacun');
  assert.equal((await solo.evaluate(() => cles())).length, 2, 'la photo surprise est gardée');
  // Couché : tous les prénoms restent visibles à côté de la photo.
  await solo.setViewportSize({ width: 780, height: 390 });
  assert.ok(await solo.evaluate(() => { const b = $('suivante').getBoundingClientRect(); return b.bottom <= innerHeight && [...$('gagnants').children].every(x => x.getBoundingClientRect().bottom <= b.top); }));
  await solo.photo('11d-solo-points-couche');
  await solo.setViewportSize({ width: 390, height: 780 });

  // Caméra figée avant chaque photo : elle est relancée, et les photos sont toutes différentes.
  await solo.click('#suivante');
  await solo.click('#encore');
  await solo.evaluate(() => { const d = decompter; decompter = (...a) => { video.pause(); return d(...a); }; });
  await solo.click('#lancer');
  await solo.waitForFunction(() => S.tours.filter(t => t.fait).length === 3);
  await solo.click('#arreter');
  await solo.waitForSelector('#points:not([hidden])');
  const [prises, uniques] = await solo.evaluate(async () => {
    const l = await Promise.all((await cles()).map(async c => new Uint8Array(await crypto.subtle.digest('SHA-1', await (await photo(c)).arrayBuffer())).join()));
    return [l.length, new Set(l).size];
  });
  assert.ok(prises >= 5 && uniques === prises, `caméra figée : ${uniques} images différentes sur ${prises}`);

  // Tirage : aucune répétition avant d'avoir tout vu ; consignes toutes affichables sans être coupées.
  assert.equal(await solo.evaluate(() => { const v = []; for (let i = 0; i < 10; i++) tirer(v, 5); return new Set(v).size; }), 50);
  // Options : tout coupé, ni bonus, ni surprise, ni défi ; bonus allumé, un seul par série. Le choix survit au rechargement.
  await solo.evaluate(() => aller('joueurs'));
  assert.deepEqual(await solo.$$eval('#options input', l => l.map(c => c.checked)), [true, true, false]);
  await solo.uncheck('[name=surprise]');
  await solo.uncheck('[name=defis]');
  const series = () => solo.evaluate(() => { return Array.from({ length: 40 }, () => preparer()).map(l => ['bonus', 'surprise'].map(k => l.filter(x => x[k]).length).concat(l.filter(x => CONSIGNES[x.n].includes('{joueur}')).length)); });
  assert.ok((await series()).every(s => s.join() === '0,0,0'));
  await solo.check('[name=bonus]');
  assert.ok((await series()).every(s => s.join() === '1,0,0'));
  await solo.photo('14-options');
  await solo.reload();
  assert.deepEqual(await solo.evaluate(() => S.options), { surprise: false, defis: false, bonus: true });
  assert.equal(await solo.evaluate(() => lire({ n: CONSIGNES.findIndex(c => c.startsWith('{joueur}')), qui: 'Awa' }).texte), "Awa prend une pose, tout le monde l'imite");
  for (const viewport of [{ width: 360, height: 640 }, { width: 640, height: 360 }]) for (const role of ['jeu', 'solo']) {
    await solo.setViewportSize(viewport);
    assert.deepEqual(await solo.evaluate(r => {
      S.role = r;
      return CONSIGNES.filter((_, n) => {
        annoncer({ numero: 5, bonus: true, ...lire({ n, qui: 'Jean-Christophe' }) });
        const c = $('consigne');
        return c.offsetHeight > $('cadre').clientHeight || c.scrollWidth > $('cadre').clientWidth;
      });
    }, role), [], `${role} ${viewport.width}`);
  }
  const pc = await telephone('ordinateur', { width: 1280, height: 800 });
  await pc.goto(url);
  await pc.photo('12-ordinateur');
}

try {
  await Promise.all([deuxTelephones(), unTelephone(), wifiLent(), reseauEnRetard()]);
  assert.deepEqual(erreurs, []);
  console.log('OK : partie à deux téléphones, reprise, coupure, Wi-Fi lent, réseau en retard, un seul téléphone, caméra figée, tirage, bonus, surprise, diaporama');
} finally { await nav.close(); serveur?.close(); }
