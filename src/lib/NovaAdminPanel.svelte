<script lang="ts">
  import { onMount } from 'svelte';
  import NovaAdminTools from './NovaAdminTools.svelte';
  import {
    getAdminRole, inviteNovaAdmin, listNovaAdmins, readAdminSession,
    removeNovaAdmin, signInAdmin, signOutAdmin, signUpAdmin,
    type NovaAdmin, type NovaSession
  } from './admin';

  let session: NovaSession | null = null;
  let role = '';
  let admins: NovaAdmin[] = [];
  let email = '';
  let password = '';
  let inviteEmail = '';
  let busy = false;
  let message = '';
  let error = '';

  onMount(() => { session = readAdminSession(); if (session) void refreshAccess(); });

  async function refreshAccess() {
    if (!session) return;
    busy = true; error = '';
    try {
      role = await getAdminRole(session.access_token) || '';
      if (role === 'owner') admins = await listNovaAdmins(session.access_token);
    } catch (e) { error = String(e); role = ''; }
    finally { busy = false; }
  }

  async function login() {
    busy = true; error = ''; message = '';
    try { session = await signInAdmin(email.trim(), password); password = ''; await refreshAccess(); }
    catch (e) { error = String(e); }
    finally { busy = false; }
  }

  async function register() {
    busy = true; error = ''; message = '';
    try {
      const result = await signUpAdmin(email.trim(), password);
      if ('access_token' in result && result.access_token) {
        session = result as NovaSession; password = ''; await refreshAccess();
      } else {
        message = 'Compte créé. Vérifie ton adresse e-mail si la confirmation est activée, puis connecte-toi.';
      }
    } catch (e) { error = String(e); }
    finally { busy = false; }
  }

  async function addAdmin() {
    if (!session || !inviteEmail.trim()) return;
    busy = true; error = ''; message = '';
    try {
      message = await inviteNovaAdmin(session.access_token, inviteEmail.trim());
      inviteEmail = ''; admins = await listNovaAdmins(session.access_token);
    } catch (e) { error = String(e); }
    finally { busy = false; }
  }

  async function deleteAdmin(target: NovaAdmin) {
    if (!session || target.role === 'owner') return;
    if (!confirm(`Retirer les droits administrateur de ${target.email} ?`)) return;
    busy = true; error = ''; message = '';
    try {
      message = await removeNovaAdmin(session.access_token, target.email);
      admins = await listNovaAdmins(session.access_token);
    } catch (e) { error = String(e); }
    finally { busy = false; }
  }

  function logout() { signOutAdmin(); session = null; role = ''; admins = []; message = ''; error = ''; }
</script>

