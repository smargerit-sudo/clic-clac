'use strict';
const SERIE = 5;
const $ = id => document.getElementById(id);
const wait = ms => new Promise(ok => setTimeout(ok, ms));
const video = $('video');

/* ---------- Partie : sauvée à chaque étape, pour survivre à un rechargement ---------- */
const S = { role: null, camId: null, monId: null, joueurs: [], secs: 15, options: { surprise: true, defis: true, bonus: false }, vus: [], partie: null, tours: [], phase: 'joueurs' };
try { Object.assign(S, JSON.parse(localStorage.getItem('clic-clac'))); } catch {}
const sauve = () => { try { localStorage.setItem('clic-clac', JSON.stringify(S)); } catch {} };

const lire = ({ n, qui = '' }) => {
  const [, secs, texte, precision = ''] = CONSIGNES[n].replaceAll('{joueur}', qui).replace(/ (?=[:?!])/g, '\u00a0').match(/^(?:(\d+)#)?([^|]+)\|?(.*)$/);
  const podium = S.joueurs.length < 8 ? 'Une seule personne marque.' : 'Les trois meilleurs marquent.';
  return { secs: Number(secs) || S.secs, texte, precision: precision.replace('{podium}', podium) };
};

function tirer(vus, n) {
  const tirage = [];
  while (tirage.length < n) {
    const reste = [...CONSIGNES.keys()].filter(i => !vus.includes(i) && !tirage.includes(i) && (S.options.defis || !CONSIGNES[i].includes('{joueur}')));
    if (!reste.length) { vus.length = 0; continue; }
    tirage.push(reste[Math.floor(Math.random() * reste.length)]);
  }
  vus.push(...tirage);
  return tirage;
}

const valeur = t => t.bonus ? 2 : 1;
function classer(joueurs, tours) {
  const scores = joueurs.map(nom => ({ nom, points: tours.reduce((somme, t) => somme + (t.gagnants.includes(nom) ? valeur(t) : 0), 0) }));
  return scores
    .map(s => ({ ...s, rang: 1 + scores.filter(x => x.points > s.points).length }))
    .sort((a, b) => a.rang - b.rang);
}

/* ---------- Photos : gardées dans ce téléphone (IndexedDB) ---------- */
const base = new Promise((ok, ko) => {
  const r = indexedDB.open('clic-clac', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('photos');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => ko(r.error);
});
base.catch(() => {});
const secours = new Map(); // si le stockage du téléphone refuse la photo

async function stock(mode, action) {
  const t = (await base).transaction('photos', mode);
  const r = action(t.objectStore('photos'));
  return new Promise((ok, ko) => { t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => ko(t.error); });
}
async function garder(cle, photo) {
  try { await stock('readwrite', s => s.put(photo, cle)); }
  catch { secours.set(cle, photo); avis("Stockage plein : gardez cette page ouverte et enregistrez les photos à la fin."); }
}
const photo = async cle => secours.get(cle) ?? await stock('readonly', s => s.get(cle)).catch(() => undefined);
const cles = async () => [...new Set([...await stock('readonly', s => s.getAllKeys()).catch(() => []), ...secours.keys()])].sort();

/* ---------- Affichage ---------- */
function montrer(id) {
  for (const s of document.querySelectorAll('section')) s.hidden = s.id !== id;
  document.body.classList.toggle('camera', id === 'cam' || (S.role !== 'jeu' && (id === 'pret' || id === 'jeu')));
  document.body.classList.remove('lecture', 'vise');
  scrollTo(0, 0);
}
let avisFin;
function avis(texte) {
  $('avis').textContent = texte;
  $('avis').hidden = false;
  clearTimeout(avisFin);
  avisFin = setTimeout(() => { $('avis').hidden = true; }, 6000);
}
const bouton = (texte, action, presse) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = texte;
  b.onclick = action;
  if (presse !== undefined) b.setAttribute('aria-pressed', presse);
  return b;
};
function ajuster() {
  const c = $('consigne'), cadre = $('cadre'), ecran = document.body.classList;
  if ($('jeu').hidden) return;
  c.style.fontSize = '';
  if (ecran.contains('camera') && !ecran.contains('lecture')) return; // simple rappel, à la taille du style
  for (let t = 160; t >= 22; t -= 3) {
    c.style.fontSize = t + 'px';
    if (c.offsetHeight <= cadre.clientHeight && c.scrollWidth <= cadre.clientWidth) break;
  }
}
addEventListener('resize', ajuster);
// La consigne remplit l'écran pendant la lecture ; ensuite, sur le téléphone qui filme, la caméra prend la place.
function annoncer({ numero, bonus, texte, precision }) {
  if ($('jeu').hidden) montrer('jeu');
  document.body.classList.add('lecture');
  viser(false);
  $('jeu').classList.remove('vite');
  $('arreter').hidden = S.role === 'cam';
  $('numero').textContent = bonus ? `Photo ${numero} : bonus, 2 points` : `Photo ${numero}`;
  $('numero').classList.toggle('bonus', !!bonus);
  $('consigne').children[0].textContent = texte;
  $('consigne').children[1].textContent = precision;
  $('compte').textContent = '';
  ajuster();
}
function compter(secs, actif = () => true) {
  document.body.classList.remove('lecture');
  ajuster();
  return decompter(secs, n => {
    if (!actif()) return;
    $('compte').textContent = n || '';
    viser(n <= 3);
    $('jeu').classList.toggle('vite', n > 0 && n <= 3);
  });
}

/* ---------- Son, voix, écran allumé ---------- */
let audio, phrase;
function note(freq, duree, volume = .4) {
  if (!audio) return;
  const o = audio.createOscillator(), g = audio.createGain();
  o.type = 'square';
  o.frequency.value = freq;
  g.gain.setValueAtTime(volume, audio.currentTime);
  g.gain.exponentialRampToValueAtTime(.001, audio.currentTime + duree);
  o.connect(g).connect(audio.destination);
  o.start();
  o.stop(audio.currentTime + duree);
}
function parler(texte) {
  return new Promise(ok => {
    setTimeout(ok, 1500 + texte.length * 90); // certains téléphones ne signalent jamais la fin de la lecture
    if (!window.speechSynthesis) return;
    phrase = new SpeechSynthesisUtterance(texte);
    phrase.lang = 'fr-FR';
    phrase.onend = ok;
    speechSynthesis.cancel();
    speechSynthesis.speak(phrase);
  });
}
// Les barres du navigateur mangent la moitié d'un téléphone couché. À appeler pendant un toucher, sinon le navigateur refuse.
const tactile = matchMedia('(pointer:coarse)').matches;
const pleinEcran = () => { if (tactile && !document.fullscreenElement) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {}); };
document.addEventListener('fullscreenchange', () => { $('agrandir').hidden = !!document.fullscreenElement; });
const veille = () => navigator.wakeLock?.request('screen').catch(() => {});
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !S.actif) return;
  veille();
  audio?.resume();
  if (document.body.classList.contains('camera')) reveiller().catch(() => {});
});

