# Administration NOVA

L'administration utilise Supabase Auth pour l'identité et des fonctions SQL `SECURITY DEFINER` pour vérifier les rôles côté serveur. Masquer un bouton dans l'interface ne constitue jamais une protection : les RPC refusent elles-mêmes les opérations si le compte n'est pas propriétaire.

## Mise en place

1. Configure `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` dans les variables du dépôt GitHub utilisées par le workflow CI. Seule la clé publique `anon`/`publishable` est autorisée dans l'application. **Ne place jamais `service_role` dans NOVA ou dans GitHub Variables exposées au frontend.**
2. Lance NOVA, ouvre **Administration**, puis crée ton compte avec ton adresse e-mail habituelle. Si Supabase demande une confirmation, confirme l'adresse puis connecte-toi.
3. Dans Supabase → SQL Editor, ouvre `supabase/nova-admin.sql`. Remplace `TON-ADRESSE-E-MAIL` par l'adresse du compte créé à l'étape 2, puis exécute le script.
4. Reviens dans NOVA, déconnecte-toi puis reconnecte-toi. Ton compte doit apparaître avec le rôle `owner`.
5. Depuis l'espace propriétaire, ajoute les adresses des personnes à administrer.

## Comportement des invitations

- Si l'adresse correspond déjà à un compte Supabase Auth, le rôle `admin` est attribué immédiatement.
- Sinon, l'adresse est conservée dans une table d'invitations en attente. La personne devra créer un compte avec exactement cette adresse ; le trigger lui attribuera alors le rôle `admin`.
- Cette version n'envoie pas de courriel d'invitation automatique. Le propriétaire doit communiquer l'adresse et demander à la personne de créer son compte.
- Seul le rôle `owner` peut ajouter ou retirer des administrateurs. Les fonctions SQL empêchent la suppression ou la rétrogradation du propriétaire.

Les tables sont protégées par RLS et n'accordent aucun accès direct à `anon` ou `authenticated`. Les opérations passent par les fonctions RPC qui contrôlent `auth.uid()`.


## Centre de contrôle intégré (0.4.0 en préparation)

Le panneau **Administration** du launcher intègre désormais les outils suivants après vérification du rôle :

- Registre des dépôts GitHub compatibles : ajout, activation/désactivation, catégorie, note et retrait (Plume est protégé).
- Scanner de dépôts : contrôle du dépôt, du manifeste `nova-app.json` et de la dernière release. Le scanner ne lance pas le code du dépôt.
- Laboratoire : les projets marqués `admin`, dont Astra Echos, restent séparés de la bibliothèque publique.
- Statistiques : comptes inscrits, sessions actives sur cinq minutes, administrateurs et projets activés.
- Diagnostics de connectivité GitHub et Supabase.
- Panneaux existants de présence et de mise à jour NOVA.

Le registre Supabase est créé par `supabase/nova-admin-control-center.sql`. Les dépôts sont lus par le catalogue public, tandis que les opérations de modification passent uniquement par les RPC qui contrôlent `auth.uid()` et le rôle `owner` ou `admin`. La visibilité effective d'une application reste également soumise à son manifeste NOVA.
