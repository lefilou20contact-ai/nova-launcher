<script lang="ts">
  import NovaPresencePanel from './NovaPresencePanel.svelte';
  import NovaUpdatePanel from './NovaUpdatePanel.svelte';
  import NovaAiPanel from './NovaAiPanel.svelte';
  import { listNovaProjects, saveNovaProject, deleteNovaProject, getNovaOverview, type NovaProject, type NovaOverview } from './admin';
  import { scanNovaSources, type NovaRegistryEntry } from './manifestRegistry';

  import { onMount } from 'svelte';
  export let accessToken = '';
  let projects: NovaProject[] = [];
  let overview: NovaOverview | null = null;
  let repository = '';
  let category = 'Applications';
  let note = '';
  let visibility: 'library' | 'admin' = 'library';
  let enabled = true;
  let scan: NovaRegistryEntry[] = [];
  let busy = false;
  let message = '';
  let error = '';
  let checkedAt = '';

  async function load() {
    busy = true; error = '';
    try {
      [projects, overview] = await Promise.all([
        listNovaProjects(accessToken), getNovaOverview(accessToken)
      ]);
      checkedAt = new Date().toLocaleString('fr-FR');
    } catch (e) { error = String(e); }
    finally { busy = false; }
  }

  async function save() {
    busy = true; error = ''; message = '';
    try {
      message = await saveNovaProject(accessToken, { repository: repository.trim(), enabled, visibility, category, note });
      repository = ''; note = ''; await load();
    } catch (e) { error = String(e); }
    finally { busy = false; }
  }

  async function remove(project: NovaProject) {
    if (!confirm(`Retirer ${project.repository} du registre NOVA ?`)) return;
    busy = true; error = ''; message = '';
    try { message = await deleteNovaProject(accessToken, project.repository); await load(); }
    catch (e) { error = String(e); }
    finally { busy = false; }
  }

  async function scanRepo(repo: string) {
    busy = true; error = ''; scan = [];
    try { scan = await scanNovaSources([repo]); }
    catch (e) { error = String(e); }
    finally { busy = false; }
  }

  async function runDiagnostics() {
    busy = true; error = ''; message = '';
    const checks: string[] = [];
    try {
      const response = await fetch('https://api.github.com/rate_limit', { headers: { Accept: 'application/vnd.github+json' } });
      checks.push(response.ok ? 'GitHub API : accessible' : `GitHub API : HTTP ${response.status}`);
    } catch { checks.push('GitHub API : inaccessible depuis cet appareil'); }
    try {
      await getNovaOverview(accessToken);
      checks.push('Supabase : session administrateur et RPC opérationnelles');
    } catch (e) { checks.push(`Supabase : ${String(e)}`); }
    message = checks.join(' · ');
    busy = false;
  }

  onMount(() => { if (accessToken) void load(); });
</script>

