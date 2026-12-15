<script lang="ts">
  import { formatLabel, latestRelease, updateAvailable } from './core.ts';
  import {
    cancelInstall,
    catalog,
    installApp,
    installedFor,
    isBusy,
    launchApp,
    selectionFor
  } from './store.svelte.ts';
  import type { CatalogApp, CatalogAsset } from './types.ts';

  let { app }: { app: CatalogApp } = $props();

  let chosenTag = $state('');

  const latest = $derived(latestRelease(app));
  const compatibleReleases = $derived(
    app.releases.filter((r) => {
      const s = selectionFor(app, r);
      return s.compatible && s.recommended;
    })
  );
  const release = $derived(app.releases.find((r) => r.tag === chosenTag) ?? latest);
  const selection = $derived(selectionFor(app, release));
  const installed = $derived(installedFor(app.id));
  const transfer = $derived(catalog.transfers[app.id]);
  const busy = $derived(isBusy(app.id));
  // Source illisible ou sans release : on le dit, sans prétendre que le système est incompatible.
  const sourceProblem = $derived(
    app.status === 'error' || app.status === 'invalid' ? 'Source indisponible' : app.status === 'no-release' ? 'Pas encore publiée' : ''
  );
  const hasUpdate = $derived(!!installed && !!latest && updateAvailable(installed.version, latest.version));
  const sameVersionSelected = $derived(!!installed && !!release && !updateAvailable(installed.version, release.version) && !updateAvailable(release.version, installed.version));
  const hue = $derived([...app.name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7));
  const percent = $derived(transfer && transfer.total > 0 ? Math.min(100, Math.round((transfer.received / transfer.total) * 100)) : null);

  function size(bytes: number): string {
    if (!bytes) return '';
    return bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} Ko` : `${(bytes / 1024 / 1024).toFixed(1)} Mo`;
  }

  async function install(asset: CatalogAsset) {
    if (!release) return;
    if (catalog.env.native) {
      const extra =
        asset.format === 'deb'
          ? '\n\nUne fenêtre d’authentification système s’ouvrira pour autoriser l’installation du paquet.'
          : asset.format === 'exe' || asset.format === 'msi' || asset.format === 'dmg'
            ? '\n\nL’installateur sera ouvert : vous terminerez l’installation vous-même.'
            : '';
      if (!confirm(`Télécharger ${asset.name} (${size(asset.size) || 'taille inconnue'}) et l’installer ?${extra}`)) return;
    }
    await installApp(app, release, asset);
  }
</script>

<article class="card">
  <div class="top">
    <div class="icon" style={`--h:${hue}`}>
      {#if app.iconUrl}
        <img src={app.iconUrl} alt="" loading="lazy" decoding="async" width="48" height="48" />
      {:else}
        <span>{app.name.slice(0, 1).toUpperCase()}</span>
      {/if}
    </div>
    <div class="id">
      <h3>{app.name}</h3>
      <p class="meta">
        <span title={app.publisherFromOwner ? 'Éditeur déduit du propriétaire du dépôt GitHub' : 'Éditeur'}>{app.publisher}</span>
        <span class="dot">·</span>
        <span class="chip">{app.category}</span>
      </p>
    </div>
    <span class="version" title="Dernière version publiée">{latest ? latest.version : '—'}</span>
  </div>

  <p class="desc">{app.description || 'Aucune description publiée.'}</p>

  {#if app.origin !== 'live' && app.message}
    <p class="hint warn">{app.message}</p>
  {:else if app.status === 'error' || app.status === 'invalid'}
    <p class="hint warn">{app.message}</p>
  {:else if app.status === 'no-release'}
    <p class="hint">Aucune release publiée pour le moment.</p>
  {/if}

  {#if installed}
    <p class="hint ok">
      Installée : version {installed.version}{installed.integrityVerified ? ' · intégrité vérifiée' : ''}
      {#if hasUpdate}<strong class="upd"> · mise à jour {latest?.version} disponible</strong>{/if}
    </p>
    {#if installed.note}<p class="hint">{installed.note}</p>{/if}
  {/if}

  {#if transfer && busy}
    <div class="progress" role="status" aria-live="polite">
      <div class="bar" aria-hidden="true"><i style={`width:${percent ?? 100}%`} class:indeterminate={percent === null}></i></div>
      <p>{transfer.message}{percent !== null && transfer.phase === 'downloading' ? ` ${percent} %` : ''}</p>
      {#if transfer.phase === 'downloading'}
        <button class="link" onclick={() => cancelInstall(app.id)}>Annuler</button>
      {/if}
    </div>
  {:else}
    {#if compatibleReleases.length > 1}
      <label class="ver">
        Version
        <select bind:value={chosenTag}>
          {#each compatibleReleases as r (r.tag)}
            <option value={r.tag === latest?.tag ? '' : r.tag}>{r.version}{r.tag === latest?.tag ? ' (dernière)' : ''}{r.prerelease ? ' · préversion' : ''}</option>
          {/each}
        </select>
      </label>
    {/if}

    <div class="actions">
      {#if installed?.launchable}
        <button class="primary-button" onclick={() => launchApp(app.id, app.name)}>Lancer ▶</button>
      {/if}

      {#if sourceProblem}
        <button class="secondary-button" disabled>{sourceProblem}</button>
      {:else if !selection.compatible}
        <button class="secondary-button" disabled title={selection.reason}>Indisponible sur votre système</button>
      {:else if selection.recommended}
        {@const asset = selection.recommended}
        {#if !installed}
          <button class="primary-button" onclick={() => install(asset)}>
            {catalog.env.native ? 'Installer' : 'Télécharger'} · {formatLabel(asset.format)}
          </button>
        {:else if hasUpdate && release && release.tag === latest?.tag}
          <button class="secondary-button" onclick={() => install(asset)}>Mettre à jour → {release.version}</button>
        {:else if !sameVersionSelected}
          <button class="secondary-button" onclick={() => install(asset)}>Installer la {release?.version}</button>
        {/if}
      {:else}
        <button class="secondary-button" disabled title={selection.reason}>Installation manuelle uniquement</button>
      {/if}
    </div>

    {#if !sourceProblem && !selection.compatible && selection.reason}
      <p class="hint">{selection.reason}</p>
    {/if}
  {/if}

  {#if !sourceProblem && selection.compatible && (selection.alternatives.length > 0 || selection.reason)}
    <details>
      <summary>Autres fichiers compatibles</summary>
      {#if selection.reason}<p class="hint">{selection.reason}</p>{/if}
      <ul>
        {#each selection.alternatives as alt (alt.url)}
          <li>
            <a href={alt.url} target="_blank" rel="noopener noreferrer">{alt.name}</a>
            <small>{formatLabel(alt.format)} {size(alt.size)}</small>
          </li>
        {/each}
      </ul>
    </details>
  {/if}

  <div class="links">
    {#if release?.url}<a href={release.url} target="_blank" rel="noopener noreferrer">Notes de version ↗</a>{/if}
    {#if app.homepage}<a href={app.homepage} target="_blank" rel="noopener noreferrer">Site du projet ↗</a>{/if}
  </div>
</article>

<style>
  .card { display: flex; flex-direction: column; gap: 10px; min-width: 0; padding: 16px; border: 1px solid var(--border); border-radius: 12px; background: rgba(16, 25, 39, .85); }
  .top { display: flex; align-items: center; gap: 12px; }
  .icon { width: 48px; height: 48px; flex: 0 0 48px; display: grid; place-items: center; overflow: hidden; border-radius: 12px; background: hsl(var(--h) 45% 24%); color: hsl(var(--h) 80% 80%); font-weight: 800; font-size: 1.3rem; }
  .icon img { width: 100%; height: 100%; object-fit: cover; }
  .id { min-width: 0; flex: 1; }
  h3 { margin: 0; font-size: .98rem; overflow-wrap: anywhere; }
  .meta { margin: 3px 0 0; font-size: .72rem; color: var(--muted); display: flex; flex-wrap: wrap; gap: 4px 6px; align-items: center; }
  .dot { opacity: .5; }
  .chip { padding: 1px 7px; border-radius: 20px; background: var(--accent-dark); color: var(--accent); }
  .version { font-size: .7rem; color: #8fa4b8; white-space: nowrap; align-self: flex-start; }
  .desc { margin: 0; font-size: .8rem; line-height: 1.5; color: #9aa8b8; display: -webkit-box; -webkit-line-clamp: 3; line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
  .hint { margin: 0; font-size: .72rem; line-height: 1.45; color: var(--muted); }
  .hint.warn { color: #e6c27a; }
  .hint.ok { color: #7fd6a8; }
  .upd { color: #83dceb; }
  .actions { display: flex; flex-wrap: wrap; gap: 8px; }
  .actions :global(button) { min-height: 36px; font-size: .78rem; }
  .actions :global(button:disabled) { opacity: .55; cursor: not-allowed; }
  .ver { display: flex; align-items: center; gap: 8px; font-size: .72rem; color: var(--muted); }
  .ver select { background: #0c1725; color: var(--text); border: 1px solid var(--border); border-radius: 6px; padding: 4px 6px; font: inherit; }
  .progress p { margin: 6px 0 0; font-size: .74rem; color: #9aa8b8; }
  .bar { height: 6px; border-radius: 6px; background: #0c1725; overflow: hidden; }
  .bar i { display: block; height: 100%; background: var(--accent); border-radius: 6px; }
  .bar i.indeterminate { width: 40% !important; animation: slide 1.2s linear infinite; }
  @keyframes slide { from { margin-left: -40%; } to { margin-left: 100%; } }
  @media (prefers-reduced-motion: reduce) { .bar i.indeterminate { animation: none; width: 100% !important; opacity: .5; } }
  .link { background: none; border: 0; color: var(--accent); font-size: .74rem; padding: 4px 0; text-decoration: underline; }
  details { font-size: .75rem; color: var(--muted); }
  summary { cursor: pointer; }
  ul { margin: 6px 0 0; padding-left: 16px; }
  li small { margin-left: 6px; opacity: .7; }
  a { color: #9ceaf5; text-decoration: none; overflow-wrap: anywhere; }
  a:hover { text-decoration: underline; }
  .links { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: .72rem; margin-top: auto; }
</style>
