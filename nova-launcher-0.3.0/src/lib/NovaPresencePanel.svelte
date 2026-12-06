<script lang="ts">
  import { onMount } from 'svelte';
  import {
    fetchActiveUsers,
    isPresenceConfigured,
    sendPresenceHeartbeat
  } from './presence';

  const CONSENT_KEY = 'nova-presence-consent-v1';
  let enabled = false;
  let activeUsers: number | null = null;
  let loading = false;
  let message = '';
  let timer: ReturnType<typeof setInterval> | undefined;

  $: configured = isPresenceConfigured();

  async function refresh() {
    if (!enabled || !configured || loading) return;
    loading = true;
    try {
      await sendPresenceHeartbeat();
      activeUsers = await fetchActiveUsers();
      message = '';
    } catch (error) {
      message = error instanceof Error ? error.message : 'Compteur indisponible.';
    } finally {
      loading = false;
    }
  }

  function stop() {
    if (timer) clearInterval(timer);
    timer = undefined;
  }

  function start() {
    stop();
    if (!enabled || !configured) return;
    void refresh();
    timer = setInterval(() => void refresh(), 60_000);
  }

  function changeConsent(value: boolean) {
    enabled = value;
    localStorage.setItem(CONSENT_KEY, value ? 'true' : 'false');
    if (!value) {
      stop();
      activeUsers = null;
      message = 'Le partage de présence est désactivé sur cet appareil.';
    } else {
      message = '';
      start();
    }
  }

  onMount(() => {
    enabled = localStorage.getItem(CONSENT_KEY) === 'true';
    if (enabled) start();
    return stop;
  });
</script>

<section class="presence-card">
  <div class="presence-heading">
    <div>
      <span class="presence-eyebrow">COMMUNAUTÉ NOVA</span>
      <h2>Utilisateurs actuellement actifs</h2>
      <p>Un utilisateur est compté comme actif si NOVA a envoyé un signal au cours des 5 dernières minutes.</p>
    </div>
    <div class="presence-number">
      {#if enabled && configured}
        {activeUsers === null ? '—' : activeUsers}
      {:else}
        <span>—</span>
      {/if}
    </div>
  </div>

  {#if !configured}
    <p class="presence-message">Compteur en attente de configuration : ajoute les identifiants de ton projet Supabase dans le fichier <code>.env</code>.</p>
  {:else}
    <label class="presence-consent">
      <input type="checkbox" checked={enabled} onchange={(event) => changeConsent(event.currentTarget.checked)} />
      <span>Autoriser NOVA à envoyer un identifiant aléatoire temporaire pour compter ma session active.</span>
    </label>
    {#if message}
      <p class="presence-message">{message}</p>
    {:else if enabled}
      <p class="presence-message">{loading ? 'Mise à jour du compteur…' : 'Partage activé · actualisation automatique toutes les minutes.'}</p>
    {:else}
      <p class="presence-message">Le compteur est désactivé tant que tu ne donnes pas ton accord.</p>
    {/if}
  {/if}
</section>

<style>
  .presence-card{margin:28px 0;padding:22px 24px;border:1px solid rgba(140,150,180,.18);border-radius:14px;background:rgba(20,30,46,.7)}
  .presence-heading{display:flex;align-items:center;justify-content:space-between;gap:20px}
  .presence-eyebrow{font-size:.65rem;letter-spacing:.16em;color:#83dceb;font-weight:800}
  .presence-heading h2{margin:7px 0;font-size:1.08rem}
  .presence-heading p,.presence-message{margin:0;color:#91a0b3;font-size:.78rem;line-height:1.55}
  .presence-number{min-width:72px;text-align:right;font-size:2rem;font-weight:800;color:#9ceaf5;font-variant-numeric:tabular-nums}
  .presence-consent{display:flex;align-items:flex-start;gap:10px;margin-top:18px;color:#c4cfdd;font-size:.78rem;line-height:1.5}
  .presence-consent input{margin-top:3px;accent-color:#83dceb}
  .presence-message{margin-top:12px}
  @media(max-width:560px){.presence-card{padding:18px}.presence-heading{align-items:flex-start}.presence-number{font-size:1.6rem;min-width:44px}}
</style>
