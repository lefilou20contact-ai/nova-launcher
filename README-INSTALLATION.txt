# NOVA Launcher — paquet d'extension (base de travail)

Ce ZIP est un **paquet d'extension**, pas une copie complète du dépôt. Il ajoute le module TypeScript de lecture/validation des manifestes et la liste des dépôts connus.

## Contenu
- `src/lib/manifestRegistry.ts` : lecture du `nova-app.json`, validation de l'autorisation NOVA, récupération de la dernière release GitHub et de ses assets.
- `config/nova-sources.json` : Plume Launcher et Astra Echos.

## Installation sur la clé USB

Depuis le terminal Linux Mint, en adaptant uniquement le chemin si ta clé n'est pas montée au même endroit :

```bash
cd "/media/alexandre/CLE USB/nova-linux/nova-launcher" &&
unzip -o ~/Téléchargements/nova-upgrade-pack.zip
```

Le ZIP place les fichiers dans `src/lib/` et `config/`.

## Important : état réel
Ce module est une brique prête à intégrer, mais il n'est pas encore appelé par `src/App.svelte`. Il ne modifie donc pas encore l'écran de NOVA à lui seul.
Il ne télécharge ni n'exécute aucun logiciel. Il ne fait que lire les manifestes et les métadonnées publiques des releases.
Le panneau propriétaire sécurisé, la signature Ed25519, l'installation DEB/AppImage et l'intégration IA ne sont pas inclus dans cette étape. Il serait dangereux de simuler une sécurité administrateur avec un simple mot de passe stocké dans le frontend.

## Étape suivante
Importer `scanNovaSources`, charger `config/nova-sources.json`, puis afficher les résultats dans les vues Bibliothèque et Administration. Faire ensuite les tests TypeScript et GitHub Actions avant de remplacer ton projet.