function decompter(secs, afficher) {
  return new Promise(ok => {
    const fin = performance.now() + secs * 1000;
    let vu;
    const tic = () => {
      const n = Math.max(0, Math.ceil((fin - performance.now()) / 1000));
      if (n === vu) return;
      vu = n;
      afficher(n);
      if (n) return note(n <= 3 ? 880 : 440, n <= 3 ? .2 : .06);
      clearInterval(minuteur);
      ok();
    };
    const minuteur = setInterval(tic, 40);
    tic();
  });
}

/* ---------- Caméra ---------- */
// Dernières secondes : plus rien devant l'image, sauf un petit chiffre, jusqu'à la photo.
const viser = oui => document.body.classList.toggle('vise', oui);
let flux, face, appel = 0;
async function camera(sens = face) {
  const moi = ++appel;
  face = sens;
  flux?.getTracks().forEach(t => t.stop());
  flux = null;
  try {
    const f = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: sens }, width: { ideal: 2560 }, height: { ideal: 1440 } } });
    if (moi !== appel) { f.getTracks().forEach(t => t.stop()); return true; } // un appel plus récent a pris la main
    flux = f;
    video.srcObject = flux;
    video.classList.toggle('miroir', sens === 'user');
    await video.play();
    return true;
  } catch (e) {
    if (moi !== appel) return true;
    avis(e.name === 'NotAllowedError'
      ? "Caméra refusée. Touchez l'icône à gauche de l'adresse du site, autorisez la caméra, puis rechargez la page."
      : "Caméra inaccessible. Fermez les autres applications qui l'utilisent, ouvrez cette page dans Chrome, puis rechargez-la.");
    return false;
  }
}
// Une caméra « allumée » peut rester figée (écran éteint, autre appli) : seule une nouvelle image prouve qu'elle filme.
const imageNeuve = () => new Promise(ok => {
  if (!video.requestVideoFrameCallback) return ok(true);
  video.requestVideoFrameCallback(() => ok(true));
  setTimeout(ok, 1500, false);
});
let reveil = null;
const reveiller = () => reveil ??= (async () => {
  if (flux?.getVideoTracks()[0].readyState === 'live' && !video.paused && await imageNeuve()) return;
  if (!await camera() || !await imageNeuve()) throw new Error('caméra');
})().finally(() => { reveil = null; });
function jpeg(source, largeur, hauteur, qualite) {
  const c = document.createElement('canvas');
  c.width = largeur;
  c.height = hauteur;
  c.getContext('2d').drawImage(source, 0, 0, largeur, hauteur);
  return new Promise(ok => c.toBlob(ok, 'image/jpeg', qualite));
}
// Petite version, assez légère pour s'afficher tout de suite sur l'autre téléphone.
async function reduire(image) {
  const b = await createImageBitmap(image);
  return (await jpeg(b, 640, Math.round(640 * b.height / b.width), .6)).arrayBuffer();
}
async function declencher() {
  await reveiller();
  const image = await jpeg(video, video.videoWidth, video.videoHeight, .9);
  if (!image) throw new Error('caméra');
  eclair();
  return image;
}
function eclair() {
  note(1500, .05); setTimeout(() => note(900, .08), 90);
  const f = $('flash');
  f.classList.remove('on');
  void f.offsetWidth; // relance l'animation
  f.classList.add('on');
}
let urlRevue;
function exposer(image, titre = '', detail = '') {
  const [img, legende] = $('revue').children;
  URL.revokeObjectURL(urlRevue);
  img.src = urlRevue = URL.createObjectURL(image);
  img.alt = titre;
  legende.children[0].textContent = titre;
  legende.children[1].textContent = detail;
}
// La photo prise reste 3 s à l'écran ; la photo surprise part pendant que tout le monde la regarde.
async function revoir(image, surprise) {
  const r = $('revue');
  if (image) { exposer(image); r.onclick = null; r.show(); }
  await wait(1500);
  let prise = false;
  if (surprise) try { await garder(surprise, await declencher()); prise = true; } catch {}
  await wait(1500);
  if (image) r.close();
  return prise;
}

