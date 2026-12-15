<script lang="ts">
  import { onMount } from 'svelte';
  import AppCard from './AppCard.svelte';
  import Notices from './Notices.svelte';
  import { filterApps, listCategories, osLabel } from './core.ts';
  import type { CatalogView } from './core.ts';
  import { catalog, checkUpdates, factsFor, initCatalog, refreshCatalog } from './store.svelte.ts';

  let { query = $bindable('') }: { query?: string } = $props();

  let category = $state('');
  let view = $state<CatalogView>('all');
  let checking = $state(false);

  // Seules les applications "library" sont proposées ; les projets "admin" restent dans Projets NOVA.
  const visible = $derived(catalog.apps.filter((a) => a.visibility === 'library' && a.status !== 'disabled'));
  const categories = $derived(listCategories(visible));
  const results = $derived(
    filterApps(visible, { query, category, view }, factsFor).sort((a, b) => a.name.localeCompare(b.name, 'fr'))
  );
  const problems = $derived(catalog.reports.filter((r) => r.status === 'error' || r.status === 'invalid' || r.origin === 'cache' || r.origin === 'snapshot'));

  const envText = $derived(
    catalog.env.os === 'unknown'
      ? 'Système non détecté'
      : `${osLabel(catalog.env.os)}${catalog.env.arch !== 'unknown' ? ` · ${catalog.env.arch}` : ''}` +
        (catalog.env.native
          ? catalog.env.os === 'linux'
            ? catalog.env.canInstallDeb
              ? ' · installation .deb et AppImage'
              : ' · installation AppImage (.deb non disponible ici)'
            : ' · installateur ouvert (suivi manuel)'
          : ' · aperçu navigateur : téléchargement seulement')
  );

  async function refresh() {
    await refreshCatalog(true);
  }

  async function updates() {
    checking = true;
    try {
      catalog.notice = await checkUpdates();
      catalog.error = '';
    } finally {
      checking = false;
    }
  }

  onMount(() => {
    void initCatalog().then(() => refreshCatalog(false));
  });
</script>

<section class="catalog" aria-labelledby="catalog-title">
  <div class="head">
    <div>
      <span class="eyebrow">CATALOGUE DYNAMIQUE</span>
      <h2 id="catalog-title">Applications et jeux</h2>
      <p class="sub">
        Lu depuis les dépôts GitHub déclarés dans NOVA · {envText}
        {#if catalog.lastRefresh}· actualisé à {catalog.lastRefresh.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}{/if}
      </p>
    </div>
    <div class="head-actions">
      <button class="secondary-button" onclick={updates} disabled={checking || catalog.loading}>{checking ? 'Vérification…' : 'Vérifier les mises à jour'}</button>
      <button class="secondary-button" onclick={refresh} disabled={catalog.loading}>{catalog.loading ? 'Actualisation…' : '↻ Actualiser'}</button>
    </div>
  </div>

  <Notices />

  <div class="toolbar">
    <input type="search" bind:value={query} placeholder="Rechercher une application, un éditeur, une étiquette…" aria-label="Rechercher dans le catalogue" />
    <select bind:value={view} aria-label="Filtrer">
      <option value="all">Tout</option>
      <option value="compatible">Compatibles avec mon système</option>
      <option value="installed">Installées</option>
      <option value="updates">Mises à jour</option>
    </select>
    <span>{results.length} résultat(s)</span>
  </div>

  {#if categories.length > 1}
    <div class="chips" role="group" aria-label="Catégories">
      <button class:on={category === ''} onclick={() => (category = '')}>Toutes</button>
      {#each categories as c (c.name)}
        <button class:on={category === c.name} onclick={() => (category = category === c.name ? '' : c.name)}>{c.name} <small>{c.count}</small></button>
      {/each}
    </div>
  {/if}

  {#if problems.length > 0}
    <div class="banner" role="status">
      <strong>Sources à surveiller</strong>
      <ul>
        {#each problems as p (p.sourceId)}
          <li>
            <code>{p.repository}</code> — {p.origin === 'cache' ? 'dernières données connues' : p.origin === 'snapshot' ? 'instantané publié' : 'indisponible'} :
            {p.message ?? 'erreur inconnue'}
          </li>
        {/each}
      </ul>
    </div>
  {/if}
  {#each catalog.warnings as w (w)}<p class="warn-line">{w}</p>{/each}

  {#if catalog.loading && catalog.apps.length === 0}
    <div class="empty">Lecture des manifestes GitHub…</div>
  {:else if visible.length === 0}
    <div class="empty">
      <h3>Aucune application disponible</h3>
      <p>Aucune source n’a fourni d’application valide. Vérifiez votre connexion, puis actualisez.</p>
    </div>
  {:else if results.length === 0}
    <div class="empty"><h3>Aucun résultat</h3><p>Modifiez la recherche ou les filtres.</p></div>
  {:else}
    <div class="grid">
      {#each results as app (app.id)}
        <AppCard {app} />
      {/each}
    </div>
  {/if}
</section>

<style>
  .catalog { margin-bottom: 30px; }
  .head { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; flex-wrap: wrap; margin-bottom: 18px; }
  .eyebrow { font-size: .65rem; letter-spacing: .15em; font-weight: 800; color: #83dceb; }
  h2 { margin: 6px 0 4px; font-size: 1.35rem; }
  .sub { margin: 0; font-size: .76rem; color: var(--muted); line-height: 1.5; }
  .head-actions { display: flex; gap: 8px; flex-wrap: wrap; }
  .head-actions :global(button:disabled) { opacity: .6; cursor: wait; }
  .toolbar select { padding: 11px 10px; border: 1px solid var(--border); border-radius: 8px; background: #0c1725; color: var(--text); font-size: .8rem; }
  .chips { display: flex; flex-wrap: wrap; gap: 8px; margin: -8px 0 18px; }
  .chips button { padding: 6px 12px; border: 1px solid var(--border); border-radius: 20px; background: transparent; color: var(--muted); font-size: .76rem; }
  .chips button.on { background: var(--accent-dark); border-color: var(--accent); color: var(--accent); }
  .chips small { opacity: .7; margin-left: 3px; }
  .banner { margin: 0 0 16px; padding: 12px 14px; border: 1px solid rgba(230, 194, 122, .35); border-radius: 10px; background: rgba(230, 194, 122, .07); font-size: .76rem; color: #e6c27a; }
  .banner ul { margin: 6px 0 0; padding-left: 18px; color: #cdb88a; line-height: 1.5; }
  .banner code { font-size: .72rem; }
  .warn-line { font-size: .74rem; color: #e6c27a; margin: 0 0 8px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(290px, 1fr)); gap: 13px; }
  .empty { padding: 34px 20px; text-align: center; border: 1px dashed rgba(139, 160, 185, .25); border-radius: 12px; color: var(--muted); font-size: .84rem; }
  .empty h3 { margin: 0 0 6px; color: var(--text); font-size: 1rem; }
  .empty p { margin: 0; }
  @media (max-width: 560px) { .toolbar { flex-wrap: wrap; } }
</style>
