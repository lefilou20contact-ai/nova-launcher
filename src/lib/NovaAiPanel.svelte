<script lang="ts">
  import { onMount } from 'svelte';
  import { readAdminSession, callNovaAi, uploadNovaAiModel } from './admin';

  type Memory = { id: number; content: string; category: string; source: string; tags: string[]; created_at: string };
  type Model = { id: string; name: string; version: string; storage_path: string; status: string; metadata: Record<string, unknown>; created_at: string };
  type Policy = { role: string; config: Record<string, unknown>; updated_at: string };
  type Stats = { memory_entries: number; models: number; events: number; role: string };
  type ChatMessage = { role: 'user' | 'assistant'; content: string };
  type TrainingJob = { id: string; status: string; base_model: string; training_config: Record<string, unknown>; adapter_storage_path: string | null; error_summary: string | null; created_at: string };
  type Provider = { id: string; provider_key: string; display_name: string; model: string; base_url: string | null; enabled: boolean; created_at: string };

  let token = '';
  let stats: Stats | null = null;
  let memories: Memory[] = [];
  let models: Model[] = [];
  let policies: Policy[] = [];
  let events: Array<{id:number; action:string; created_at:string; details:Record<string,unknown>}> = [];
  let role = 'owner';
  let policyText = '{"core_safety":true,"freedom_level":"advanced","refusal_style":"explain","tools_access":false}';
  let category = 'CHAT_GENERAL';
  let source = 'NOVA Admin';
  let trainingText = '';
  let selectedFile: File | null = null;
  let modelName = '';
  let modelVersion = '0.1.0';
  let chatInput = '';
  let chatMessages: ChatMessage[] = [];
  let sending = false;
  let busy = false;
  let error = '';
  let message = '';
  let checkedAt = '';
  let chatStatus = '';
  let trainingExamples = '[{"instruction":"Réponds en français de façon claire.","input":"Bonjour NOVA","output":"Bonjour ! Comment puis-je t’aider ?"},{"instruction":"Explique simplement.","input":"Qu’est-ce qu’un launcher ?","output":"Un launcher est une application qui permet de gérer et lancer d’autres applications ou jeux."}]';
  let trainingJobs: TrainingJob[] = [];
  let providers: Provider[] = [];
  let selectedProviderId = '';
  let externalProviderConsent = false;
  let providerKey = 'openai';
  let providerName = 'OpenAI';
  let providerModel = 'gpt-4.1-mini';
  let providerApiKey = '';
  let providerBaseUrl = '';
  let providerBusy = false;

  function friendlyError(value: unknown) {
    return value instanceof Error ? value.message : String(value);
  }

  async function invoke(action: string, extra: Record<string, unknown> = {}) {
    if (!token) throw new Error('Session NOVA expirée. Reconnecte-toi au panneau administrateur.');
    return await callNovaAi(token, { action, ...extra });
  }

  async function refresh() {
    busy = true; error = ''; message = '';
    try {
      const [health, memoryResult, modelResult, policyResult, eventResult, trainingResult, providerResult] = await Promise.all([
        invoke('stats'), invoke('memory_list', { limit: 50 }), invoke('model_list'),
        invoke('policy_list'), invoke('event_list'), invoke('training_list'), invoke('provider_list')
      ]);
      stats = health as Stats;
      if (policyResult.role === 'admin' && role === 'owner') role = 'admin';
      memories = memoryResult.entries ?? [];
      models = modelResult.models ?? [];
      policies = policyResult.policies ?? [];
      events = eventResult.events ?? [];
      trainingJobs = trainingResult.jobs ?? [];
      providers = providerResult.providers ?? [];
      if (selectedProviderId && !providers.some((item) => item.id === selectedProviderId)) selectedProviderId = '';
      if (policyResult.role) stats.role = policyResult.role;
      const current = policies.find((item) => item.role === role) ?? policies.find((item) => item.role === 'owner');
      if (current) policyText = JSON.stringify(current.config, null, 2);
      checkedAt = new Date().toLocaleTimeString('fr-FR');
    } catch (e) { error = friendlyError(e); }
    finally { busy = false; }
  }

  async function sendChat() {
    if (selectedProviderId && !externalProviderConsent) {
      error = "Confirme d'abord le partage du contexte avec le fournisseur externe.";
      return;
    }
    const content = chatInput.trim();
    if (!content || sending) return;
    chatMessages = [...chatMessages, { role: 'user', content }];
    chatInput = '';
    sending = true; error = ''; chatStatus = 'NOVA prépare le contexte…';
    try {
      const history = chatMessages.slice(-11, -1);
      const result = await invoke('chat', { message: content, history, ...(selectedProviderId ? { provider_id: selectedProviderId } : {}) });
      chatMessages = [...chatMessages, { role: 'assistant', content: result.answer }];
      chatStatus = `Modèle : ${result.model} · ${result.memories_used ?? 0} connaissance(s) retrouvée(s) dans Supabase`;
      void refresh();
    } catch (e) {
      error = friendlyError(e);
      chatStatus = '';
    } finally { sending = false; }
  }

  async function connectProvider() {
    providerBusy = true; error = ''; message = '';
    try {
      const result = await invoke('provider_save', {
        provider_key: providerKey, display_name: providerName.trim(), model: providerModel.trim(),
        api_key: providerApiKey, ...(providerKey === 'custom' ? { base_url: providerBaseUrl.trim() } : {})
      });
      providers = [result.provider, ...providers];
      selectedProviderId = result.provider.id;
      providerApiKey = '';
      message = `Connexion ${result.provider.display_name} enregistrée. La clé est chiffrée côté serveur.`;
    } catch (e) { error = friendlyError(e); }
    finally { providerBusy = false; }
  }

  async function testProvider(provider: Provider) {
    providerBusy = true; error = ''; message = '';
    try {
      const result = await invoke('provider_test', { provider_id: provider.id });
      message = `Test réussi : ${result.model} répond correctement.`;
    } catch (e) { error = friendlyError(e); }
    finally { providerBusy = false; }
  }

  async function removeProvider(provider: Provider) {
    if (!confirm(`Supprimer la connexion ${provider.display_name} ?`)) return;
    providerBusy = true; error = ''; message = '';
    try {
      await invoke('provider_delete', { id: provider.id });
      providers = providers.filter((item) => item.id !== provider.id);
      if (selectedProviderId === provider.id) selectedProviderId = '';
      message = `Connexion ${provider.display_name} supprimée.`;
    } catch (e) { error = friendlyError(e); }
    finally { providerBusy = false; }
  }

  async function startFineTune() {
    busy = true; error = ''; message = '';
    try {
      const examples = JSON.parse(trainingExamples);
      const result = await invoke('training_start', { examples, config: { method: 'lora', epochs: 1, rank: 16 } });
      message = `Tâche LoRA créée : ${result.job?.id ?? 'OK'} · ${result.examples} exemples.`;
      const refreshed = await invoke('training_list');
      trainingJobs = refreshed.jobs ?? [];
    } catch (e) { error = friendlyError(e); }
    finally { busy = false; }
  }

  async function addMemory() {
    if (!trainingText.trim()) return;
    busy = true; error = ''; message = '';
    try {
      const result = await invoke('memory_add', { content: trainingText.trim(), category, source: source.trim() || 'NOVA Admin' });
      message = `Connaissance ajoutée à Supabase (ID ${result.entry?.id ?? 'OK'}).`;
      trainingText = '';
      await refresh();
    } catch (e) { error = friendlyError(e); }
    finally { busy = false; }
  }

  async function deleteMemory(item: Memory) {
    if (!confirm(`Supprimer l'entrée mémoire ${item.id} ?`)) return;
    busy = true; error = ''; message = '';
    try { await invoke('memory_delete', { id: item.id }); message = 'Entrée supprimée.'; await refresh(); }
    catch (e) { error = friendlyError(e); }
    finally { busy = false; }
  }

  async function savePolicy() {
    busy = true; error = ''; message = '';
    try {
      const config = JSON.parse(policyText) as Record<string, unknown>;
      if (config.core_safety !== true) throw new Error('La protection fondamentale doit rester activée.');
      await invoke('policy_update', { role, config });
      message = `Règles ${role} enregistrées dans Supabase.`;
      await refresh();
    } catch (e) { error = friendlyError(e); }
    finally { busy = false; }
  }

  async function uploadModel() {
    if (!selectedFile || !modelName.trim()) return;
    busy = true; error = ''; message = '';
    let path = '';
    try {
      path = await uploadNovaAiModel(token, selectedFile);
      await invoke('model_register', {
        name: modelName.trim(), version: modelVersion.trim() || '0.1.0',
        storage_path: path, metadata: { original_filename: selectedFile.name, size: selectedFile.size }
      });
      message = 'Petit artefact archivé dans Supabase et ajouté au registre. Les poids du modèle de base restent sur le runtime privé.';
      selectedFile = null; modelName = '';
      await refresh();
    } catch (e) { error = friendlyError(e); }
    finally { busy = false; }
  }

  function onFileChange(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    selectedFile = input.files?.[0] ?? null;
  }

  function selectPolicy(nextRole: string) {
    role = nextRole;
    const current = policies.find((item) => item.role === nextRole);
    policyText = JSON.stringify(current?.config ?? { core_safety: true }, null, 2);
  }

  onMount(() => {
    token = readAdminSession()?.access_token ?? '';
    if (token) void refresh();
    else error = 'Aucune session administrateur active.';
  });
