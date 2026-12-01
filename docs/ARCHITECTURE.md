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

La bibliothèque de l'application Tauri est persistée dans le dossier de données de NOVA (`library.json`) et pilotée par des commandes Rust. Le navigateur conserve un petit mode de prévisualisation local, uniquement pour permettre le développement de l'interface sans lancer Tauri. Le retrait d'un jeu enlève seulement sa référence : NOVA ne supprime jamais les fichiers d'un jeu ajouté manuellement.
