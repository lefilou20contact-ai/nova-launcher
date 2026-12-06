
<script lang="ts">
  import { onMount } from 'svelte';
  import { invoke, isTauri } from '@tauri-apps/api/core';

  type UpdateInfo = {
    currentVersion: string;
    latestVersion: string;
    updateAvailable: boolean;
    downloadUrl: string;
    releaseUrl: string;
    notes: string;
  };

  let update: UpdateInfo | null = null;
  let loading = false;
  let error = '';
  let native = false;

  async function checkUpdate() {
    if (loading) return;

    loading = true;
    error = '';

    try {
      native = await isTauri();

      if (!native) {
        error = 'La vérification est disponible dans la version bureau.';
        return;
      }

      update = await invoke<UpdateInfo>('check_nova_update');
    } catch (e) {
      error = String(e);
      update = null;
    } finally {
      loading = false;
    }
  }

  async function downloadUpdate() {
    try {
      await invoke('open_nova_update_download');
    } catch (e) {
      error = String(e);
    }
  }

  onMount(() => {
    void checkUpdate();
  });
</script>

<section class="update-card">
  <div class="update-heading">
    <div>
      <span class="eyebrow">MISES À JOUR</span>
      <h2>Version de NOVA</h2>
      <p>Vérification depuis le serveur officiel NOVA.</p>
    </div>

    <button
      class="secondary-button"
      onclick={checkUpdate}
      disabled={loading}
    >
      {loading ? 'Vérification…' : 'Vérifier'}
    </button>
  </div>

  {#if error}
    <p class="update-error">{error}</p>
  {:else if update}
    <div class="update-version">
      <span>Version installée</span>
      <strong>{update.currentVersion}</strong>
    </div>

    <div class="update-version">
      <span>Dernière version</span>
      <strong>{update.latestVersion}</strong>
    </div>

    {#if update.updateAvailable}
      <div class="update-available">
        <strong>Une nouvelle version est disponible.</strong>
        <p>{update.notes || 'Consultez la publication pour connaître les changements.'}</p>

        <button class="primary-button" onclick={downloadUpdate}>
          Télécharger le paquet .deb
        </button>

        <a href={update.releaseUrl} target="_blank" rel="noopener noreferrer">
          Consulter les notes de version
        </a>
      </div>
    {:else}
      <p class="update-current">
        NOVA est à jour.
      </p>
    {/if}
  {:else if loading}
    <p>Connexion au serveur de mises à jour…</p>
  {/if}
</section>

<style>
  .update-card {
    margin: 18px 0;
    padding: 24px;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--surface);
  }

  .update-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    margin-bottom: 20px;
  }

  .update-heading h2 {
    margin: 0 0 6px;
    font-size: 1rem;
  }

  .update-heading p,
  .update-card p {
    color: var(--muted);
    font-size: .8rem;
  }

  .update-version {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 0;
    border-top: 1px solid var(--border);
    color: var(--muted);
    font-size: .82rem;
  }

  .update-version strong {
    color: var(--text);
  }

  .update-available {
    margin-top: 16px;
    padding: 16px;
    border-radius: 9px;
    background: rgba(112,213,234,.08);
  }

  .update-available p {
    line-height: 1.5;
  }

  .update-available a {
    display: block;
    margin-top: 13px;
    color: var(--accent);
    font-size: .8rem;
  }

  .update-current {
    margin: 15px 0 0;
    color: #8cdbb5 !important;
  }

  .update-error {
    color: #ff9999 !important;
    overflow-wrap: anywhere;
  }

  @media(max-width: 560px) {
    .update-heading {
      align-items: flex-start;
      flex-direction: column;
    }
  }
</style>
