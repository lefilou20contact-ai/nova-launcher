# Architecture de NOVA Launcher

## Principes

- Application de bureau légère : Tauri v2 affiche l'interface et Rust gère le système.
- Interface locale Svelte/TypeScript, sans serveur requis pour la bibliothèque.
- Toute action sur le système de fichiers, les téléchargements et le lancement sera ajoutée côté Rust avec des permissions limitées.

## Modules à venir

1. `library` : données des jeux installés, import manuel et métadonnées.
2. `installer` : téléchargement, reprise, vérification cryptographique et décompression.
3. `runtime` : validation et lancement des exécutables, journal local.
4. `versions` : manifestes, compatibilité et mise à jour atomique.
5. `settings` : thème, accessibilité, préférence de performances et dossiers.

## État du socle

L'interface actuelle enregistre une bibliothèque de démonstration dans le stockage local du WebView. Cette solution permet de valider l'expérience d'ajout ; elle sera remplacée par SQLite côté Rust avant la gestion réelle des installations et du lancement.
