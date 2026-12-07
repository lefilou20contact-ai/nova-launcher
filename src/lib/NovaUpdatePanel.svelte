<script lang="ts">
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
  let checking = false;
  let error = '';
  let native = false;
  let platformNotice = '';

  async function check() {
    checking = true;
    error = '';
    try {
      native = await isTauri();
      platformNotice = '';
      if (!native) {
        platformNotice = 'La vérification des mises à jour .deb est disponible dans la version bureau Linux.';
        return;
      }
      if (!/Linux/i.test(navigator.userAgent) || /Android/i.test(navigator.userAgent)) {
        platformNotice = 'Le contrôle automatique du paquet .deb est réservé à Linux. Pour Windows et macOS, utilisez les installateurs de GitHub Releases.';
        return;
      }
      info = await invoke<UpdateInfo>('check_nova_update');
    } catch (e) {
      error = String(e);
    } finally {
      checking = false;
    }
  }

  async function download() {
    if (!info?.debUrl) return;
    try {
      await invoke('open_nova_update_download', { url: info.debUrl });
    } catch (e) {
      error = String(e);
    }
  }
</script>

<section class="update-card">
  <div class="update-top">
    <div>
      <span class="update-eyebrow">MISES À JOUR</span>
      <h2>Version de NOVA</h2>
      <p>Les mises à jour Linux sont distribuées au format .deb.</p>
    </div>
    <button class="update-button" disabled={checking} onclick={check}>
      {checking ? 'Vérification…' : 'Vérifier'}
    </button>
  </div>

  {#if platformNotice}
    <p class="update-hint">{platformNotice}</p>
  {:else if info}
    <div class="update-result">
      <div><span>Version installée</span><strong>{info.currentVersion}</strong></div>
      <div><span>Dernière version</span><strong>{info.latestVersion}</strong></div>
      {#if info.updateAvailable}
        <p class="update-available">Une nouvelle version est disponible.</p>
        <button class="update-download" onclick={download}>Télécharger le paquet .deb</button>
      {:else}
        <p class="update-current">NOVA est à jour.</p>
      {/if}
      {#if info.notes}<p class="update-notes">{info.notes}</p>{/if}
      {#if info.releaseUrl}<a href={info.releaseUrl} target="_blank" rel="noopener noreferrer">Voir les notes de version ↗</a>{/if}
    </div>
  {:else}
    <p class="update-hint">La vérification utilise le fichier HTTPS latest.json publié sur GitHub Pages.</p>
  {/if}
  {#if error}<p class="update-error">{error}</p>{/if}
</section>

<style>
  .update-card{margin-bottom:18px;padding:24px;border:1px solid rgba(140,150,180,.18);border-radius:12px;background:#101927}
  .update-top{display:flex;align-items:center;justify-content:space-between;gap:16px}
  .update-eyebrow{font-size:.65rem;letter-spacing:.16em;color:#83dceb;font-weight:800}
  .update-top h2{margin:7px 0;font-size:1rem}
  .update-top p,.update-hint,.update-notes{margin:0;color:#8492a7;font-size:.78rem;line-height:1.55}
  .update-button,.update-download{border:1px solid rgba(150,160,190,.3);border-radius:8px;padding:10px 14px;background:#1a2a3e;color:#e9eef7;cursor:pointer}
  .update-download{margin-top:8px;background:#83dceb;color:#07151e;border:0;font-weight:700}
  .update-result{margin-top:20px;padding-top:16px;border-top:1px solid rgba(255,255,255,.07)}
  .update-result>div{display:flex;justify-content:space-between;padding:6px 0;font-size:.8rem}
  .update-result>div span{color:#8492a7}
  .update-result>div strong{color:#e9eef7}
  .update-available,.update-current{font-size:.82rem;font-weight:700}
  .update-available{color:#9ce7c7}.update-current{color:#9ceaf5}
  .update-notes{margin:10px 0}
  .update-result a{color:#9ceaf5;font-size:.8rem}
  .update-error{margin:12px 0 0;color:#ffaaaa;font-size:.78rem}
  @media(max-width:560px){.update-top{align-items:flex-start;flex-direction:column}}
</style>