/* ---------- Liaison entre les deux téléphones ---------- */
let pair, lien, entendu = 0, essai = 0, relie = false;
const attentes = new Map();
const envoyer = m => { if (lien?.open) lien.send(m); };

function etat(oui) {
  if (relie === oui) return;
  relie = oui;
  if (S.role === 'cam') {
    $('jumelage').hidden = oui;
    $('camTexte').hidden = !oui;
    $('camTexte').textContent = 'Relié. Cadrez tout le groupe.';
    if (document.body.classList.contains('lecture')) montrer('cam');
  } else if (S.phase === 'pret') pret();
}
function couper() {
  const ancien = lien;
  lien = null;
  demandee = null;
  ancien?.close();
  etat(false);
}
function brancher(c) {
  // Chaque morceau reçu compte : une photo lente à arriver ne doit pas passer pour une coupure.
  c.on('open', () => c.dataChannel.addEventListener('message', () => { if (c === lien) entendu = Date.now(); }));
  c.on('data', m => {
    if (c !== lien || !m) return;
    entendu = Date.now();
    etat(true);
    if (S.role === 'cam') recevoirCam(m); else recevoirJeu(m);
  });
  c.on('close', () => { if (c === lien) couper(); });
  c.on('error', () => { if (c === lien) couper(); });
}
function ouvrirPair(id) {
  pair = id ? new Peer(id) : new Peer();
  pair.on('error', e => console.warn('liaison :', e.type));
  if (S.role !== 'cam') return;
  pair.on('open', () => { $('etatCam').textContent = "Visez ce code avec l'appareil photo de l'autre téléphone."; });
  pair.on('connection', c => {
    if (lien) return void c.on('open', () => c.close()); // une seule télécommande à la fois
    lien = c;
    entendu = Date.now();
    brancher(c);
  });
}
// Une fois par 2 s : rouvre ce qui est tombé et vérifie que l'autre téléphone répond.
function entretenir() {
  if (!pair || pair.destroyed) return ouvrirPair(S.role === 'cam' ? S.monId : null);
  if (pair.disconnected) { try { pair.reconnect(); } catch {} }
  if (lien && Date.now() - Math.max(entendu, essai) > 12000) couper();
  if (S.role === 'cam') return;
  if (lien) { rapatrier(); return envoyer({ t: 'ping' }); }
  if (!pair.open) return;
  essai = Date.now();
  lien = pair.connect(S.camId, { reliable: true });
  if (lien) { lien.on('open', () => envoyer({ t: 'ping' })); brancher(lien); }
}