<section class="admin-wrap">
  <div class="admin-heading"><div><span class="eyebrow">ESPACE SÉCURISÉ</span><h2>Administration NOVA</h2><p>Accès protégé par Supabase Auth et des rôles vérifiés côté serveur.</p></div>
    {#if session}<button class="secondary-button" onclick={logout}>Déconnexion</button>{/if}
  </div>
  {#if error}<div class="admin-alert error">{error}</div>{/if}
  {#if message}<div class="admin-alert success">{message}</div>{/if}

  {#if !session}
    <form class="admin-card" onsubmit={(event) => { event.preventDefault(); void login(); }}>
      <h3>Connexion administrateur</h3>
      <label>Adresse e-mail<input type="email" bind:value={email} autocomplete="username" required /></label>
      <label>Mot de passe<input type="password" bind:value={password} autocomplete="current-password" minlength="8" required /></label>
      <div class="admin-actions"><button class="primary-button" disabled={busy}>Se connecter</button><button type="button" class="secondary-button" disabled={busy} onclick={register}>Créer mon compte</button></div>
      <p class="admin-note">Crée ton compte avec l’adresse que tu auras déclarée comme propriétaire dans Supabase, puis connecte-toi. La création du compte ne donne aucun droit administrateur à elle seule.</p>
    </form>
  {:else if busy && !role}
    <div class="admin-card">Vérification des droits…</div>
  {:else if role === 'owner'}
    <div class="admin-card owner-card"><div><span class="role-pill owner">PROPRIÉTAIRE</span><h3>Gestion des administrateurs</h3><p>Seul le propriétaire peut ajouter ou retirer des administrateurs.</p></div>
      <form class="invite-row" onsubmit={(event) => { event.preventDefault(); void addAdmin(); }}><input type="email" bind:value={inviteEmail} placeholder="adresse@exemple.fr" required /><button class="primary-button" disabled={busy}>Ajouter</button></form>
      <p class="admin-note">Si cette adresse n’a pas encore de compte NOVA, elle sera mise en attente et recevra les droits lors de sa première inscription. L’envoi d’un e-mail d’invitation n’est pas effectué par cette fonction.</p>
      <h4>Administrateurs actuels</h4>
      {#each admins as admin (admin.email)}
        <div class="admin-user"><div><strong>{admin.email}</strong><small>{admin.role === 'owner' ? 'Propriétaire' : 'Administrateur'}</small></div>
          {#if admin.role !== 'owner'}<button class="remove-admin" disabled={busy} onclick={() => deleteAdmin(admin)}>Retirer</button>{/if}
        </div>
      {/each}
    </div>
    <NovaAdminTools accessToken={session.access_token} />
  {:else if role === 'admin'}
    <div class="admin-card"><span class="role-pill">ADMINISTRATEUR</span><h3>Accès administrateur actif</h3><p>Tu peux gérer le catalogue, scanner les dépôts, consulter les statistiques et utiliser le laboratoire. La gestion des autres administrateurs reste réservée au propriétaire.</p></div>
    <NovaAdminTools accessToken={session.access_token} />
  {:else}
    <div class="admin-card"><h3>Aucun droit administrateur</h3><p>Ce compte est connecté, mais il n’a pas de rôle NOVA. Seul le propriétaire peut lui accorder cet accès.</p><button class="secondary-button" onclick={logout}>Changer de compte</button></div>
  {/if}
</section>

<style>
  .admin-wrap{display:grid;gap:18px}.admin-heading{display:flex;justify-content:space-between;align-items:flex-start;gap:16px}.admin-heading h2{margin:5px 0}.admin-heading p,.admin-card p{color:var(--muted,#94a3b8);margin:6px 0 14px}.admin-card{background:var(--panel,#111827);border:1px solid var(--border,#263244);border-radius:16px;padding:22px;max-width:760px}.admin-card h3{margin:0 0 12px}.admin-card label{display:grid;gap:7px;margin:14px 0}.admin-card input,.invite-row input{width:100%;padding:12px;border-radius:9px;border:1px solid var(--border,#334155);background:var(--input,#0b1220);color:inherit}.admin-actions,.invite-row{display:flex;gap:10px;align-items:center}.invite-row{margin-top:20px}.admin-note{font-size:.86rem;color:var(--muted,#94a3b8);line-height:1.5}.admin-alert{padding:12px 15px;border-radius:10px;max-width:760px}.admin-alert.error{background:#451a1a;color:#fecaca}.admin-alert.success{background:#123524;color:#bbf7d0}.role-pill{display:inline-block;font-size:.72rem;letter-spacing:.08em;padding:5px 9px;border-radius:999px;background:#1e293b;color:#cbd5e1}.role-pill.owner{background:#3b2f12;color:#fde68a}.admin-user{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:13px 0;border-top:1px solid var(--border,#263244)}.admin-user small{display:block;color:var(--muted,#94a3b8);margin-top:3px}.remove-admin{border:1px solid #7f1d1d;color:#fecaca;background:transparent;padding:8px 11px;border-radius:8px;cursor:pointer}.owner-card h4{margin-top:24px}@media(max-width:600px){.admin-heading,.admin-actions,.invite-row{flex-direction:column;align-items:stretch}.admin-actions button,.invite-row button{width:100%}}
</style>