<section class="control-center">
  <header class="control-head">
    <div><span class="eyebrow">CENTRE DE CONTRÔLE</span><h2>Outils NOVA</h2><p>Catalogue, scanner GitHub, laboratoire, mises à jour et statistiques.</p></div>
    <button class="secondary-button" disabled={busy} onclick={load}>{busy ? 'Chargement…' : '↻ Actualiser'}</button>
  </header>

  {#if error}<p class="alert error">{error}</p>{/if}
  {#if message}<p class="alert success">{message}</p>{/if}

  {#if overview}
    <div class="stats">
      <article><small>Utilisateurs inscrits</small><strong>{overview.registered_users}</strong></article>
      <article><small>Utilisateurs actifs (5 min)</small><strong>{overview.active_users}</strong></article>
      <article><small>Administrateurs</small><strong>{overview.administrators}</strong></article>
      <article><small>Projets publiés/actifs</small><strong>{overview.projects}</strong></article>
    </div>
    <p class="muted">Statistiques Supabase · relevé : {new Date(overview.checked_at).toLocaleString('fr-FR')}</p>
  {/if}

  <section class="tool-card">
    <div class="tool-title"><div><h3>Jeux et applications · Registre GitHub</h3><p>Ajoute un dépôt compatible en publiant un fichier <code>nova-app.json</code> et une release GitHub.</p></div></div>
    <form class="project-form" onsubmit={(e) => { e.preventDefault(); void save(); }}>
      <label>Dépôt GitHub<input bind:value={repository} placeholder="proprietaire/nom-du-depot" required pattern="[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+" /></label>
      <label>Catégorie<input bind:value={category} maxlength="80" /></label>
      <label>Visibilité<select bind:value={visibility}><option value="library">Bibliothèque publique NOVA</option><option value="admin">Projet interne / admin</option></select></label>
      <label>Note<input bind:value={note} maxlength="500" placeholder="Description interne facultative" /></label>
      <label class="check"><input type="checkbox" bind:checked={enabled}/> Activé</label>
      <button class="primary-button" disabled={busy}>Enregistrer le dépôt</button>
    </form>
    <div class="project-list">
      {#each projects as project (project.repository)}
        <article class="project-row">
          <div><strong>{project.repository}</strong><small>{project.category} · {project.visibility === 'admin' ? 'Projet interne' : 'Bibliothèque'} · {project.enabled ? 'Activé' : 'Désactivé'}</small>{#if project.note}<p>{project.note}</p>{/if}</div>
          <div class="row-actions"><button class="secondary-button" disabled={busy} onclick={() => scanRepo(project.repository)}>Scanner</button>{#if project.repository !== 'lefilou20contact-ai/plume-launcher'}<button class="danger-button" disabled={busy} onclick={() => remove(project)}>Retirer</button>{/if}</div>
        </article>
      {/each}
    </div>
  </section>

  <section class="tool-card">
    <h3>Scanner GitHub et validation des manifestes</h3>
    <p>Le scanner vérifie le dépôt, le manifeste <code>nova-app.json</code> et la dernière release. Il n'exécute pas le code du dépôt.</p>
    {#if scan.length}
      {#each scan as item}
        <article class="scan-result">
          <strong>{item.manifest.repository}</strong>
          <span class:ok={item.status === 'ready'}>{item.status}</span>
          <p>{item.manifest.name} · {item.latestVersion ?? 'Version inconnue'} · {item.message ?? 'Vérification terminée.'}</p>
          {#if item.assets.length}<small>{item.assets.length} fichier(s) de release détecté(s)</small>{/if}
        </article>
      {/each}
    {:else}
      <p class="muted">Choisis « Scanner » sur un dépôt de la liste pour vérifier son manifeste.</p>
    {/if}
  </section>

  <section class="tool-card">
    <h3>Laboratoire NOVA</h3>
    <p>Zone de vérification des projets internes. Astra Echos est conservé comme projet de test et n'est pas publié dans la bibliothèque.</p>
    {#each projects.filter((p) => p.visibility === 'admin') as project (project.repository)}
      <article class="project-row"><div><strong>{project.repository}</strong><small>Projet interne · {project.enabled ? 'Actif' : 'Désactivé'}</small></div><button class="secondary-button" disabled={busy} onclick={() => scanRepo(project.repository)}>Tester le manifeste</button></article>
    {/each}
    <button class="secondary-button" disabled={busy} onclick={runDiagnostics}>Lancer les diagnostics NOVA</button>
  </section>

  <section class="tool-card">
    <NovaAiPanel />
  </section>

  <section class="tool-card">
    <h3>Mises à jour de NOVA</h3>
    <p>Contrôle de la version et des releases depuis le composant de mise à jour existant.</p>
    <NovaUpdatePanel />
  </section>

  <section class="tool-card">
    <h3>Présence et communauté</h3>
    <p>Le compteur public est basé sur le consentement des sessions. Les statistiques d'administration affichent les sessions actives des cinq dernières minutes.</p>
    <NovaPresencePanel />
  </section>
  {#if checkedAt}<p class="muted">Dernier rafraîchissement : {checkedAt}</p>{/if}
</section>

<style>
  .control-center{display:grid;gap:18px;margin-top:20px}.control-head{display:flex;justify-content:space-between;align-items:flex-start;gap:14px}.control-head h2{margin:5px 0}.control-head p,.tool-card p,.muted{color:var(--muted,#94a3b8);font-size:.82rem;line-height:1.5}.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}.stats article,.tool-card{background:var(--panel,#111827);border:1px solid var(--border,#263244);border-radius:14px;padding:17px}.stats small,.project-row small{display:block;color:var(--muted,#94a3b8);font-size:.75rem}.stats strong{display:block;font-size:1.6rem;margin-top:6px}.tool-card h3{margin:0 0 6px}.tool-card>p{margin:5px 0 14px}.project-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:end}.project-form label{display:grid;gap:6px;font-size:.8rem}.project-form input,.project-form select{min-width:0;width:100%;padding:10px;border:1px solid var(--border,#334155);border-radius:8px;background:var(--input,#0b1220);color:inherit}.project-form .check{display:flex;align-items:center}.project-list{margin-top:14px}.project-row{display:flex;justify-content:space-between;align-items:center;gap:14px;padding:12px 0;border-top:1px solid var(--border,#263244)}.project-row p{margin:5px 0 0}.row-actions{display:flex;gap:8px;flex-wrap:wrap}.danger-button{border:1px solid #7f1d1d;color:#fecaca;background:transparent;padding:9px;border-radius:8px}.scan-result{border-top:1px solid var(--border);padding:12px 0}.scan-result span{margin-left:8px;font-size:.75rem;color:#fbbf24}.scan-result span.ok{color:#86efac}.scan-result p{margin:5px 0}.alert{padding:10px 12px;border-radius:8px;font-size:.82rem}.alert.error{background:#451a1a;color:#fecaca}.alert.success{background:#123524;color:#bbf7d0}@media(max-width:700px){.stats{grid-template-columns:repeat(2,minmax(0,1fr))}.project-form{grid-template-columns:1fr}.control-head,.project-row{flex-direction:column;align-items:stretch}}
</style>
