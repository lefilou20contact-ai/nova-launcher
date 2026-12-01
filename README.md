# NOVA Launcher

Launcher de jeux indépendant, léger et multiplateforme en préparation.

## Démarrage (Linux Mint)

```bash
sudo apt install libgtk-3-dev libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev
npm install
npm run tauri dev
```

Prérequis : Node.js LTS et Rust stable. La première commande installe les bibliothèques système requises par Tauri sur Linux Mint.

## Ce qui est déjà disponible

- Socle Tauri v2 + Svelte + TypeScript
- Interface NOVA responsive
- Ajout et retrait de jeux dans une bibliothèque locale native
- Lancement d'un exécutable local vérifié par Rust

Les installations depuis des sources autorisées et les mises à jour nécessitent encore la définition de leurs catalogues et manifestes de distribution.