addEventListener('pagehide', () => lien?.close());

let passage = 0;
async function recevoirCam(m) {
  if (m.t === 'ping') return envoyer({ t: 'pong' });
  if (!/^[\w-]{1,40}$/.test(m.cle)) return;
  if (m.t === 'demande') return envoyer({ t: 'photo', cle: m.cle, image: await (await photo(m.cle))?.arrayBuffer() ?? null });
  if (m.t !== 'lire' && m.t !== 'tour') return;
  const moi = ++passage;
  annoncer(m);
  reveiller().catch(() => {}); // laisse la lecture et le compte à rebours pour relancer une caméra figée
  if (m.t === 'lire') return;
  await compter(Math.min(60, Number(m.secs) || 10), () => moi === passage);
  if (moi !== passage) return;
  try {
    const image = await declencher();
    await garder(m.cle, image);
    envoyer({ t: 'prise', cle: m.cle, apercu: await reduire(image).catch(() => null) });
    const surprise = m.surprise && m.cle + 's';
    const seconde = await revoir(image, surprise);
    if (surprise) envoyer({ t: seconde ? 'prise' : 'rate', cle: surprise });
  } catch { envoyer({ t: 'rate', cle: m.cle }); }
  if (moi === passage) montrer('cam');
}
async function recevoirJeu(m) {
  if (m.t === 'prise' || m.t === 'rate') return attentes.get(m.cle)?.(m.t === 'prise' && m);
  if (m.t !== 'photo') return;
  if (m.image) await garder(m.cle, new Blob([m.image], { type: 'image/jpeg' }));
  else {
    for (const t of S.tours) if (t.cle === m.cle) t.perdue = true; else if (t.cle + 's' === m.cle) t.seconde = false;
    sauve();
  }
  demandee = null;
  if (S.phase === 'points') tirage();
  if (S.phase === 'fin') album($('albumFin'), S.partie);
  rapatrier();
}
// L'appareil garde chaque photo ; ce téléphone les lui redemande une à une, hors série, jusqu'à les avoir toutes.
let demandee = null;
async function manquantes() {
  if (S.role === 'solo') return [];
  const ici = await cles();
  return [...S.tours.filter(t => t.fait && !t.perdue).map(t => t.cle), ...S.tours.filter(t => t.seconde).map(t => t.cle + 's')].filter(cle => !ici.includes(cle));
}
async function rapatrier() {
  const [cle] = await manquantes();
  if (!cle || enSerie || demandee || !relie) return;
  demandee = cle;
  envoyer({ t: 'demande', cle });
}
const arrivee = (cle, secs) => new Promise(ok => { attentes.set(cle, ok); setTimeout(ok, secs * 1000, false); });

/* ---------- Déroulement ---------- */
async function demarrer(role) {
  pleinEcran();
  S.role = role;
  S.actif = true;
  audio ??= new (window.AudioContext || window.webkitAudioContext)();
  audio.resume();
  veille();
  navigator.storage?.persist?.();
  if (role === 'cam') {
    S.monId ??= 'clicclac-' + [...crypto.getRandomValues(new Uint8Array(8))].map(o => o.toString(16).padStart(2, '0')).join('');
    sauve();
    montrer('cam');
    const url = location.origin + location.pathname + '#tel=' + S.monId;
    const q = qrcode(0, 'M');
    q.addData(url);
    q.make();
    $('qr').innerHTML = q.createSvgTag({ scalable: true });
    $('envoyerLien').hidden = !navigator.share;
    $('envoyerLien').onclick = () => navigator.share({ url }).catch(() => {});
    await camera('environment');
  }
  if (role === 'solo') await camera('user');
  if (role !== 'solo') { entretenir(); setInterval(entretenir, 2000); }
  if (role !== 'cam') aller(S.phase);
}
function neuve() {
  const d = new Date();
  S.partie = new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19).replace(/[T:]/g, '-');
  S.tours = [];
  S.phase = 'joueurs';
}
function aller(phase) {
  S.phase = phase;
  sauve();
  ({ joueurs, pret, points, bilan, fin: bilan })[phase]();
}

