# Architecture de NOVA Launcher 0.3.0

## Principes

- Tauri 2 fournit l'application de bureau et le backend Rust.
- Svelte 5 / TypeScript fournit l'interface.
- La bibliothèque locale est persistée dans `library.json`.
- Les téléchargements de catalogue et les manifestes distants doivent utiliser HTTPS.
- La distribution officielle prévue dans cette version est Linux `.deb` uniquement.

## Modules

- `src/lib/games.ts` : bibliothèque de prévisualisation navigateur.
- `src/lib/manifestRegistry.ts` : lecture et validation des manifestes des dépôts GitHub.
- `src/lib/NovaLibraryProjects.svelte` : projets déclarés pour la bibliothèque, dont Plume Launcher.
- `src/lib/NovaSourcesPanel.svelte` : projets internes/admin, dont Astra Echos.
- `src/lib/presence.ts` et `NovaPresencePanel.svelte` : compteur de sessions actives Supabase, opt-in.
- `NovaUpdateNotice.svelte` et `NovaUpdatePanel.svelte` : contrôle de version et téléchargement du paquet `.deb`.
- `src-tauri/src/main.rs` : bibliothèque native, catalogue, installation ZIP, lancement et réglages manette par jeu.

## Sécurité et limites

- Le registre GitHub n'est pas une authentification.
- Le compteur Supabase utilise des fonctions RPC, avec RLS activée et sans accès direct du client à la table.
- Les identifiants de présence sont des UUID aléatoires de session, sans compte utilisateur.
- Le mode Steam Input lance le jeu par son AppID Steam ; il ne fournit pas un mapping de manette universel.
- NOVA ouvre le téléchargement du `.deb`, mais ne remplace pas automatiquement le gestionnaire de paquets.
