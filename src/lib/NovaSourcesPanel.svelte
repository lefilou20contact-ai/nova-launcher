
<script lang="ts">
  import { onMount } from 'svelte';
  import sourcesConfig from '../../config/nova-sources.json';
  import {
    scanNovaSources,
    visibleInAdmin,
    visibleInLibrary,
    registryProblems,
    type NovaRegistryEntry
  } from './manifestRegistry';

  export let showLibrary = true;

  const repositories: string[] = sourcesConfig.repositories;

  let entries: NovaRegistryEntry[] = [];
  let loading = false;
  let error = '';

  $: libraryEntries = visibleInLibrary(entries);
  $: adminEntries = visibleInAdmin(entries);
  $: problemEntries = registryProblems(entries);

  async function refresh() {
    if (loading) return;

    loading = true;
    error = '';

    try {
      entries = await scanNovaSources(repositories);
    } catch (e) {
      error = e instanceof Error
        ? e.message
        : 'Impossible de charger les projets NOVA.';
    } finally {
      loading = false;
    }
  }

  function statusLabel(entry: NovaRegistryEntry): string {
    switch (entry.status) {
      case 'ready':
        return entry.assets.length > 0
          ? 'Fichiers publiés'
          : 'Release sans fichier';

      case 'no-release':
        return 'Pas encore de release';

      case 'invalid':
        return 'Manifeste invalide';

      case 'error':
        return 'Erreur GitHub';

      default:
        return 'Inconnu';
    }
  }

  function formatSize(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes <= 0) {
      return 'Taille inconnue';
    }

    if (bytes < 1024 * 1024) {
      return `${(bytes / 1024).toFixed(0)} Ko`;
    }

    return `${(bytes / 1024 / 1024).toFixed(1)} Mo`;
  }

  onMount(() => {
    void refresh();
  });
</script>

