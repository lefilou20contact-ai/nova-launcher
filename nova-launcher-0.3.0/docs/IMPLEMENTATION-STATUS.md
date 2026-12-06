# NOVA 0.3.0 — état d'intégration

| Fonction | État dans cette version |
|---|---|
| Bibliothèque locale persistante | Intégrée |
| Icônes des jeux via URL | Intégrées (iconUrl, puis coverUrl en secours) |
| Catalogue HTTPS et installation ZIP | Intégrés |
| Remplacement d'installation avec dossier temporaire | Intégré |
| Dépôts Plume Launcher et Astra Echos | Scan GitHub intégré ; manifestes de secours inclus si `nova-app.json` manque |
| Icônes des projets | Prise en charge du champ `iconUrl` du manifeste |
| Manette par jeu | Réglage par défaut ou lancement Steam Input par AppID |
| Compteur Supabase | Code intégré ; configuration du projet et consentement nécessaires |
| Vérification des mises à jour NOVA | Backend et interface intégrés ; nécessite une release et GitHub Pages |
| Publication du `.deb` | Workflow CI et workflow tag-release intégrés |
| Publication `latest.json` | Workflow Pages intégré |
| Installation automatique du `.deb` | Non incluse : le gestionnaire de paquets Linux garde la main |
| Progression des téléchargements | Non incluse |
| Authentification administration | Non incluse |
| NOVA AI | Reportée |

## Contrôles nécessaires avant publication

1. Configurer GitHub Pages avec la source GitHub Actions.
2. Configurer Supabase et exécuter `supabase/nova-presence.sql` si le compteur est souhaité.
3. Vérifier que les manifestes distants de Plume Launcher et Astra Echos définissent bien leur visibilité et leur `iconUrl`.
4. Lancer le workflow CI sur `main`.
5. Tester une release avec un tag `vX.Y.Z` et vérifier le paquet `.deb` ainsi que `latest.json`.