function joueurs() {
  if ($('joueurs').hidden) montrer('joueurs');
  $('liste').replaceChildren(...S.joueurs.map(nom => {
    const li = document.createElement('li');
    const b = bouton(nom + ' ×', () => { S.joueurs = S.joueurs.filter(j => j !== nom); aller('joueurs'); });
    b.setAttribute('aria-label', 'Retirer ' + nom);
    li.append(b);
    return li;
  }));
  $('temps').replaceChildren(...[5, 10, 15, 20].map(s => bouton(s + ' s', () => { S.secs = s; aller('joueurs'); }, S.secs === s)));
  $('compteJoueurs').textContent = S.joueurs.length ? `${S.joueurs.length} joueur${S.joueurs.length > 1 ? 's' : ''}. Touchez un prénom pour le retirer.` : 'Dites les prénoms à la suite, ou écrivez-les séparés par des virgules.';
  $('valider').disabled = S.joueurs.length < 2;
  $('valider').textContent = S.joueurs.length < 2 ? 'Ajoutez au moins 2 joueurs' : "C'est bon";
}
function ajouter(texte, separateur) {
  const doubles = [];
  for (const mot of texte.split(separateur)) {
    const nom = mot.trim().slice(0, 16);
    if (!nom || nom.toLowerCase() === 'et') continue;
    if (S.joueurs.some(j => j.toLowerCase() === nom.toLowerCase())) doubles.push(nom);
    else S.joueurs.push(nom[0].toUpperCase() + nom.slice(1));
  }
  aller('joueurs');
  if (doubles.length) avis(`Déjà dans la liste : ${doubles.join(', ')}. Pour deux personnes du même prénom, ajoutez une initiale au clavier.`);
}
function ecrire() {
  const texte = $('prenom').value;
  $('prenom').value = '';
  if (texte.trim()) ajouter(texte, /[,;.\n]+|\s+et\s+/i);
}

let dictee = null;
function dicter(oui) {
  $('dicter').setAttribute('aria-pressed', oui);
  $('dicter').textContent = oui ? "J'écoute… Touchez pour arrêter" : 'Dicter tous les prénoms';
  const ancienne = dictee;
  dictee = null;
  ancienne?.stop();
  if (!oui) return;
  const Reco = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Reco) { dicter(false); return avis('Dictée indisponible ici. Touchez le champ, puis le micro de votre clavier.'); }
  const r = dictee = new Reco();
  r.lang = 'fr-FR';
  r.onresult = e => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) ajouter(e.results[i][0].transcript, /[\s,;.]+/); };
  r.onerror = e => {
    if (e.error === 'no-speech' || e.error === 'aborted' || dictee !== r) return;
    dicter(false);
    avis('Dictée impossible. Autorisez le micro, ou touchez le champ puis le micro de votre clavier.');
  };
  // Chrome s'arrête à chaque silence : on relance tant que le bouton est actif.
  r.onend = () => { if (dictee === r) setTimeout(() => { if (dictee === r) r.start(); }, 250); };
  r.start();
}

function pret() {
  if (enSerie) return;
  montrer('pret');
  const reste = S.tours.filter(t => !t.fait).length;
  const solo = S.role === 'solo';
  $('pretTitre').textContent = solo || relie ? 'Tout le monde en place\u00a0?' : 'Connexion…';
  $('pretTexte').textContent = !solo && !relie
    ? "Je cherche le téléphone qui prend les photos. Il doit être allumé, sur la page du jeu et sur le même Wi-Fi."
    : `${reste || SERIE} photo${(reste || SERIE) > 1 ? 's' : ''} à la suite, sans toucher au téléphone. Montez le son.`;
  $('lancer').textContent = reste ? 'Reprendre la série' : 'Lancer la série';
  $('lancer').disabled = !solo && !relie;
  document.querySelector('#pret .retourner').hidden = !solo;
  if (solo) reveiller().catch(() => {});
}

