# Architecture de NOVA Launcher 0.3.0

## Principes

- Tauri 2 fournit l'application de bureau et le backend Rust.
- Svelte 5 / TypeScript fournit l'interface.
- La bibliothèque locale est persistée dans `library.json`.
- Les téléchargements du catalogue et les manifestes distants doivent utiliser HTTPS.
- GitHub Actions construit Linux `.deb`/`.AppImage`, Windows `.exe`/`.msi` et macOS `.dmg`.
- Les applications de l'écosystème sont déclarées dans `config/nova-sources.json` et doivent publier un `nova-app.json` valide.

## Modules

- `src/lib/games.ts` : bibliothèque de prévisualisation navigateur.
- `src/lib/manifestRegistry.ts` : lecture et validation des manifestes des dépôts GitHub.
- `src/lib/NovaLibraryProjects.svelte` : applications publiées pour la bibliothèque et leurs installateurs.
- `src/lib/NovaSourcesPanel.svelte` : détail des projets et des publications GitHub.
- `src/lib/presence.ts` et `NovaPresencePanel.svelte` : compteur de sessions actives Supabase, opt-in.
- `NovaUpdateNotice.svelte` et `NovaUpdatePanel.svelte` : contrôle de version et téléchargement du paquet `.deb` sous Linux.
- `src-tauri/src/main.rs` : bibliothèque native, catalogue, installation ZIP, lancement, réglages manette et ouverture des liens GitHub.

## Sécurité et limites

- Le registre GitHub n'est pas une authentification.
- Le compteur Supabase utilise des fonctions RPC, avec RLS activée et sans accès direct du client à la table.
- Les identifiants de présence sont des UUID aléatoires de session, sans compte utilisateur.
- Le mode Steam Input lance le jeu par son AppID Steam ; il ne fournit pas un mapping de manette universel.
- NOVA ouvre le téléchargement du `.deb`, mais ne remplace pas automatiquement le gestionnaire de paquets.
- Les installateurs d'applications externes sont téléchargés depuis leurs releases GitHub ; NOVA ne tente pas de décompresser un `.deb`, `.AppImage`, `.exe`, `.msi` ou `.dmg` comme s'il s'agissait d'une archive ZIP.
