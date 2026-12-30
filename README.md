# Clic-Clac

Jeu de photos en groupe, à deux téléphones : l'un, posé, prend les photos ; l'autre annonce les consignes et compte les points.

- Aucun compte. Les photos passent directement d'un téléphone à l'autre et restent dedans.
- Le serveur public de [PeerJS](https://peerjs.com) sert seulement à mettre les deux téléphones en relation.
- Consignes : `consignes.js`. Test d'une partie complète : `npm i --no-save playwright-core`, puis `node test.mjs`.

Bibliothèques incluses : PeerJS 1.5.5 et qrcode-generator 2.0.4 (MIT).
