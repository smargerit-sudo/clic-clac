# Clic-Clac 📸

**Le jeu de photos en groupe, gratuit, sans appli ni compte.** Une consigne, quelques secondes pour réagir, et la photo part toute seule.

### ▶ [Jouer maintenant : clic-clac.pages.dev](https://clic-clac.pages.dev)

![Une consigne, l'attribution des points et le classement final](captures/partie.png)

*A free party photo game for two phones, in French. No app, no account: photos stay on your phones.*

## Comment jouer

De 2 à une quinzaine de joueurs, avec deux téléphones sur le même Wi-Fi.

1. **Le téléphone fixe** : ouvrez [le jeu](https://clic-clac.pages.dev), touchez « Ce téléphone prend les photos », puis posez-le face au groupe. Couché, il voit tout le monde. À 15, comptez 4 à 5 mètres de recul.
2. **L'autre téléphone** : scannez le QR code affiché, puis dictez ou écrivez les prénoms.
3. **Lancez la série** : 5 consignes et 5 photos s'enchaînent sans toucher au téléphone. Le téléphone fixe mène tout, voix et décompte compris : montez son volume. L'autre suit. Chaque photo s'affiche 3 secondes avant la suite.
4. **Regardez les photos** et touchez les prénoms de ceux qui ont réussi : 1 point chacun.
5. **Recommencez**, puis terminez la partie pour sacrer le champion, lancer le diaporama et partager les photos.

Un seul téléphone ? Le jeu marche aussi, avec la caméra avant.

Trois options se règlent sur l'écran des joueurs : la photo surprise et les défis avec un prénom, allumés au départ, et la photo bonus à 2 points, à ajouter quand vous voulez.

Le jeu passe en plein écran tout seul. Sur iPhone, ajoutez-le d'abord à l'écran d'accueil avec le bouton Partager.

Jouez dans un endroit dégagé, et ne portez personne sans son accord.

## Vie privée

Les photos passent directement d'un téléphone à l'autre et y restent. Le jeu ne les stocke sur aucun serveur. Le serveur public de [PeerJS](https://peerjs.com) met les deux téléphones en relation ; si la liaison directe est impossible, il peut relayer les échanges, chiffrés. La dictée des prénoms, facultative, utilise le service vocal du navigateur.

## Proposer une consigne

Toutes les consignes sont dans [`consignes.js`](consignes.js), une par ligne :

```js
"Voir rouge : brandir un objet rouge",
"Voyager à dos d'humain|Seuls les passagers marquent.",
```

La partie après `|` est une précision facultative. `{joueur}` est remplacé par un prénom tiré au hasard. Ajoutez votre ligne **à la fin de la liste** en [modifiant le fichier](https://github.com/smargerit-sudo/clic-clac/edit/main/consignes.js), ou [écrivez-la dans un ticket](https://github.com/smargerit-sudo/clic-clac/issues/new). Une bonne consigne se comprend en deux secondes, se juge sur la photo et ne met personne mal à l'aise.

## Pour les développeurs

Du HTML, du CSS et du JavaScript, sans compilation : servez le dossier et ouvrez `index.html`. La caméra exige `localhost` ou HTTPS.

Test d'une partie complète avec deux téléphones simulés (Chrome requis) :

```sh
npm i --no-save playwright-core
node test.mjs
```

## Licence et crédits

[Licence MIT](LICENSE) : utilisez, modifiez et partagez librement, en gardant la mention de licence.

Clic-Clac est un projet indépendant, inspiré des jeux de photos en groupe découverts grâce à une vidéo de [@le_double_jeu](https://www.instagram.com/le_double_jeu/). Il n'est affilié à aucun éditeur ni créateur.

Bibliothèques incluses : [PeerJS](https://github.com/peers/peerjs) 1.5.5 ([licence MIT](LICENCE-peerjs.txt)) et [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 2.0.4 (MIT).