// Selon les options : une photo bonus par série, et parfois une photo surprise. Les défis « {joueur} » visent quelqu'un au hasard.
function preparer() {
  const debut = S.tours.length, bonus = S.options.bonus ? Math.floor(Math.random() * SERIE) : -1;
  const surprise = S.options.surprise && Math.random() < .7 ? Math.floor(Math.random() * SERIE) : -1;
  return tirer(S.vus, SERIE).map((n, i) => ({
    cle: `${S.partie}-${String(debut + i + 1).padStart(2, '0')}`, n, fait: false, compte: false, gagnants: [],
    qui: S.joueurs[Math.floor(Math.random() * S.joueurs.length)], bonus: i === bonus, surprise: i === surprise,
  }));
}
let enSerie = false, stop = false;
async function serie() {
  if (enSerie) return;
  pleinEcran(); // si on en est sorti entre-temps
  enSerie = true;
  stop = false;
  if (S.tours.every(t => t.fait)) {
    S.tours.push(...preparer());
    sauve();
  }
  $('arreter').disabled = false;
  let echec = false;
  const aFaire = S.tours.filter(t => !t.fait);
  for (const t of aFaire) {
    if (S.role !== 'solo' && !relie) { echec = true; break; }
    const solo = S.role === 'solo', { secs, texte, precision } = lire(t);
    const m = { cle: t.cle, numero: S.tours.indexOf(t) + 1, secs, texte, precision, bonus: t.bonus, surprise: t.surprise };
    annoncer(m);
    envoyer({ ...m, t: 'lire' });
    if (solo) reveiller().catch(() => {});
    await parler(`${t.bonus ? 'Photo bonus, deux points ! ' : ''}${texte}. ${precision}`);
    const prise = solo ? null : arrivee(t.cle, secs + 15);
    envoyer({ ...m, t: 'tour' });
    await compter(secs);
    let image;
    if (solo) {
      try { image = await declencher(); await garder(t.cle, image); } catch { echec = true; }
    } else {
      eclair();
      const recue = await prise;
      attentes.delete(t.cle);
      echec = !recue;
      image = recue.apercu && new Blob([recue.apercu], { type: 'image/jpeg' });
    }
    if (echec) break;
    t.fait = true;
    sauve();
    const seconde = t.surprise && !solo && arrivee(t.cle + 's', 8);
    const surprise = await revoir(image, t.surprise && solo && t.cle + 's');
    t.seconde = surprise || !!await seconde;
    sauve();
    if (stop) break;
  }
  enSerie = false;
  if (echec) {
    aller('pret');
    return avis(S.role === 'solo'
      ? "La caméra s'est bloquée. Fermez les autres applications qui l'utilisent, puis reprenez la série."
      : "La photo n'a pas été prise. Vérifiez le téléphone qui prend les photos, puis reprenez la série.");
  }
  S.tours = S.tours.filter(t => t.fait);
  aller('points');
  if (S.role !== 'solo') rapatrier();
}

let urls = [];
const adresse = image => { const u = URL.createObjectURL(image); urls.push(u); return u; };
const oublier = () => { urls.forEach(URL.revokeObjectURL); urls = []; };

async function points() {
  const i = S.tours.findIndex(t => !t.compte);
  if (i < 0) return aller('bilan');
  const t = S.tours[i], { texte, precision } = lire(t);
  montrer('points');
  $('pointsNumero').textContent = `Photo ${i + 1} sur ${S.tours.length}`;
  $('legende').textContent = texte;
  $('regle').textContent = precision;
  $('valeur').textContent = t.bonus ? 'Bonus : 2 points chacun' : '1 point chacun';
  $('gagnants').replaceChildren(...S.joueurs.map(nom => {
    const b = bouton(nom, () => {
      t.gagnants = t.gagnants.includes(nom) ? t.gagnants.filter(g => g !== nom) : [...t.gagnants, nom];
      b.setAttribute('aria-pressed', t.gagnants.includes(nom));
      sauve();
    }, t.gagnants.includes(nom));
    b.classList.toggle('long', nom.length > 9);
    return b;
  }));
  $('suivante').textContent = i + 1 < S.tours.length ? 'Enregistrer, photo suivante' : 'Enregistrer, voir les points';
  $('suivante').onclick = () => { t.compte = true; aller('points'); };
  $('precedente').hidden = i === 0;
  $('precedente').onclick = () => { S.tours[i - 1].compte = false; aller('points'); };
  $('tirage').alt = 'Photo : ' + texte;
  tirage();
}
async function tirage() {
  const t = S.tours.find(x => !x.compte);
  const image = t && await photo(t.cle);
  if (!t || S.phase !== 'points' || t !== S.tours.find(x => !x.compte)) return; // on a changé de photo entre-temps
  oublier();
  $('tirage').hidden = !image;
  if (image) $('tirage').src = adresse(image); else $('tirage').removeAttribute('src');
  $('attente').hidden = !!image;
  $('attente').textContent = S.role === 'solo' || t.perdue ? 'Photo introuvable.' : "La photo arrive de l'autre téléphone. Gardez-le allumé, sur la page du jeu.";
}

