<script lang="ts">
  import { onMount } from 'svelte';
  type Health = {
    service: string;
    version: string;
    status: string;
    model_loaded: boolean;
    model_error: string | null;
    memory_entries: number;
    categories: Record<string, number>;
    data_directory: string;
  };
  type Prediction = { prediction: string; confidence: number };

  const endpoint = 'http://127.0.0.1:8765';
  let health: Health | null = null;
  let text = '';
  let prediction: Prediction | null = null;
  let busy = false;
  let error = '';
  let checkedAt = '';
  let trainingText = '';
  let category = 'CHAT_GENERAL';
  let source = 'NOVA Admin';
  let trainingMessage = '';

  async function refresh() {
    busy = true;
    error = '';
    try {
      const response = await fetch(`${endpoint}/health`, { signal: AbortSignal.timeout(2500) });
      if (!response.ok) throw new Error(`Service HTTP ${response.status}`);
      health = await response.json() as Health;
      checkedAt = new Date().toLocaleTimeString('fr-FR');
    } catch (e) {
      health = null;
      error = 'Service local introuvable. Lance nova-ai/service.py sur cet ordinateur.';
    } finally {
      busy = false;
    }
  }

  async function testPrediction() {
    if (!text.trim()) return;
    busy = true;
    error = '';
    prediction = null;
    try {
      const response = await fetch(`${endpoint}/predict`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: text.trim() }),
        signal: AbortSignal.timeout(5000)
      });
      const result = await response.json() as Prediction & { error?: string };
      if (!response.ok) throw new Error(result.error || `Service HTTP ${response.status}`);
      prediction = result;
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }

  async function addKnowledge() {
    if (!trainingText.trim()) return;
    busy = true;
    error = '';
    trainingMessage = '';
    try {
      const response = await fetch(`${endpoint}/ingest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: trainingText.trim(), category, source: source.trim() || 'NOVA Admin' }),
        signal: AbortSignal.timeout(10000)
      });
      const result = await response.json() as { added?: number; error?: string };
      if (!response.ok) throw new Error(result.error || `Service HTTP ${response.status}`);
      trainingMessage = `${result.added || 0} bloc(s) ajouté(s) à la mémoire locale.`;
      trainingText = '';
      await refresh();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }

  async function reloadModel() {
    busy = true;
    error = '';
    trainingMessage = '';
    try {
      const response = await fetch(`${endpoint}/reload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
        signal: AbortSignal.timeout(10000)
      });
      const result = await response.json() as { model_loaded?: boolean; model_error?: string };
      if (!response.ok || !result.model_loaded) throw new Error(result.model_error || 'Le modèle n’a pas pu être rechargé.');
      trainingMessage = 'Modèle local rechargé.';
      await refresh();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }

  async function trainModel() {
    busy = true;
    error = '';
    trainingMessage = '';
    try {
      const response = await fetch(`${endpoint}/train`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
        signal: AbortSignal.timeout(120000)
      });
      const result = await response.json() as { training_entries?: number; categories?: string[]; error?: string };
      if (!response.ok) throw new Error(result.error || `Service HTTP ${response.status}`);
      trainingMessage = `Modèle entraîné sur ${result.training_entries || 0} entrées et ${result.categories?.length || 0} catégories.`;
      prediction = null;
      await refresh();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }

  function formatCategories(categories: Record<string, number>) {
    return Object.entries(categories).map(([name, count]) => `${name} : ${count}`).join(' · ');
  }

  onMount(() => { void refresh(); });
</script>

