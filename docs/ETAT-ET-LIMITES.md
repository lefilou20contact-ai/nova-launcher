# État et limites de NOVA 0.3.0

- NOVA est une préversion desktop construite avec Tauri 2 et Svelte 5.
- Les workflows GitHub Actions prévoient Linux `.deb`/`.AppImage`, Windows `.exe`/`.msi` et macOS `.dmg`. Ils doivent encore passer leur première exécution réelle sur GitHub.
- Les applications externes sont listées dans `config/nova-sources.json`. Plume Launcher est la seule source active pour le moment.
- Le manifeste Plume conserve `.deb` comme installateur Linux prioritaire et `.AppImage` comme solution de remplacement.
- Les fichiers de jeu ne sont pas supprimés quand une entrée est retirée de la bibliothèque.
- Le catalogue de jeux installe des archives ZIP avec un exécutable déclaré ; les installateurs natifs externes ne sont pas décompressés comme des ZIP.
- Le compteur de sessions utilise Supabase et un identifiant UUID aléatoire. Le partage est opt-in et nécessite la configuration Supabase.
- Les réglages de manette sont propres à chaque jeu. Steam Input ne fonctionne que pour les jeux Steam compatibles et installés.
- Sous Linux, les mises à jour NOVA sont proposées via un téléchargement `.deb` HTTPS ; le gestionnaire de paquets confirme l'installation.
- La zone Projets NOVA est un registre de dépôts, pas un espace d'administration sécurisé.
- Le panneau Téléchargements n'affiche pas encore de progression en direct.
- NOVA AI reste reportée.
