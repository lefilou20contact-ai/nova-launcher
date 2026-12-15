# NOVA Launcher — version intégrée

Cette archive contient le dépôt NOVA complet avec la livraison du catalogue dynamique intégrée, ainsi que les premières implémentations du mapping de manette et de l'espace d'administration.

## Nouveautés intégrées

- Catalogue dynamique alimenté par `config/nova-sources.json`, les manifestes `nova-app.json` et les releases GitHub.
- Installation et suivi des applications du catalogue, avec `.deb` prioritaire et AppImage de remplacement pour Plume sous Linux.
- Mapping du joystick gauche vers ZQSD, WASD ou flèches, avec diagonales et zone morte.
- Espace d'administration avec Supabase Auth, un rôle `owner`, des rôles `admin` et des fonctions SQL qui contrôlent les droits côté serveur.
- Documentation de configuration dans `docs/ADMINISTRATION.md` et `docs/MANETTE.md`.

## Avant le premier lancement de l'administration

Configure `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` dans les variables du dépôt GitHub. Crée ton compte dans NOVA, puis exécute `supabase/nova-admin.sql` depuis le SQL Editor Supabase après avoir remplacé `TON-ADRESSE-E-MAIL` par ton adresse. Le détail est dans `docs/ADMINISTRATION.md`.

## Compilation

Les compilations desktop restent confiées à GitHub Actions. Aucun build Rust ou Tauri local n'a été exécuté pour préparer cette archive. Les tests Node du catalogue et la cohérence du catalogue ont été exécutés localement ; la vérification Svelte/TypeScript et les tests Rust doivent être confirmés par le workflow GitHub Actions.

## Limites à valider

- Tester le mapping avec une vraie manette et un jeu cible. Le jeu doit rester la fenêtre au premier plan. Le backend Enigo est configuré par défaut pour X11 ; Wayland dépend du compositeur et reste à valider.
- Seul le joystick gauche est mappé ; les boutons et le joystick droit ne sont pas encore configurables.
- Les invitations d'administrateurs en attente ne déclenchent pas de courriel automatique.
- Le workflow GitHub Actions résout les nouvelles dépendances Rust et met à jour le `Cargo.lock` dans l'environnement de build avant les étapes `--locked`.
