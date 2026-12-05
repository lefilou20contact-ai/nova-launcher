# Pack d'améliorations NOVA — raccordement des dépôts GitHub

Ce pack complète le dépôt `lefilou20contact-ai/nova-launcher` actuellement consulté.
Il ajoute un composant Svelte qui utilise le module existant `src/lib/manifestRegistry.ts`.

## Installation

1. Fais une copie de sauvegarde de ton dossier `nova-launcher`.
2. Décompresse ce ZIP dans la racine du projet, en conservant les dossiers.
3. Vérifie que le dépôt contient déjà `src/lib/manifestRegistry.ts`. Ce module est présent dans la version du dépôt consultée le 5 décembre 2026.
4. Dans `src/App.svelte`, ajoute en haut du fichier :

   `import NovaSourcesPanel from './lib/NovaSourcesPanel.svelte';`

5. Dans le bloc `<main>`, ajoute `<NovaSourcesPanel />` à l'endroit où tu veux afficher les projets connectés, par exemple juste après le `<header>`.

6. Lance les vérifications :

   ```bash
   npm install
   npm run check
   npm run build
   ```

## Ce que ce pack ajoute

- Lecture des manifests GitHub via le module `manifestRegistry.ts` déjà présent.
- Affichage de Plume Launcher dans la section Bibliothèque si son manifeste est valide et si une release existe.
- Affichage d'Astra Echos dans une section Administration distincte si son manifeste est marqué `visibility: "admin"`.
- Affichage de la dernière version, du lien de release et des fichiers publiés.
- Bouton d'actualisation et messages d'état.

## Limites à connaître

- Ce composant affiche les assets GitHub mais ne les installe pas automatiquement.
- L'installation actuelle du backend NOVA prend en charge les archives ZIP, pas les paquets `.deb` ou `.AppImage`.
- La section Administration est un filtre d'affichage, pas une authentification sécurisée. Toute personne pouvant modifier le client peut contourner ce filtre.
- Le nombre d'utilisateurs actuellement connectés n'est pas fourni par GitHub Releases et n'est pas implémenté.
- Le composant n'a pas été compilé dans cet environnement. Il faut donc exécuter `npm run check` et `npm run build` sur le projet avant de considérer l'amélioration comme validée.

Ne remplace pas `src/App.svelte` par un fichier de ce pack : il est conçu pour être ajouté au projet actuel sans écraser ton interface existante.