function bilan() {
  const fini = S.phase === 'fin';
  montrer('bilan');
  $('bilanTitre').textContent = fini ? 'Résultat final' : `Points après ${S.tours.length} photo${S.tours.length > 1 ? 's' : ''}`;
  const rangs = classer(S.joueurs, S.tours);
  $('classement').replaceChildren(...rangs.map(j => {
    const li = document.createElement('li');
    li.className = j.rang === 1 && j.points ? 'premier' : '';
    for (const x of [j.rang, j.nom, j.points]) { const s = document.createElement('span'); s.textContent = x; li.append(s); }
    li.lastChild.setAttribute('aria-label', j.points + ' points');
    return li;
  }));
  $('bilanSuite').hidden = fini;
  $('bilanFin').hidden = $('albumFin').hidden = !fini;
  $('diaporama').hidden = !fini;
  $('champion').hidden = !fini || !rangs[0]?.points;
  if (!fini) return;
  if (rangs[0]?.points) sacrer(rangs.filter(j => j.rang === 1));
  album($('albumFin'), S.partie);
}

function sacrer(premiers) {
  const titre = premiers.length > 1 ? 'Égalité au sommet' : 'Le titre de champion revient à';
  const noms = new Intl.ListFormat('fr').format(premiers.map(j => j.nom));
  const [p, strong, span] = $('champion').children;
  p.textContent = titre;
  strong.textContent = noms;
  span.textContent = `${premiers[0].points} point${premiers[0].points > 1 ? 's' : ''}`;
  $('confettis').replaceChildren(...Array.from({ length: 60 }, (_, i) => {
    const c = document.createElement('i');
    c.style.cssText = `left:${Math.random() * 100}%;animation-delay:${Math.random() * 2}s;background:${['#d92a17', '#17130e', '#fff9e8'][i % 3]}`;
    return c;
  }));
  setTimeout(() => $('confettis').replaceChildren(), 6000);
  [523, 659, 784, 1047].forEach((f, i) => setTimeout(note, i * 140, f, .3));
  setTimeout(parler, 800, premiers.length > 1 ? `${titre} : ${noms} !` : `${titre} ${noms} !`);
}

let defile = 0;
async function diaporama() {
  const r = $('revue'), moi = ++defile;
  r.onclose = () => { defile++; r.onclose = null; };
  r.onclick = () => r.close();
  for (const t of S.tours) for (const surprise of [false, true]) {
    const image = await photo(t.cle + (surprise ? 's' : ''));
    if (moi !== defile) return;
    if (!image) continue;
    const gagnants = t.gagnants.length ? `${new Intl.ListFormat('fr').format(t.gagnants)} : ${valeur(t)} point${t.bonus ? 's' : ''}` : 'Personne ne marque';
    exposer(image, surprise ? 'Photo surprise !' : lire(t).texte, surprise ? '' : gagnants);
    if (!r.open) r.showModal();
    await wait(4000);
    if (moi !== defile) return;
  }
  if (r.open) r.close(); else avis('Aucune photo à montrer sur ce téléphone.');
}

