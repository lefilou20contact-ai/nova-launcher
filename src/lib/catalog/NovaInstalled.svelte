<script lang="ts">
  import { onMount } from 'svelte';
  import Notices from './Notices.svelte';
  import { latestRelease, updateAvailable } from './core.ts';
  import { catalog, initCatalog, launchApp, loadInstalled, refreshCatalog } from './store.svelte.ts';

  const items = $derived(catalog.installed);

  function latestFor(id: string): string | null {
    const app = catalog.apps.find((a) => a.id === id);
    return app ? (latestRelease(app)?.version ?? null) : null;
  }

  function when(secs: number): string {
    return secs ? new Date(secs * 1000).toLocaleDateString('fr-FR') : '';
  }

  onMount(() => {
    void initCatalog().then(async () => {
      await loadInstalled();
      await refreshCatalog(false);
    });
  });
</script>

{#if catalog.env.native}
  <section class="installed">
    <span class="eyebrow">INSTALLÉES VIA NOVA</span>
    <h2>Applications</h2>
    <Notices />
    {#if items.length === 0}
      <p class="empty">Aucune application installée via NOVA. Ouvrez « Découvrir » pour en installer.</p>
    {:else}
      <div class="grid">
        {#each items as app (app.id)}
          {@const latest = latestFor(app.id)}
          <article class="card" class:missing={!app.present}>
            <div class="row">
              <h3>{app.name}</h3>
              <span class="v">{app.version}</span>
            </div>
            <p class="meta">{app.format === 'appimage' ? 'AppImage' : app.format} · installée le {when(app.installedAt)}</p>
            {#if !app.present}
              <p class="warn">{app.note ?? 'Introuvable sur cette machine.'} Réinstallez-la depuis « Découvrir ».</p>
            {:else}
              {#if latest && updateAvailable(app.version, latest)}<p class="upd">Mise à jour {latest} disponible dans « Découvrir ».</p>{/if}
              {#if app.note}<p class="warn">{app.note}</p>{/if}
              <button class="primary-button" disabled={!app.launchable} onclick={() => launchApp(app.id, app.name)}>Lancer ▶</button>
            {/if}
          </article>
        {/each}
      </div>
    {/if}
  </section>
{/if}

<style>
  .installed { margin: 34px 0 20px; }
  .eyebrow { font-size: .65rem; letter-spacing: .15em; font-weight: 800; color: #83dceb; }
  h2 { margin: 6px 0 14px; font-size: 1.25rem; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 12px; }
  .card { display: flex; flex-direction: column; gap: 8px; padding: 14px; border: 1px solid var(--border); border-radius: 12px; background: rgba(16, 25, 39, .85); }
  .card.missing { border-color: rgba(230, 194, 122, .35); }
  .row { display: flex; justify-content: space-between; gap: 8px; align-items: baseline; }
  h3 { margin: 0; font-size: .95rem; }
  .v { font-size: .72rem; color: #8fa4b8; }
  .meta, .empty { margin: 0; font-size: .75rem; color: var(--muted); }
  .warn { margin: 0; font-size: .74rem; color: #e6c27a; }
  .upd { margin: 0; font-size: .74rem; color: #83dceb; }
  button:disabled { opacity: .5; cursor: not-allowed; }
</style>
