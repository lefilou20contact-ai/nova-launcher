# État et limites de NOVA 0.3.0

- NOVA reste une préversion Linux distribuée en `.deb` uniquement.
- Les fichiers de jeu ne sont pas supprimés quand une entrée est retirée de la bibliothèque.
- Le catalogue exécute l'exécutable déclaré dans son manifeste : seules des sources de confiance doivent être utilisées.
- Le compteur de sessions utilise Supabase et un identifiant UUID aléatoire stocké localement. Le partage est opt-in.
- Les réglages de manette sont propres à chaque jeu. Steam Input ne fonctionne que pour les jeux Steam compatibles et installés.
- Les mises à jour sont proposées via un téléchargement `.deb` HTTPS ; NOVA ne contourne pas le gestionnaire de paquets.
- La page Projets dépend des manifestes `nova-app.json` des dépôts distants.