async function album(boite, debut) {
  const fichiers = [];
  for (const cle of await cles()) {
    if (!cle.startsWith(debut)) continue;
    fichiers.push(new File([await photo(cle)], `clic-clac-${cle}.jpg`, { type: 'image/jpeg' }));
  }
  oublier();
  const grille = document.createElement('div');
  grille.className = 'photos';
  grille.append(...fichiers.map((f, i) => {
    const a = document.createElement('a'), img = document.createElement('img');
    a.href = img.src = adresse(f);
    a.target = '_blank';
    img.alt = `Photo ${i + 1}`;
    a.append(img);
    return a;
  }));
  const actions = document.createElement('div');
  actions.className = 'actions';
  // Chrome refuse de partager plus de 10 fichiers à la fois.
  for (let i = 0; i < fichiers.length && navigator.canShare?.({ files: [fichiers[0]] }); i += 10) {
    const lot = fichiers.slice(i, i + 10);
    actions.append(bouton(fichiers.length > 10 ? `Partager les photos ${i + 1} à ${i + lot.length}` : 'Partager les photos', () =>
      navigator.share({ files: lot }).catch(e => { if (e.name !== 'AbortError') avis('Partage impossible ici. Utilisez « Enregistrer ».'); })));
  }
  if (fichiers.length) actions.append(bouton('Enregistrer sur ce téléphone', async () => {
    for (const f of fichiers) {
      const a = document.createElement('a');
      a.href = adresse(f);
      a.download = f.name;
      a.click();
      await wait(400);
    }
    avis('Photos envoyées dans les téléchargements. Si Chrome le demande, autorisez plusieurs fichiers.');
  }));
  const reste = boite === $('albumFin') ? (await manquantes()).length : 0;
  const note = document.createElement('p');
  note.setAttribute('role', 'status');
  if (reste) note.textContent = `Encore ${reste} photo${reste > 1 ? 's' : ''} à recevoir : gardez l'autre téléphone allumé, sur la page du jeu.`;
  boite.replaceChildren(note, grille, actions);
}

/* ---------- Boutons ---------- */
$('roleCam').onclick = () => demarrer('cam');
$('roleSolo').onclick = () => { neuve(); demarrer('solo'); };
$('rejoindre').onclick = () => { S.camId = invite; neuve(); demarrer('jeu'); };
$('reprendre').onclick = () => { if (invite) S.camId = invite; demarrer(invite ? 'jeu' : S.role); };
$('ajout').onsubmit = e => { e.preventDefault(); ecrire(); };
for (const c of document.querySelectorAll('#options input')) {
  c.checked = S.options[c.name];
  c.onchange = () => { S.options[c.name] = c.checked; sauve(); };
}
$('dicter').onclick = () => dicter(!dictee);
$('valider').onclick = () => { dicter(false); ecrire(); aller('pret'); };
$('lancer').onclick = serie;
$('modifier').onclick = $('retard').onclick = () => aller('joueurs');
$('arreter').onclick = () => { stop = true; $('arreter').disabled = true; };
$('encore').onclick = () => aller('pret');
$('agrandir').onclick = pleinEcran;
$('diaporama').onclick = () => { pleinEcran(); diaporama(); };
$('terminer').onclick = () => aller('fin');
$('nouvelle').onclick = () => { neuve(); aller('joueurs'); };
$('ouvrirAlbum').onclick = () => { montrer('album'); album($('albumTout'), ''); };
$('effacer').onclick = async () => {
  if (!confirm('Effacer définitivement toutes les photos gardées dans ce téléphone ?')) return;
  secours.clear();
  await stock('readwrite', s => s.clear()).catch(() => {});
  location.href = location.pathname;
};
for (const b of document.querySelectorAll('.retourner')) b.onclick = () => camera(face === 'user' ? 'environment' : 'user');
for (const b of document.querySelectorAll('.quitter')) b.onclick = () => { location.hash ? (history.replaceState(null, '', location.pathname), location.reload()) : location.reload(); };

/* ---------- Accueil ---------- */
S.actif = false;
$('astuce').hidden = !tactile || document.fullscreenEnabled || matchMedia('(display-mode:standalone),(display-mode:fullscreen)').matches;
const invite = location.hash.match(/^#tel=([\w-]{8,60})$/)?.[1];
addEventListener('hashchange', () => location.reload());
const enCours = S.role && S.role !== 'cam' && S.phase !== 'fin' && S.tours.length > 0;
$('reprendre').hidden = !enCours;
$('rejoindre').hidden = !invite;
$('roleCam').hidden = $('roleSolo').hidden = !!invite;
if (enCours) $('rejoindre').textContent = 'Nouvelle partie';
if (invite) $('pitch').textContent = "Ce téléphone annonce les consignes et compte les points. L'autre prend les photos.";
if (invite && enCours) $('rejoindre').classList.add('leger');
cles().then(c => { $('ouvrirAlbum').hidden = !c.length; $('ouvrirAlbum').textContent = `Photos de ce téléphone (${c.length})`; });
