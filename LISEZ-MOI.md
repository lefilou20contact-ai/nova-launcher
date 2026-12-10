# Livraison : catalogue dynamique NOVA

Deux façons d'appliquer (choisir une seule) :

1. **Patch Git (recommandé)** — depuis une copie à jour de `main` :
   `git checkout -b feat/catalogue-dynamique && git am nova-catalogue-dynamique.patch && git push -u origin feat/catalogue-dynamique`
   puis ouvrir la Pull Request vers `main` (aucune compilation locale : la CI s'en charge).
2. **Fichiers complets** — copier le contenu de ce dossier à la racine du dépôt (mêmes chemins),
   puis supprimer les fichiers listés dans `FICHIERS_A_SUPPRIMER.txt`.

Aucun fichier de dépendances (package.json dépendances, Cargo.toml, lockfiles) n'est modifié.