<section class="ai-panel">
  <header class="ai-head">
    <div>
      <span class="eyebrow">NOVA AI · BÊTA LOCALE</span>
      <h3>Laboratoire IA</h3>
      <p>Connexion au moteur IA exécuté sur cet ordinateur. Aucun fournisseur externe.</p>
    </div>
    <button class="secondary-button" disabled={busy} onclick={refresh}>{busy ? 'Vérification…' : '↻ Vérifier'}</button>
  </header>

  {#if health}
    <div class="ai-status">
      <span class:online={health.status === 'online'} class="status-dot"></span>
      <strong>{health.status === 'online' ? 'Service local connecté' : 'Service indisponible'}</strong>
      <small>Version {health.version}</small>
    </div>
    <div class="ai-stats">
      <article><small>Modèle chargé</small><strong>{health.model_loaded ? 'Oui' : 'Non'}</strong></article>
      <article><small>Entrées en mémoire</small><strong>{health.memory_entries.toLocaleString('fr-FR')}</strong></article>
      <article><small>Catégories</small><strong>{Object.keys(health.categories || {}).length}</strong></article>
    </div>
    {#if !health.model_loaded}<p class="ai-warning">{health.model_error || 'Aucun modèle entraîné.'}</p>{/if}
    {#if Object.keys(health.categories || {}).length}
      <p class="ai-muted">{formatCategories(health.categories)}</p>
    {/if}
    <p class="ai-muted">Données locales : <code>{health.data_directory}</code></p>
  {:else}
    <div class="ai-offline"><strong>Service local non connecté</strong><p>Le moteur Python doit être lancé sur le même ordinateur que NOVA.</p></div>
  {/if}

  {#if health}
    <div class="ai-trainer">
      <h4>Atelier d'apprentissage</h4>
      <p class="ai-muted">Ajoute un exemple à la mémoire locale, puis entraîne le classificateur. Tu peux aussi recharger un modèle entraîné avec ton Atelier IA Linux. Les données ne quittent pas cet ordinateur.</p>
      <label for="nova-ai-category">Catégorie</label>
      <select id="nova-ai-category" bind:value={category}>
        <option value="OPTIMISATION_PC">OPTIMISATION_PC</option>
        <option value="GUIDE_JEU">GUIDE_JEU</option>
        <option value="DIAGNOSTIC_FPS">DIAGNOSTIC_FPS</option>
        <option value="CHAT_GENERAL">CHAT_GENERAL</option>
      </select>
      <label for="nova-ai-source">Source</label>
      <input id="nova-ai-source" bind:value={source} maxlength="512" />
      <label for="nova-ai-training-text">Texte à apprendre</label>
      <textarea id="nova-ai-training-text" bind:value={trainingText} maxlength="50000" placeholder="Colle ici un texte à ajouter à la mémoire…"></textarea>
      <div class="ai-actions">
        <button class="secondary-button" disabled={busy || !trainingText.trim()} onclick={addKnowledge}>Ajouter à la mémoire</button>
        <button class="primary-button" disabled={busy || !health.memory_entries || Object.keys(health.categories || {}).length < 2} onclick={trainModel}>Entraîner le modèle</button>
        <button class="secondary-button" disabled={busy} onclick={reloadModel}>Recharger le modèle de l'Atelier Linux</button>
      </div>
      {#if trainingMessage}<p class="ai-success">{trainingMessage}</p>{/if}
    </div>
  {/if}

  <div class="ai-test">
    <label for="nova-ai-test">Tester une classification</label>
    <textarea id="nova-ai-test" bind:value={text} maxlength="10000" placeholder="Écris un texte à classer…"></textarea>
    <button class="primary-button" disabled={busy || !text.trim() || !health?.model_loaded} onclick={testPrediction}>Tester le modèle</button>
    {#if prediction}
      <div class="ai-result"><strong>Catégorie : {prediction.prediction}</strong><span>Confiance estimée : {prediction.confidence.toFixed(1)} %</span></div>
    {/if}
  </div>
  {#if error}<p class="ai-error">{error}</p>{/if}
  {#if checkedAt}<p class="ai-muted">Dernière vérification : {checkedAt}</p>{/if}
</section>

<style>
  .ai-panel{display:grid;gap:14px}.ai-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}.ai-head h3{margin:5px 0}.ai-head p,.ai-muted{color:var(--muted,#94a3b8);font-size:.82rem;line-height:1.5}.ai-status{display:flex;align-items:center;gap:9px}.ai-status small{color:var(--muted,#94a3b8);margin-left:auto}.status-dot{width:9px;height:9px;border-radius:50%;background:#ef4444}.status-dot.online{background:#22c55e}.ai-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}.ai-stats article{padding:12px;border:1px solid var(--border,#263244);border-radius:10px}.ai-stats small{display:block;color:var(--muted,#94a3b8);font-size:.75rem}.ai-stats strong{display:block;margin-top:5px;font-size:1.2rem}.ai-offline,.ai-warning,.ai-error{padding:12px;border-radius:9px;background:#3b2b14;color:#fde68a;font-size:.84rem}.ai-offline p{margin:5px 0 0}.ai-error{background:#451a1a;color:#fecaca}.ai-trainer{display:grid;gap:9px;padding-top:14px;border-top:1px solid var(--border,#263244)}.ai-trainer h4{margin:0}.ai-trainer label{font-size:.82rem;font-weight:600}.ai-trainer input,.ai-trainer select{width:100%;padding:10px;border:1px solid var(--border,#334155);border-radius:8px;background:var(--input,#0b1220);color:inherit}.ai-actions{display:flex;gap:8px;flex-wrap:wrap}.ai-success{padding:10px;border-radius:8px;background:#123524;color:#bbf7d0;font-size:.82rem}.ai-test{display:grid;gap:9px}.ai-test label{font-size:.85rem;font-weight:600}.ai-test textarea,.ai-trainer textarea{width:100%;min-height:100px;resize:vertical;padding:11px;border:1px solid var(--border,#334155);border-radius:9px;background:var(--input,#0b1220);color:inherit;font:inherit}.ai-result{display:grid;gap:4px;padding:12px;border:1px solid #166534;border-radius:9px;background:#123524;color:#bbf7d0}.ai-result span{font-size:.82rem}@media(max-width:600px){.ai-head{flex-direction:column;align-items:stretch}.ai-stats{grid-template-columns:1fr}}
</style>
