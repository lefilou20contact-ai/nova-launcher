<script lang="ts">
  import { onMount } from 'svelte';
  import { catalog, initCatalog, refreshCatalog, sourcesConfig } from './catalog/store.svelte.ts';

  const admin = $derived(catalog.apps.filter((a) => a.visibility === 'admin' && a.status !== 'disabled'));

  const statusText: Record<string, string> = {
    ready: 'OK',
    'no-release': 'Aucune release',
    invalid: 'Manifeste invalide',
    error: 'Erreur',
    disabled: 'Désactivé'
  };
  const originText: Record<string, string> = { live: 'GitHub (direct)', cache: 'Cache local', snapshot: 'Instantané publié', none: 'Aucune donnée' };

  onMount(() => void initCatalog().then(() => refreshCatalog(false)));
</script>

<section class="panel">
  <div class="head">
    <div>
      <span class="eyebrow">SOURCES DU CATALOGUE</span>
      <h2>Dépôts connectés</h2>
      <p>Déclarés dans <code>config/nova-sources.json</code>. Chaque dépôt doit publier un <code>nova-app.json</code>.</p>
    </div>
    <button class="secondary-button" onclick={() => refreshCatalog(true)} disabled={catalog.loading}>{catalog.loading ? 'Actualisation…' : '↻ Actualiser'}</button>
  </div>

  {#if sourcesConfig.sources.length === 0}
    <p class="muted">Aucune source configurée.</p>
  {:else}
    <table>
      <thead><tr><th>Dépôt</th><th>État</th><th>Origine des données</th><th>Détail</th></tr></thead>
      <tbody>
        {#each sourcesConfig.sources as s (s.id)}
          {@const r = catalog.reports.find((x) => x.sourceId === s.id)}
          <tr>
            <td><a href={`https://github.com/${s.repository}`} target="_blank" rel="noopener noreferrer">{s.repository}</a></td>
            <td class:bad={r && (r.status === 'error' || r.status === 'invalid')}>{r ? (statusText[r.status] ?? r.status) : catalog.loading ? '…' : 'Non lu'}</td>
            <td>{r ? (originText[r.origin] ?? r.origin) : '—'}</td>
            <td>{r?.message ?? ''}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
  {#each sourcesConfig.warnings as w (w)}<p class="warn">{w}</p>{/each}

  <h3>Projets internes (visibilité « admin »)</h3>
  <p class="warn">Zone informative : ce n’est ni une authentification ni un contrôle d’accès sécurisé.</p>
  {#if admin.length === 0}
    <p class="muted">Aucun projet interne.</p>
  {:else}
    <ul>
      {#each admin as a (a.id)}
        <li><strong>{a.name}</strong> — {a.description || 'Sans description'} {#if a.homepage}<a href={a.homepage} target="_blank" rel="noopener noreferrer">↗</a>{/if}</li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .panel { margin: 28px 0; padding: 22px; border: 1px solid var(--border); border-radius: 16px; background: rgba(20, 24, 38, .42); }
  .head { display: flex; justify-content: space-between; gap: 14px; flex-wrap: wrap; align-items: flex-start; }
  .eyebrow { font-size: .65rem; letter-spacing: .15em; font-weight: 800; color: #83dceb; }
  h2 { margin: 6px 0; font-size: 1.25rem; }
  h3 { margin: 26px 0 8px; font-size: .98rem; }
  p { font-size: .8rem; color: var(--muted); line-height: 1.5; margin: 4px 0; }
  .warn { color: #e6c27a; }
  .muted { color: var(--muted); }
  table { width: 100%; border-collapse: collapse; margin-top: 14px; font-size: .78rem; }
  th, td { text-align: left; padding: 9px 8px; border-bottom: 1px solid var(--border); vertical-align: top; overflow-wrap: anywhere; }
  th { color: var(--muted); font-weight: 600; font-size: .7rem; }
  td.bad { color: #ff9999; }
  a { color: #9ceaf5; }
  ul { padding-left: 18px; font-size: .8rem; color: #9aa8b8; }
  @media (max-width: 640px) { table { display: block; overflow-x: auto; } }
</style>
