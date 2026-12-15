<script lang="ts">
  import { cancelInstall, catalog, initCatalog, isBusy } from './catalog/store.svelte.ts';
  import { onMount } from 'svelte';

  const active = $derived(Object.values(catalog.transfers).filter((t) => isBusy(t.appId)));

  const labels: Record<string, string> = {
    done: 'Installée',
    'handed-off': 'Installateur ouvert (à terminer manuellement)',
    error: 'Échec',
    cancelled: 'Annulée',
    downloading: 'Téléchargement',
    verifying: 'Vérification',
    installing: 'Installation'
  };

  const pct = (r: number, t: number) => (t > 0 ? Math.min(100, Math.round((r / t) * 100)) : null);

  onMount(() => void initCatalog());
</script>

<section class="dl">
  {#if active.length === 0 && catalog.history.length === 0}
    <div class="empty">
      <h3>Aucun transfert pour le moment</h3>
      <p>Les installations lancées depuis « Découvrir » apparaissent ici avec leur progression réelle. L’historique couvre la session en cours.</p>
    </div>
  {/if}

  {#if active.length > 0}
    <h3>En cours</h3>
    {#each active as t (t.appId)}
      {@const p = pct(t.received, t.total)}
      <div class="row">
        <div class="info"><strong>{t.name}</strong> <small>{t.version} · {t.assetName}</small></div>
        <div class="bar"><i style={`width:${p ?? 100}%`}></i></div>
        <div class="state">{labels[t.phase]}{p !== null && t.phase === 'downloading' ? ` · ${p} %` : ''} — {t.message}
          {#if t.phase === 'downloading'}<button class="link" onclick={() => cancelInstall(t.appId)}>Annuler</button>{/if}
        </div>
      </div>
    {/each}
  {/if}

  {#if catalog.history.length > 0}
    <h3>Terminés (session en cours)</h3>
    {#each catalog.history as t, i (t.appId + i)}
      <div class="row" class:bad={t.phase === 'error'}>
        <div class="info"><strong>{t.name}</strong> <small>{t.version} · {t.assetName}</small></div>
        <div class="state">{labels[t.phase] ?? t.phase} — {t.message}</div>
      </div>
    {/each}
  {/if}
</section>

<style>
  h3 { margin: 22px 0 10px; font-size: 1rem; }
  .row { display: grid; gap: 6px; padding: 13px 15px; margin-bottom: 8px; border: 1px solid var(--border); border-radius: 10px; background: rgba(16, 25, 39, .85); }
  .row.bad { border-color: rgba(255, 133, 133, .35); }
  small { color: var(--muted); }
  .state { font-size: .76rem; color: #9aa8b8; overflow-wrap: anywhere; }
  .bar { height: 6px; border-radius: 6px; background: #0c1725; overflow: hidden; }
  .bar i { display: block; height: 100%; background: var(--accent); }
  .link { background: none; border: 0; color: var(--accent); text-decoration: underline; font-size: .76rem; margin-left: 8px; }
  .empty { padding: 34px 20px; text-align: center; border: 1px dashed rgba(139, 160, 185, .25); border-radius: 12px; color: var(--muted); font-size: .84rem; }
  .empty h3 { margin: 0 0 6px; color: var(--text); }
  .empty p { margin: 0; }
</style>
