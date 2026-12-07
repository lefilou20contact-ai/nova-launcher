<script lang="ts">
  import { onMount } from 'svelte';
  import { invoke, isTauri } from '@tauri-apps/api/core';

  type UpdateInfo = {
    currentVersion: string;
    latestVersion: string;
    updateAvailable: boolean;
    debUrl: string;
    releaseUrl: string;
    notes: string;
  };

  let info: UpdateInfo | null = null;
  let dismissed = false;
  let error = '';

  async function checkOnStartup() {
    try {
      if (!(await isTauri())) return;
      if (!/Linux/i.test(navigator.userAgent) || /Android/i.test(navigator.userAgent)) return;
      const result = await invoke<UpdateInfo>('check_nova_update');
      if (result.updateAvailable) info = result;
    } catch (e) {
      // Une absence de connexion ou de release ne doit pas bloquer le démarrage.
      error = String(e);
    }
  }

  async function download() {
    if (!info) return;
    try {
      await invoke('open_nova_update_download', { url: info.debUrl });
    } catch (e) {
      error = String(e);
    }
  }

  onMount(() => { void checkOnStartup(); });
</script>

{#if info && !dismissed}
  <section class="update-notice" aria-live="polite">
    <div>
      <strong>NOVA {info.latestVersion} est disponible.</strong>
      <p>Version installée : {info.currentVersion}. Télécharge le paquet .deb pour mettre à jour.</p>
    </div>
    <div class="notice-actions">
      <button class="notice-download" onclick={download}>Télécharger</button>
      <button class="notice-dismiss" aria-label="Fermer" onclick={() => dismissed = true}>×</button>
    </div>
  </section>
{/if}
{#if error}
  <!-- Le contrôle automatique reste silencieux si le réseau est indisponible. -->
{/if}

<style>
  .update-notice{display:flex;align-items:center;justify-content:space-between;gap:16px;margin:14px 0;padding:13px 15px;border:1px solid rgba(112,213,234,.25);border-radius:10px;background:rgba(37,103,121,.15)}
  .update-notice strong{color:#a9eff9;font-size:.84rem}
  .update-notice p{margin:5px 0 0;color:#9eafbf;font-size:.75rem}
  .notice-actions{display:flex;align-items:center;gap:8px;flex-shrink:0}
  .notice-download{padding:9px 12px;border:0;border-radius:7px;background:#83dceb;color:#07151e;font-size:.76rem;font-weight:700;cursor:pointer}
  .notice-dismiss{width:30px;height:30px;border:0;border-radius:7px;background:transparent;color:#9eafbf;font-size:1.2rem;cursor:pointer}
  @media(max-width:560px){.update-notice{align-items:flex-start;flex-direction:column}.notice-actions{width:100%;justify-content:flex-end}}
</style>
