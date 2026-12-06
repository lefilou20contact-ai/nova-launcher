NOVA Launcher 0.3.0 — archive complète du projet

1. Décompresse nova-launcher-0.3.0-complet.zip.
2. Ouvre le dossier extrait dans VSCodium.
3. Pour lancer l'aperçu :
   npm ci
   npm run dev

4. Pour vérifier le frontend :
   npm run check

5. Pour construire localement le paquet Linux :
   npm run tauri -- build --bundles deb

Le paquet .deb sera dans :
src-tauri/target/release/bundle/deb/

Compilation conseillée : GitHub Actions, pour éviter de surcharger une petite machine.

Configuration Supabase :
- Copier .env.example vers .env et compléter les variables.
- Exécuter supabase/nova-presence.sql dans le SQL Editor Supabase.
- Pour les releases GitHub Actions, définir les variables de dépôt
  VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY.

Publication :
- Activer GitHub Pages avec la source GitHub Actions.
- Pousser un tag de version au format vX.Y.Z pour lancer release.yml.
- Le workflow construit le .deb, crée la GitHub Release et publie latest.json.

Important :
- Ce projet reste une préversion. Le build Rust/Tauri n'a pas été exécuté dans cet environnement.
- Le mode manette Steam Input utilise steam -applaunch APPID ; il ne garantit pas la compatibilité universelle.
- L'installation du .deb de mise à jour est confirmée par le gestionnaire de paquets Linux, pas installée silencieusement par NOVA.
