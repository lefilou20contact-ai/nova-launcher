<script lang="ts">
  import { catalog } from './store.svelte.ts';
</script>

{#if catalog.error}
  <div class="n err" role="alert"><span>{catalog.error}</span><button aria-label="Fermer" onclick={() => (catalog.error = '')}>×</button></div>
{/if}
{#if catalog.notice}
  <div class="n ok" role="status"><span>{catalog.notice}</span><button aria-label="Fermer" onclick={() => (catalog.notice = '')}>×</button></div>
{/if}

<style>
  .n { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; margin: 0 0 12px; padding: 11px 14px; border-radius: 10px; font-size: .8rem; line-height: 1.45; overflow-wrap: anywhere; }
  .err { border: 1px solid rgba(255, 133, 133, .35); background: rgba(255, 133, 133, .07); color: #ffb0b0; }
  .ok { border: 1px solid rgba(131, 220, 235, .3); background: rgba(131, 220, 235, .06); color: #bfeaf2; }
  button { background: none; border: 0; color: inherit; font-size: 1.1rem; line-height: 1; padding: 0 2px; }
</style>
