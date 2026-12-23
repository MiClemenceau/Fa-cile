# Fa·cile

Application web autonome pour apprendre à lire à vue les notes en clé de Fa, avec des registres de travail pour la basse/contrebasse et le baryton.

## Fonctionnalités

- Portée en clé de Fa dessinée en SVG, avec lignes supplémentaires et altérations.
- Trois niveaux : lignes et espaces, registre étendu, puis dièses et bémols.
- Nomenclature française partout : do – ré – mi – fa – sol – la – si – do.
- Profils Basse/contrebasse (Mi2–La3) et Baryton (Fa2–Fa4). Les chiffres indiquent uniquement l’octave en notation scientifique, où Do4 est le do central.
- Sessions de 5, 10 ou 20 notes, correction immédiate, indices et écoute synthétisée avec Web Audio.
- Fréquences réelles à partir de Mi2, sans transposition, avec un timbre de grand piano synthétisé, des harmoniques légèrement inharmoniques et un sustain d’environ 1,5 seconde.
- Lecture automatique de chaque nouvelle note après le premier geste qui débloque l’audio, avec réécoute manuelle et messages explicites si le son est bloqué.
- Clavier piano interactif de Mi2 (basse) à Fa4 (baryton), visible dès le début et utilisé pour répondre : la cible et les noms des touches restent masqués avant la réponse, puis la bonne touche, le choix et les noms sont affichés.
- Interface mobile compactée pour garder le bouton de note suivante proche du clavier.
- La sonorité piano est synthétisée avec Web Audio ; aucun sample Bösendorfer n’est inclus.
- Réponses directement sur les touches du piano au clic, au toucher ou avec Tab puis Entrée ; H pour un indice, L pour écouter et Entrée pour continuer.
- Aux niveaux avec altérations, les touches noires répondent aux dièses et bémols ; les enharmonies sont acceptées sur la même touche grâce à la comparaison MIDI.
- Statistiques locales, série quotidienne, précision par note et sessions ciblant les difficultés.
- Guide interactif des lignes, espaces et lignes supplémentaires.
- Interface responsive, sans dépendance ni service externe.

## Lancer l’application

Prérequis : Node.js 22 ou une version récente équivalente.

```bash
npm start
```

Ouvrir ensuite `http://127.0.0.1:5173`. Le serveur écoute uniquement sur la boucle locale. Pour changer le port :

```bash
PORT=8080 npm start
```

Il est aussi possible de servir le dossier avec un serveur statique classique. Les modules JavaScript doivent être servis en HTTP plutôt qu’ouverts via `file://`.

## Vérifications

```bash
npm test
npm run check
```

Les tests couvrent la correspondance des notes sur la portée, les lignes supplémentaires, les hauteurs MIDI et fréquences, les registres, les altérations, la génération des sessions et la série quotidienne.

## Sauvegarde

Les réglages et la progression sont stockés dans le `localStorage` du navigateur, sous la clé `facile.bass-clef.v1`. Aucune donnée n’est envoyée à un serveur. Le bouton de réinitialisation dans les réglages efface cette progression.

## Structure

- `index.html` : structure et navigation.
- `styles.css` : interface responsive.
- `src/music.js` : moteur musical pur et testable.
- `src/clef.js` : dessin vectoriel de la clé de Fa aligné sur la ligne de Fa.
- `src/audio.js` : synthèse piano, fréquences réelles, sustain et gestion des états iOS.
- `src/app.js` : interactions, audio, sessions et persistance.
- `tests/music.test.js` : tests unitaires Node.js.
- `tests/clef.test.js` : vérification du placement de la clé sur les portées.
- `tests/audio.test.js` : vérification des fréquences réelles, du sustain et de la reprise audio.
- `server.mjs` : petit serveur statique local sans dépendance.

## Référence graphique

La géométrie de la clé de Fa reprend [Bass clef.svg](https://commons.wikimedia.org/wiki/File:Bass_clef.svg) de Tlusťa, publié dans le domaine public sur Wikimedia Commons. Ses coordonnées sont mappées sur les lignes de la portée dans `src/clef.js`.