</script>

<section class="ai-panel">
  <header class="ai-head">
    <div><span class="eyebrow">NOVA AI · OPEN-WEIGHT HYBRIDE</span><h3>Laboratoire IA</h3>
      <p>Qwen3 open-weight sera exécuté sur un runtime GPU privé. Supabase conserve les comptes, rôles, connaissances, mémoire, règles et versions.</p>
    </div>
    <button class="secondary-button" disabled={busy} onclick={refresh}>{busy ? 'Chargement…' : '↻ Actualiser'}</button>
  </header>

  {#if stats}
    <div class="ai-status"><span class="status-dot online"></span><strong>Supabase connecté</strong><small>Rôle : {stats.role}</small></div>
    <div class="ai-stats">
      <article><small>Mémoires cloud</small><strong>{stats.memory_entries}</strong></article>
      <article><small>Fichiers archivés</small><strong>{stats.models}</strong></article>
      <article><small>Événements</small><strong>{stats.events}</strong></article>
    </div>
  {:else}
    <div class="ai-offline"><strong>Connexion cloud indisponible</strong><p>Vérifie ta session administrateur et la configuration Supabase de NOVA.</p></div>
  {/if}

  <section class="ai-section">
    <h4>Connexions aux fournisseurs IA</h4>
    <p class="ai-muted">Ajoute tes propres accès API. Les clés sont chiffrées dans la fonction serveur et ne sont jamais renvoyées à l'interface. NOVA natif (Qwen) reste disponible sans fournisseur externe. Avant toute connexion payante, fais vérifier la facturation et les plafonds par l'adulte responsable du compte.</p>
    <label>Fournisseur<select bind:value={providerKey} onchange={() => {
      const defaults: Record<string, {name:string;model:string}> = {
        openai:{name:'OpenAI',model:'gpt-4.1-mini'}, anthropic:{name:'Claude',model:'claude-sonnet-4-5'},
        mistral:{name:'Mistral',model:'mistral-small-latest'}, xai:{name:'Grok',model:'grok-4.7'},
        custom:{name:'Autre IA compatible',model:'model-name'}
      };
      providerName = defaults[providerKey]?.name ?? 'Mon IA';
      providerModel = defaults[providerKey]?.model ?? '';
    }}>
      <option value="openai">OpenAI · GPT</option><option value="anthropic">Anthropic · Claude</option>
      <option value="mistral">Mistral AI</option><option value="xai">xAI · Grok</option>
      <option value="custom">Autre API compatible OpenAI (ex. Muse si endpoint compatible)</option>
    </select></label>
    <label>Nom affiché<input bind:value={providerName} maxlength="80" placeholder="Mon assistant" /></label>
    <label>Identifiant du modèle<input bind:value={providerModel} maxlength="120" placeholder="Nom exact du modèle fourni par le service" /></label>
    {#if providerKey === 'custom'}
      <label>URL de base HTTPS (doit se terminer par /v1)<input bind:value={providerBaseUrl} maxlength="300" placeholder="https://api.exemple.com/v1" /></label>
    {/if}
    <label>Clé API<input bind:value={providerApiKey} type="password" autocomplete="off" maxlength="512" placeholder="Colle ta clé API ici — elle ne sera pas affichée à nouveau" /></label>
    <button class="primary-button" disabled={providerBusy || busy || !providerName.trim() || !providerModel.trim() || !providerApiKey.trim() || (providerKey === 'custom' && !providerBaseUrl.trim())} onclick={connectProvider}>Enregistrer la connexion chiffrée</button>
    <div class="model-list">
      {#each providers as provider (provider.id)}
        <article class="memory-row"><div><strong>{provider.display_name} · {provider.model}</strong><small>{provider.provider_key} · {provider.enabled ? 'activé' : 'désactivé'} · clé protégée</small></div>
          <div class="provider-actions"><button class="secondary-button" disabled={providerBusy} onclick={() => { selectedProviderId = provider.id; void testProvider(provider); }}>Tester</button><button class="danger-button" disabled={providerBusy} onclick={() => removeProvider(provider)}>Supprimer</button></div>
        </article>
      {:else}<p class="ai-muted">Aucun fournisseur externe enregistré.</p>{/each}
    </div>
    <p class="ai-muted">Muse et les autres services non listés peuvent être ajoutés uniquement s'ils proposent une API compatible OpenAI, avec leur URL officielle et leur propre clé. L'application ne se connecte pas à un compte web ChatGPT/Claude par simple abonnement.</p>
  </section>

  <section class="ai-section chat-section">
    <div class="chat-title"><div><h4>Conversation avec NOVA AI</h4><p class="ai-muted">Choisis le moteur qui répondra. La mémoire et les règles NOVA restent centralisées dans Supabase.</p></div>
      <button class="secondary-button" disabled={sending || chatMessages.length === 0} onclick={() => { chatMessages = []; chatStatus = ''; }}>Effacer</button>
    </div>
    <label>Moteur de conversation<select bind:value={selectedProviderId} onchange={() => { externalProviderConsent = false; }}>
      <option value="">NOVA natif · Qwen3 (runtime privé)</option>
      {#each providers as provider (provider.id)}<option value={provider.id}>{provider.display_name} · {provider.model}</option>{/each}
    </select></label>
    {#if selectedProviderId}
      <label class="external-consent"><input type="checkbox" bind:checked={externalProviderConsent} /> Je comprends que mon message, l'historique récent et le contexte mémoire NOVA seront transmis au fournisseur externe sélectionné.</label>
    {/if}
    <div class="chat-history" aria-live="polite">
      {#each chatMessages as item, index}
        <article class:chat-user={item.role === 'user'} class:chat-assistant={item.role === 'assistant'}><strong>{item.role === 'user' ? 'Toi' : 'NOVA AI'}</strong><p>{item.content}</p></article>
      {:else}
        <p class="ai-muted chat-empty">Pose une question ou ajoute d'abord des connaissances dans la section « Apprendre à NOVA ».</p>
      {/each}
      {#if sending}<article class="chat-assistant"><strong>NOVA AI</strong><p>Réflexion en cours…</p></article>{/if}
    </div>
    <form class="chat-compose" onsubmit={(event) => { event.preventDefault(); void sendChat(); }}>
      <textarea bind:value={chatInput} maxlength="5000" rows="2" placeholder="Écris à NOVA AI…" disabled={sending}></textarea>
      <button class="primary-button" type="submit" disabled={sending || !chatInput.trim() || (Boolean(selectedProviderId) && !externalProviderConsent)}>{sending ? 'Envoi…' : 'Envoyer'}</button>
    </form>
    {#if chatStatus}<p class="ai-muted">{chatStatus}</p>{/if}
  </section>

  <section class="ai-section">
    <h4>Apprendre à NOVA · mémoire cloud</h4>
    <p class="ai-muted">Ajoute des textes, méthodes et documents déjà extraits en texte. NOVA pourra les retrouver pour répondre. Cela enrichit sa base de connaissances ; ce n'est pas un réentraînement des paramètres de Qwen.</p>
    <label>Catégorie<select bind:value={category}>
      <option value="OPTIMISATION_PC">OPTIMISATION_PC</option><option value="GUIDE_JEU">GUIDE_JEU</option>
      <option value="DIAGNOSTIC_FPS">DIAGNOSTIC_FPS</option><option value="CHAT_GENERAL">CHAT_GENERAL</option>
      <option value="GENERAL">GENERAL</option>
    </select></label>
    <label>Source<input bind:value={source} maxlength="256" /></label>
    <label>Connaissance à ajouter<textarea bind:value={trainingText} maxlength="12000" placeholder="Colle ici un cours, une règle, une explication ou une information fiable…"></textarea></label>
    <button class="primary-button" disabled={busy || !trainingText.trim()} onclick={addMemory}>Enregistrer dans la mémoire</button>
    <div class="memory-list">
      {#each memories as item (item.id)}
        <article class="memory-row"><div><strong>#{item.id} · {item.category}</strong><p>{item.content}</p><small>{item.source} · {new Date(item.created_at).toLocaleString('fr-FR')}</small></div>
          <button class="danger-button" disabled={busy || stats?.role !== 'owner'} onclick={() => deleteMemory(item)}>Supprimer</button>
        </article>
      {:else}<p class="ai-muted">Aucune entrée mémoire pour le moment.</p>{/each}
    </div>
  </section>

  <section class="ai-section">
    <h4>Personnaliser les poids · fine-tuning LoRA</h4>
    <p class="ai-muted">Cette fonction prépare un vrai entraînement du modèle : les exemples instruction/réponse sont envoyés à un worker GPU privé qui produira un adaptateur LoRA. Cela ne fonctionne qu'après déploiement et configuration du worker. La mémoire ci-dessus reste distincte et n'entraîne pas le modèle.</p>
    <label>Jeu d'exemples au format JSON<textarea class="policy-editor" bind:value={trainingExamples} spellcheck="false"></textarea></label>
    <button class="primary-button" disabled={busy} onclick={startFineTune}>Créer une tâche de fine-tuning</button>
    <div class="model-list">
      {#each trainingJobs as job (job.id)}
        <article class="memory-row"><div><strong>{job.status} · {job.base_model}</strong><small>{job.id} · {new Date(job.created_at).toLocaleString('fr-FR')}</small>
          {#if job.adapter_storage_path}<small>Adaptateur : {job.adapter_storage_path}</small>{/if}
          {#if job.error_summary}<small>{job.error_summary}</small>{/if}
        </div></article>
      {:else}<p class="ai-muted">Aucune tâche d'entraînement enregistrée.</p>{/each}
    </div>
  </section>

  <section class="ai-section">
    <h4>Règles par niveau</h4>
    <p class="ai-muted">Les paramètres sont enregistrés en JSON. Les protections fondamentales restent obligatoires pour tous les rôles.</p>
    <label>Niveau<select value={role} onchange={(e) => selectPolicy((e.currentTarget as HTMLSelectElement).value)}>
      <option value="owner">Owner</option><option value="admin">Admin</option><option value="public">Public (préparation)</option>
    </select></label>
    <textarea class="policy-editor" bind:value={policyText} spellcheck="false"></textarea>
    <button class="primary-button" disabled={busy || (role === 'owner' && stats?.role !== 'owner')} onclick={savePolicy}>Enregistrer les règles</button>
    {#if role === 'public'}<p class="ai-muted">Le niveau Public est préparatoire : il n'est pas encore exposé aux utilisateurs du launcher.</p>{/if}
  </section>

  <section class="ai-section">
    <h4>Registre des modèles et artefacts</h4>
    <p class="ai-muted">Les poids Qwen3 sont chargés sur le runtime GPU privé. Supabase ne stocke que les métadonnées ; les grands fichiers de poids restent dans un stockage d'artefacts dédié.</p>
    <label>Nom du fichier<input bind:value={modelName} maxlength="120" placeholder="Modèle expérimental" /></label>
    <label>Version<input bind:value={modelVersion} maxlength="64" /></label>
    <label>Fichier d'artefact (archive ≤ 50 Mo)<input type="file" accept=".safetensors,.bin,.gz,.zip" onchange={onFileChange} /></label>
    <button class="primary-button" disabled={busy || !selectedFile || !modelName.trim()} onclick={uploadModel}>Archiver les métadonnées / petit artefact</button>
    <div class="model-list">
      {#each models as model (model.id)}
        <article class="memory-row"><div><strong>{model.name} · v{model.version}</strong><small>{model.status} · {model.storage_path} · {new Date(model.created_at).toLocaleString('fr-FR')}</small></div></article>
      {:else}<p class="ai-muted">Aucun fichier archivé.</p>{/each}
    </div>
  </section>

  <section class="ai-section">
    <h4>Journal des actions administrateur</h4>
    {#each events.slice(0,12) as event (event.id)}
      <div class="event-row"><strong>{event.action}</strong><small>{new Date(event.created_at).toLocaleString('fr-FR')}</small></div>
    {:else}<p class="ai-muted">Aucun événement enregistré.</p>{/each}
  </section>

  {#if message}<p class="ai-success">{message}</p>{/if}
  {#if error}<p class="ai-error">{error}</p>{/if}
  {#if checkedAt}<p class="ai-muted">Dernière synchronisation : {checkedAt}</p>{/if}
</section>

<style>
.ai-panel{display:grid;gap:14px}.ai-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}.ai-head h3{margin:5px 0}.ai-head p,.ai-muted{color:var(--muted,#94a3b8);font-size:.82rem;line-height:1.5}.ai-status{display:flex;align-items:center;gap:9px}.ai-status small{color:var(--muted,#94a3b8);margin-left:auto}.status-dot{width:9px;height:9px;border-radius:50%;background:#22c55e}.ai-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}.ai-stats article{padding:12px;border:1px solid var(--border,#263244);border-radius:10px}.ai-stats small{display:block;color:var(--muted,#94a3b8);font-size:.75rem}.ai-stats strong{display:block;margin-top:5px;font-size:1.2rem}.ai-offline,.ai-error{padding:12px;border-radius:9px;background:#451a1a;color:#fecaca;font-size:.84rem}.ai-offline p{margin:5px 0 0}.ai-section{display:grid;gap:9px;padding-top:14px;border-top:1px solid var(--border,#263244)}.ai-section h4{margin:0}.ai-section label{display:grid;gap:6px;font-size:.82rem;font-weight:600}.ai-section input,.ai-section select,.ai-section textarea{width:100%;padding:10px;border:1px solid var(--border,#334155);border-radius:8px;background:var(--input,#0b1220);color:inherit;font:inherit}.ai-section textarea{min-height:90px;resize:vertical}.ai-section .policy-editor{min-height:180px;font-family:monospace;font-size:.8rem}.memory-list,.model-list{display:grid;gap:8px;margin-top:8px}.memory-row{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding:10px;border:1px solid var(--border,#263244);border-radius:9px}.memory-row p{margin:5px 0;font-size:.85rem;white-space:pre-wrap;overflow-wrap:anywhere}.memory-row small,.event-row small{display:block;color:var(--muted,#94a3b8);font-size:.72rem;overflow-wrap:anywhere}.danger-button{border:1px solid #7f1d1d;color:#fecaca;background:transparent;padding:8px;border-radius:8px}.ai-success{padding:10px;border-radius:8px;background:#123524;color:#bbf7d0;font-size:.82rem}.event-row{display:flex;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px solid var(--border,#263244)}.chat-title{display:flex;justify-content:space-between;align-items:flex-start;gap:10px}.provider-actions{display:flex;gap:6px;flex-wrap:wrap}.external-consent{display:flex!important;grid-template-columns:auto 1fr;align-items:flex-start;gap:8px!important;font-weight:400!important}.external-consent input{width:auto!important;margin-top:3px}.chat-title p{margin:4px 0}.chat-history{display:grid;gap:8px;max-height:420px;overflow:auto;padding:10px;border:1px solid var(--border,#263244);border-radius:10px}.chat-history article{padding:10px;border-radius:9px;max-width:92%;background:var(--input,#0b1220)}.chat-history article.chat-user{justify-self:end;background:var(--surface-2,#1e293b)}.chat-history article strong{font-size:.78rem}.chat-history article p{margin:5px 0 0;white-space:pre-wrap;overflow-wrap:anywhere;font-size:.88rem}.chat-empty{margin:4px}.chat-compose{display:grid;grid-template-columns:1fr auto;gap:8px;align-items:end}.chat-compose textarea{min-height:54px;max-height:140px}.chat-compose button{min-height:42px}@media(max-width:600px){.ai-head{flex-direction:column;align-items:stretch}.ai-stats{grid-template-columns:1fr}.memory-row{flex-direction:column}.chat-compose{grid-template-columns:1fr}.chat-title{align-items:center}}
</style>
