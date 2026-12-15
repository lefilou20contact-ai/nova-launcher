# État et limites de NOVA 0.3.0

- NOVA est une préversion desktop construite avec Tauri 2 et Svelte 5.
- Les workflows GitHub Actions prévoient Linux `.deb`/`.AppImage`, Windows `.exe`/`.msi` et macOS `.dmg`. Ils doivent encore passer leur première exécution réelle sur GitHub.
- Les applications externes sont listées dans `config/nova-sources.json`. Plume Launcher est la seule source active pour le moment.
- Le manifeste Plume conserve `.deb` comme installateur Linux prioritaire et `.AppImage` comme solution de remplacement.
- Les fichiers de jeu ne sont pas supprimés quand une entrée est retirée de la bibliothèque.
- Le catalogue de jeux installe des archives ZIP avec un exécutable déclaré ; les installateurs natifs externes ne sont pas décompressés comme des ZIP.
- Le compteur de sessions utilise Supabase et un identifiant UUID aléatoire. Le partage est opt-in et nécessite la configuration Supabase.
- Les réglages de manette sont propres à chaque jeu : mode natif, Steam Input ou mapping du joystick gauche vers ZQSD/WASD/flèches. Le mapping natif doit encore être testé avec une vraie manette et un jeu cible. Le jeu doit rester au premier plan ; sous Linux, l’injection Enigo par défaut cible X11.
- Sous Linux, les mises à jour NOVA sont proposées via un téléchargement `.deb` HTTPS ; le gestionnaire de paquets confirme l'installation.
- L’administration dispose d’un espace distinct, avec authentification Supabase et rôles `owner`/`admin` vérifiés dans des fonctions SQL sécurisées. Le propriétaire doit être initialisé manuellement avec `supabase/nova-admin.sql`.
- Le panneau Téléchargements affiche les transferts suivis par le gestionnaire d’installation ; l’historique reste limité à la session en cours.
- NOVA AI reste reportée.

## Catalogue et installation (état réel)

- Entièrement automatisé et suivi : Linux `.deb` (via `pkexec apt-get`) et `.AppImage`. Le code est couvert par des tests unitaires ; le parcours complet (authentification polkit, lancement d'une vraie application) n'a **pas** été exécuté sur une vraie machine par les auteurs de cette fonctionnalité : à valider sur Debian/Ubuntu avant publication.
- Windows (`.exe`, `.msi`) et macOS (`.dmg`) : l'installateur est téléchargé puis ouvert ; NOVA ne suit pas la suite. Ces chemins sont **non testés**. Plume ne déclare aujourd'hui que Linux dans son `nova-app.json` : aucune version Windows/macOS n'est donc proposée dans NOVA.
- AppImage : nécessite FUSE 2 ; à défaut NOVA lance l'application en mode extraction (plus lent au démarrage).
- Pas de désinstallation depuis NOVA pour le moment.
- L'API GitHub sans jeton est limitée à 60 requêtes/heure/IP : en cas de limite, NOVA affiche le dernier état connu et le dit.
- L'historique des téléchargements ne couvre que la session en cours.

## Manette et administration ajoutées

- Le mapping natif utilise Gilrs pour lire le joystick gauche et Enigo pour envoyer les touches. Les boutons de manette et le joystick droit ne sont pas encore configurables.
- Le compte propriétaire doit être initialisé depuis le SQL Editor Supabase ; la création d’un compte dans l’application ne lui donne pas automatiquement de privilèges.
- Les invitations en attente ne déclenchent pas de courriel automatique dans cette version.
- Les dépendances Rust ajoutées sont résolues dans GitHub Actions avant les étapes `--locked`, car Cargo n’est pas exécuté localement pour préparer le `Cargo.lock`.
