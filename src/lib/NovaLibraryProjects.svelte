<script lang="ts">
  import { onMount } from 'svelte';
  import sourcesConfig from '../../config/nova-sources.json';
  import { invoke, isTauri } from '@tauri-apps/api/core';
  import {
    scanNovaSources,
    visibleInLibrary,
    type NovaRegistryEntry
  } from './manifestRegistry';

  const repositories: string[] = sourcesConfig.repositories;

  let entries: NovaRegistryEntry[] = [];
  let loading = true;
  let error = '';
  let platform = '';
  let architecture = '';
  let platformLabel = 'votre système';
  $: projects = visibleInLibrary(entries);


  function detectPlatform() {
    const ua = navigator.userAgent;
    if (/aarch64|arm64/i.test(ua)) architecture = 'aarch64';
    else if (/x86_64|Win64|x64|WOW64|amd64/i.test(ua)) architecture = 'x86_64';

    if (/Windows/i.test(ua)) {
      platform = 'windows';
      platformLabel = 'Windows';
    } else if (/Macintosh|Mac OS X/i.test(ua)) {
      platform = 'macos';
      platformLabel = 'macOS';
    } else if (/Linux/i.test(ua)) {
      platform = 'linux';
      platformLabel = 'Linux';
    }
  }

  function wildcardMatches(pattern: string, filename: string): boolean {
    const escaped = pattern
      .replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '.*');
    return new RegExp(`^${escaped}$`, 'i').test(filename);
  }

  function recommendedAsset(entry: NovaRegistryEntry) {
    const config = entry.manifest.platforms?.[platform];
    if (!config) return null;
    if (config.architecture && architecture && config.architecture !== architecture) {
      return null;
    }

    const preferred = config.preferredAsset
      ? entry.assets.find(asset => wildcardMatches(config.preferredAsset!, asset.name))
      : undefined;
    const fallback = config.fallbackAsset
      ? entry.assets.find(asset => wildcardMatches(config.fallbackAsset!, asset.name))
      : undefined;

    return preferred ?? fallback ?? null;
  }

  async function downloadRecommended(entry: NovaRegistryEntry) {
    const asset = recommendedAsset(entry);
    if (asset) await downloadAsset(asset.url);
  }

  async function downloadAsset(url: string) {
    if (!url.startsWith('https://github.com/')) {
      error = 'Lien de téléchargement GitHub invalide.';
      return;
    }

    try {
      if (await isTauri()) {
        await invoke('open_external_url', { url });
      } else {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
    } catch (e) {
      error = e instanceof Error ? e.message : 'Impossible d’ouvrir le téléchargement.';
    }
  }

  async function refresh() {
    loading = true;
    error = '';
    try {
      entries = await scanNovaSources(repositories);
    } catch (e) {
      error = e instanceof Error ? e.message : 'Impossible de charger les applications NOVA.';
    } finally {
      loading = false;
    }
  }

  onMount(() => { detectPlatform(); void refresh(); });
</script>

<section class="nova-library-projects">
  <div class="project-heading">
    <div>
      <span class="project-eyebrow">APPLICATIONS DE L'ÉCOSYSTÈME</span>
      <h2>Applications NOVA</h2>
      <p>Les applications publiées pour être retrouvées dans votre bibliothèque.</p>
    </div>
    <button onclick={refresh} disabled={loading}>{loading ? 'Chargement…' : 'Actualiser'}</button>
  </div>

  {#if error}
    <p class="project-state error">{error}</p>
  {/if}
  {#if loading && projects.length === 0}
    <p class="project-state">Lecture des manifestes GitHub…</p>
  {:else if projects.length === 0}
    <p class="project-state">Aucune application déclarée pour la bibliothèque. Vérifie que le manifeste Plume contient `nova.visibility: "library"` et `nova.enabled: true`.</p>
  {:else}
    <div class="project-grid">
      {#each projects as entry (entry.manifest.id)}
        <article class="project-card">
          <div class="project-logo">
            {#if entry.manifest.iconUrl}
              <img src={entry.manifest.iconUrl} alt={`Logo ${entry.manifest.name}`} />
            {:else}
              <span>◇</span>
            {/if}
          </div>
          <div class="project-copy">
            <div class="project-title-line">
              <h3>{entry.manifest.name}</h3>
              <span>{entry.latestVersion || 'Sans release'}</span>
            </div>
            <p>{entry.manifest.description || 'Aucune description publiée.'}</p>
            {#if entry.status === 'error' && entry.message}
              <p class="project-hint">GitHub temporairement indisponible : {entry.message}</p>
            {:else if entry.status === 'no-release'}
              <p class="project-hint">Aucune release publiée pour le moment.</p>
            {/if}
            {#if recommendedAsset(entry)}
              <button
                class="project-download"
                onclick={() => downloadRecommended(entry)}
              >
                Télécharger pour {platformLabel} · {recommendedAsset(entry)?.name}
              </button>
            {:else if entry.assets.length > 0}
              <p class="project-hint">Aucun installateur recommandé n’est configuré pour {platformLabel}. Les fichiers disponibles sont listés ci-dessous.</p>
            {/if}
            <div class="project-links">
              {#if entry.releaseUrl}
                <a href={entry.releaseUrl} target="_blank" rel="noopener noreferrer">Voir la version ↗</a>
              {/if}
              {#if entry.assets.length > 0}
                {#each entry.assets as asset (asset.url)}
                  <button class="project-asset-link" onclick={() => downloadAsset(asset.url)}>Télécharger {asset.name} ↗</button>
                {/each}
              {/if}
              {#if entry.manifest.homepage}
                <a href={entry.manifest.homepage} target="_blank" rel="noopener noreferrer">Site du projet ↗</a>
              {/if}
            </div>
          </div>
        </article>
      {/each}
    </div>
  {/if}
</section>

<style>
  .nova-library-projects{margin:38px 0 30px}
  .project-heading{display:flex;align-items:center;justify-content:space-between;gap:14px;margin-bottom:16px}
  .project-eyebrow{font-size:.65rem;letter-spacing:.15em;font-weight:800;color:#83dceb}
  .project-heading h2{margin:6px 0;font-size:1.35rem}
  .project-heading p,.project-state{margin:0;color:#8492a7;font-size:.8rem;line-height:1.55}
  .project-heading button{padding:9px 13px;border:1px solid rgba(150,160,190,.3);border-radius:8px;background:#162235;color:#e9eef7;cursor:pointer}
  .project-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(270px,1fr));gap:13px}
  .project-card{display:flex;gap:15px;min-width:0;padding:16px;border:1px solid rgba(255,255,255,.075);border-radius:12px;background:rgba(16,25,39,.85)}
  .project-logo{width:58px;height:58px;flex:0 0 58px;display:grid;place-items:center;overflow:hidden;border-radius:13px;background:rgba(112,213,234,.1);color:#83dceb;font-size:1.7rem}
  .project-logo img{width:100%;height:100%;object-fit:cover}
  .project-copy{min-width:0;flex:1}
  .project-title-line{display:flex;align-items:center;justify-content:space-between;gap:8px}
  .project-title-line h3{margin:0;font-size:.95rem}
  .project-title-line span{color:#8fa4b8;font-size:.68rem;white-space:nowrap}
  .project-copy p{margin:8px 0;color:#9aa8b8;font-size:.78rem;line-height:1.5}
  .project-links{display:flex;flex-wrap:wrap;gap:8px 14px}
  .project-links a,.project-asset-link{color:#9ceaf5;font-size:.75rem;text-decoration:none}
  .project-links a:hover,.project-asset-link:hover{text-decoration:underline}
  .project-download{display:block;width:100%;margin:12px 0;padding:10px 12px;border:0;border-radius:8px;background:linear-gradient(110deg,#7467ee,#3997e8);color:#fff;font:inherit;font-size:.76rem;font-weight:700;text-align:left;overflow-wrap:anywhere;cursor:pointer}
  .project-asset-link{padding:0;border:0;background:transparent;cursor:pointer}
  .project-hint{font-size:.72rem!important;color:#9aa8b8!important}
  .project-state{padding:15px;border:1px dashed rgba(139,160,185,.2);border-radius:10px}
  .project-state.error{color:#ffaaaa}
  @media(max-width:560px){.project-heading{align-items:flex-start;flex-direction:column}.project-card{gap:11px}.project-logo{width:48px;height:48px;flex-basis:48px}}
</style>
