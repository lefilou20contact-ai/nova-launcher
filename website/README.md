# Site web NOVA

Site vitrine statique, indépendant de l'interface Svelte/Tauri du launcher.

## Contenu

- `index.html` : page publique (présentation, catalogue initial, téléchargements, aide, état du projet).
- `assets/styles.css` : styles responsive.
- `assets/app.js` : menu mobile, détection indicative du système et année du footer.
- `assets/nova-mark.svg` : icône vectorielle.

## Prévisualisation locale

Depuis ce dossier :

```bash
python3 -m http.server 8000
```

Puis ouvrir `http://localhost:8000`.

## Publication GitHub Pages

Configurer GitHub Pages sur la branche et le dossier qui contiennent le site, ou utiliser un workflow de déploiement dédié.

## Limites actuelles

Le site ne prétend pas proposer un catalogue dynamique, une connexion, un espace administrateur, un compteur d'utilisateurs ou un statut temps réel. Ces fonctions nécessitent un backend et des règles d'accès sécurisées. Les liens de téléchargement ouvrent les GitHub Releases : le site ne suppose pas qu'un paquet existe avant sa publication.
