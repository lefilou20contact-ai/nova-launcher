# NOVA 0.3.0 — état d'intégration

| Fonction | État |
|---|---|
| Bibliothèque locale persistante | Intégrée |
| Icônes des jeux via URL | Intégrées |
| Catalogue HTTPS et installation ZIP | Intégrés pour les jeux empaquetés en ZIP |
| Remplacement d'installation avec dossier temporaire | Intégré |
| Détection des applications NOVA | Intégrée via `config/nova-sources.json` et `nova-app.json` |
| Affichage des releases et assets GitHub | Intégré dans Bibliothèque, Découvrir et Projets NOVA |
| Sélection de l'installateur préféré | Intégrée selon la plateforme et les motifs du manifeste |
| Téléchargement d'applications externes | Ouvre l'asset GitHub dans le navigateur ; installation finale laissée au système |
| Formats Plume Launcher | `.deb` prioritaire et `.AppImage` en solution de remplacement sur Linux |
| Manette par jeu | Réglage par défaut, Steam Input ou mapping natif du joystick gauche vers ZQSD/WASD/flèches ; tests matériels encore à faire |
| Compteur Supabase | Code intégré ; configuration du projet et consentement nécessaires |
| Vérification des mises à jour NOVA | Intégrée pour le paquet Linux `.deb` ; nécessite une release et GitHub Pages |
| Builds GitHub Actions | Linux `.deb`/`.AppImage`, Windows `.exe`/`.msi`, macOS `.dmg` |
| Administration | Supabase Auth + rôles owner/admin et RPC sécurisées ; bootstrap du propriétaire à exécuter dans Supabase |
| Progression des téléchargements | Non implémentée |
| NOVA AI | Reportée |

## Contrôles avant publication

1. Configurer `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`, puis exécuter `supabase/nova-admin.sql` après la création du compte propriétaire. Voir [ADMINISTRATION.md](ADMINISTRATION.md).

2. Activer GitHub Pages avec la source GitHub Actions.
3. Exécuter `supabase/nova-presence.sql` si le compteur de présence est utilisé.
4. Vérifier que les dépôts inscrits dans `config/nova-sources.json` possèdent un manifeste `nova-app.json` valide.
5. Lancer le workflow CI sur `main` et corriger toute erreur remontée.
6. Tester la manette avec une manette physique et le jeu cible ; vérifier le comportement sous X11/Wayland selon la session.
7. Publier un tag `vX.Y.Z` et vérifier les assets des trois systèmes ainsi que `latest.json`.