<section class="nova-sources">
  <div class="sources-heading">
    <div>
      <p class="sources-eyebrow">DÉPÔTS CONNECTÉS</p>
      <h2>Projets NOVA</h2>
      <p class="sources-subtitle">
        Projets et publications récupérés depuis GitHub.
      </p>
    </div>

    <button
      class="sources-refresh"
      onclick={refresh}
      disabled={loading}
    >
      {loading ? 'Actualisation…' : 'Actualiser'}
    </button>
  </div>

  {#if error}
    <p class="sources-error">{error}</p>
  {/if}

  {#if loading && entries.length === 0}
    <p class="sources-empty">Chargement des dépôts…</p>
  {/if}

  {#if showLibrary}
  <h3>Bibliothèque</h3>

  {#if libraryEntries.length === 0}
    <p class="sources-empty">
      Aucun projet publiable trouvé pour le moment.
    </p>
  {:else}
    <div class="sources-grid">
      {#each libraryEntries as entry (entry.manifest.id)}
        <article class="source-card">
          <div class="source-card-top">
            <div class="source-identity">
              {#if entry.manifest.iconUrl}
                <img class="source-icon" src={entry.manifest.iconUrl} alt={`Icône de ${entry.manifest.name}`} />
              {:else}
                <span class="source-icon-placeholder">◇</span>
              {/if}
              <h4>{entry.manifest.name}</h4>
            </div>
            <span class="source-status">
              {statusLabel(entry)}
            </span>
          </div>

          <p>
            {entry.manifest.description ||
              'Aucune description fournie.'}
          </p>

          <p class="source-version">
            Dernière version :
            <strong>
              {entry.latestVersion ?? 'Non publiée'}
            </strong>
          </p>

          {#if entry.releaseUrl}
            <a
              href={entry.releaseUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Voir la publication GitHub ↗
            </a>
          {/if}

          {#if entry.status === 'no-release'}
            <p class="source-note">
              Le projet existe, mais aucune version n'est
              encore publiée.
            </p>
          {/if}

          {#if entry.assets.length > 0}
            <details>
              <summary>
                Fichiers disponibles ({entry.assets.length})
              </summary>

              <ul>
                {#each entry.assets as asset (asset.url)}
                  <li>
                    <a
                      href={asset.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {asset.name}
                    </a>
                    <small>{formatSize(asset.size)}</small>
                  </li>
                {/each}
              </ul>
            </details>
          {:else if entry.status === 'ready'}
            <p class="source-note">
              Aucun fichier téléchargeable dans cette publication.
            </p>
          {/if}
        </article>
      {/each}
    </div>
  {/if}

  {/if}

  <h3 class="admin-heading">
    Administration — projets internes
  </h3>

  <p class="admin-warning">
    Cette zone affiche les projets marqués « admin » dans
    leur manifeste. Ce n'est pas encore une authentification
    ni un contrôle d'accès sécurisé.
  </p>

  {#if adminEntries.length === 0}
    <p class="sources-empty">
      Aucun projet interne trouvé.
    </p>
  {:else}
    <div class="sources-grid">
      {#each adminEntries as entry (entry.manifest.id)}
        <article class="source-card admin-card">
          <div class="source-card-top">
            <div class="source-identity">
              {#if entry.manifest.iconUrl}
                <img class="source-icon" src={entry.manifest.iconUrl} alt={`Icône de ${entry.manifest.name}`} />
              {:else}
                <span class="source-icon-placeholder">◇</span>
              {/if}
              <h4>{entry.manifest.name}</h4>
            </div>
            <span class="admin-status">
              {statusLabel(entry)}
            </span>
          </div>

          <p>
            {entry.manifest.description ||
              'Aucune description fournie.'}
          </p>

          {#if entry.manifest.homepage}
            <a
              href={entry.manifest.homepage}
              target="_blank"
              rel="noopener noreferrer"
            >
              Ouvrir le projet ↗
            </a>
          {/if}

          {#if entry.releaseUrl}
            <a
              href={entry.releaseUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Voir les releases ↗
            </a>
          {/if}

          {#if entry.latestVersion}
            <p class="source-version">
              Version : <strong>{entry.latestVersion}</strong>
            </p>
          {/if}

          {#if entry.assets.length > 0}
            <details>
              <summary>
                Fichiers ({entry.assets.length})
              </summary>

              <ul>
                {#each entry.assets as asset (asset.url)}
                  <li>
                    <a
                      href={asset.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {asset.name}
                    </a>
                    <small>{formatSize(asset.size)}</small>
                  </li>
                {/each}
              </ul>
            </details>
          {/if}

          {#if entry.message}
            <p class="source-note">{entry.message}</p>
          {/if}
        </article>
      {/each}
    </div>
  {/if}

  {#if problemEntries.length > 0}
    <h3 class="problems-heading">
      Dépôts à vérifier
    </h3>

    <div class="sources-grid">
      {#each problemEntries as entry (entry.manifest.id)}
        <article class="source-card problem-card">
          <h4>{entry.manifest.name}</h4>

          <p class="problem-repository">
            {entry.manifest.repository}
          </p>

          <span class="problem-status">
            {statusLabel(entry)}
          </span>

          <p class="source-note">
            {entry.message || 'Une erreur est survenue.'}
          </p>

          <a
            href={`https://github.com/${entry.manifest.repository}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Vérifier le dépôt ↗
          </a>
        </article>
      {/each}
    </div>
  {/if}
</section>

<style>
  .nova-sources {
    margin: 28px 0;
    padding: 24px;
    border: 1px solid rgba(140,150,180,.18);
    border-radius: 18px;
    background: rgba(20,24,38,.42);
    color: inherit;
  }

  .sources-heading,
  .source-card-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
  }

  .sources-eyebrow {
    font-size: .68rem;
    letter-spacing: .16em;
    opacity: .65;
    margin: 0 0 6px;
  }

  .sources-heading h2 {
    margin: 0;
    font-size: 1.35rem;
  }

  .sources-subtitle,
  .source-card p {
    opacity: .72;
  }

  .sources-refresh {
    border: 1px solid rgba(150,160,190,.35);
    border-radius: 10px;
    padding: 9px 13px;
    background: rgba(255,255,255,.06);
    color: inherit;
    cursor: pointer;
  }

  .sources-refresh:disabled {
    opacity: .55;
    cursor: wait;
  }

  .nova-sources h3 {
    margin: 24px 0 12px;
    font-size: 1rem;
  }

  .sources-grid {
    display: grid;
    grid-template-columns: repeat(
      auto-fit,
      minmax(230px, 1fr)
    );
    gap: 12px;
  }

  .source-card {
    padding: 16px;
    border: 1px solid rgba(140,150,180,.18);
    border-radius: 14px;
    background: rgba(255,255,255,.035);
    min-width: 0;
  }

  .source-card h4 {
    margin: 0;
    font-size: 1rem;
    overflow-wrap: anywhere;
  }

  .source-identity {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .source-icon,
  .source-icon-placeholder {
    width: 38px;
    height: 38px;
    flex: 0 0 38px;
    border-radius: 10px;
    object-fit: cover;
    background: rgba(112,213,234,.1);
  }

  .source-icon-placeholder {
    display: grid;
    place-items: center;
    color: #83dceb;
    font-size: 1.3rem;
  }

  .source-card p {
    font-size: .86rem;
    line-height: 1.5;
  }

  .source-card a {
    display: block;
    margin: 8px 0;
    color: inherit;
    text-decoration: underline;
    text-underline-offset: 3px;
    font-size: .84rem;
    overflow-wrap: anywhere;
  }

  .source-status,
  .admin-status {
    font-size: .68rem;
    padding: 4px 8px;
    border-radius: 20px;
    background: rgba(70,180,130,.13);
    white-space: nowrap;
  }

  .admin-status {
    background: rgba(180,150,80,.15);
  }

  .source-version {
    font-size: .8rem;
  }

  .source-card details {
    margin-top: 12px;
    font-size: .82rem;
  }

  .source-card summary {
    cursor: pointer;
  }

  .source-card ul {
    padding-left: 18px;
  }

  .source-card li small {
    opacity: .6;
    margin-left: 6px;
  }

  .sources-empty,
  .admin-warning,
  .sources-error,
  .source-note {
    font-size: .84rem;
  }

  .sources-empty,
  .source-note {
    opacity: .7;
  }

  .sources-error {
    color: #ff8585;
  }

  .admin-heading,
  .problems-heading {
    margin-top: 30px !important;
  }

  .admin-warning {
    padding: 10px 12px;
    border-left: 3px solid #c49a52;
    background: rgba(196,154,82,.08);
    opacity: .8;
  }

  .problem-card {
    border-color: rgba(220,100,100,.3);
  }

  .problem-status {
    display: inline-block;
    font-size: .72rem;
    color: #ff9999;
  }

  .problem-repository {
    overflow-wrap: anywhere;
    font-size: .78rem !important;
  }

  @media(max-width:560px) {
    .nova-sources {
      padding: 16px;
    }

    .sources-heading {
      align-items: flex-start;
      flex-direction: column;
    }
  }
</style>
