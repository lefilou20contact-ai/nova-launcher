NOVA Launcher 0.3.0 — archive complète du projet

1. Décompresse l’archive et ouvre le dossier racine dans VSCodium.
2. Pour lancer uniquement l’aperçu web (Node.js 22 requis) :
   npm ci
   npm run dev

COMPILATION
La compilation des installateurs est exclusivement réalisée par GitHub Actions.
Ne lance pas cargo build, cargo check ou npm run tauri build sur ton ordinateur.

Pour produire les artefacts de test, pousse les modifications sur main :
- GitHub > Actions > CI > exécution liée au push ;
- les fichiers apparaissent dans les artefacts du workflow après réussite.

Pour publier une version :
- vérifie que package.json, package-lock.json, src-tauri/Cargo.toml,
  src-tauri/Cargo.lock et src-tauri/tauri.conf.json ont la même version ;
- crée un tag vX.Y.Z correspondant ;
- pousse ce tag sur GitHub.

GitHub Actions construit :
- Linux x86_64 : .deb et .AppImage ;
- Windows x64 : .exe (NSIS) et .msi ;
- macOS : .dmg pour Apple Silicon et Intel.

SUPABASE
- Projet NOVA : frhhtqjgkuhukzxswpro.
- Le bot Discord utilise un autre projet : ne pas le modifier.
- Définir VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY dans les variables
  GitHub Actions du dépôt. Ne jamais exposer une clé service_role.
- Exécuter supabase/nova-presence.sql dans le projet NOVA.

PUBLICATION DU SITE
Activer GitHub Pages avec la source GitHub Actions. Le workflow deploy-website.yml
publie le dossier website après modification de ses fichiers.

LIMITES À CONNAÎTRE
- L’installation des applications externes ouvre leurs installateurs/téléchargements ;
  NOVA ne les installe pas silencieusement.
- Sous Linux, la mise à jour intégrée ouvre le téléchargement .deb ; l’installation
  finale est faite par le gestionnaire de paquets.
- Les workflows et les builds doivent être confirmés dans les journaux GitHub Actions.
