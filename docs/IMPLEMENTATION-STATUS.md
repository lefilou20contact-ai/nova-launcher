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
| Manette par jeu | Réglage par défaut ou lancement Steam Input par AppID |
| Compteur Supabase | Code intégré ; configuration du projet et consentement nécessaires |
| Vérification des mises à jour NOVA | Intégrée pour le paquet Linux `.deb` ; nécessite une release et GitHub Pages |
| Builds GitHub Actions | Linux `.deb`/`.AppImage`, Windows `.exe`/`.msi`, macOS `.dmg` |
| Authentification administration | Non implémentée |
| Progression des téléchargements | Non implémentée |
| NOVA AI | Reportée |

## Contrôles avant publication

1. Activer GitHub Pages avec la source GitHub Actions.
2. Exécuter `supabase/nova-presence.sql` et renseigner les variables Supabase uniquement si le compteur est utilisé.
3. Vérifier que les dépôts inscrits dans `config/nova-sources.json` possèdent un manifeste `nova-app.json` valide.
4. Lancer le workflow CI sur `main` et corriger toute erreur remontée.
5. Publier un tag `vX.Y.Z` et vérifier les assets des trois systèmes ainsi que `latest.json`.
