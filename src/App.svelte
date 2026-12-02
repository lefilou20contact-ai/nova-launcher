<script lang="ts">
  import { invoke, isTauri } from '@tauri-apps/api/core';
  import { readLibrary, saveLibrary } from './lib/games';
  import type { Game, CatalogItem } from './lib/types';

  let games: Game[] = readLibrary();
  let catalog: CatalogItem[] = [];
  let page: 'library'|'discover'|'downloads'|'settings' = 'library';
  let search = '';
  let catalogUrl = 'https://example.com/nova/catalog.json';
  let installRoot = '';
  let busy = '';
  let notice = '';
  let error = '';
  let addOpen = false;
  let title = '', executablePath = '', workingDirectory = '', version = '1.0.0';
  let isNative = false;

  $: filteredGames = games.filter(g => g.title.toLowerCase().includes(search.toLowerCase()));
  $: filteredCatalog = catalog.filter(g => g.title.toLowerCase().includes(search.toLowerCase()));

  async function init() {
    isNative = await isTauri();
    if (isNative) {
      try { games = await invoke<Game[]>('list_games'); } catch (e) { showError(e); }
      try {
        const s = await invoke<{catalogUrl:string; installRoot:string}>('get_settings');
        catalogUrl = s.catalogUrl || catalogUrl; installRoot = s.installRoot || '';
      } catch {}
    }
  }
  function showError(e: unknown) { error = String(e); notice = ''; }
  function showNotice(s: string) { notice = s; error = ''; }
  async function refreshLibrary() {
    if (isNative) games = await invoke<Game[]>('list_games');
    else games = readLibrary();
  }
  async function addManual() {
    try {
      const input = { title, executablePath, workingDirectory: workingDirectory || null, version };
      if (isNative) await invoke('add_game', { input });
      else {
        games = [...games, { id: crypto.randomUUID(), title, executablePath, workingDirectory: workingDirectory || undefined, version, installedAt: new Date().toISOString() }];
        saveLibrary(games);
      }
      await refreshLibrary(); addOpen = false; title = ''; executablePath = ''; workingDirectory = ''; version = '1.0.0';
      showNotice('Jeu ajouté à la bibliothèque.');
    } catch (e) { showError(e); }
  }
  async function launch(game: Game) {
    if (!isNative) { showError('Le lancement réel nécessite NOVA installé en application de bureau.'); return; }
    try { await invoke('launch_game', { id: game.id }); showNotice(`Lancement de ${game.title}…`); } catch (e) { showError(e); }
  }
  async function remove(game: Game) {
    if (!confirm(`Retirer ${game.title} de NOVA ? Les fichiers du jeu ne seront pas supprimés.`)) return;
    try {
      if (isNative) await invoke('remove_game', { id: game.id });
      else { games = games.filter(g => g.id !== game.id); saveLibrary(games); }
      await refreshLibrary(); showNotice('Jeu retiré. Ses fichiers sont conservés.');
    } catch (e) { showError(e); }
  }
  async function loadCatalog() {
    if (!isNative) { showError('Le catalogue distant nécessite la version bureau.'); return; }
    busy = 'catalog';
    try { catalog = await invoke<CatalogItem[]>('fetch_catalog', { url: catalogUrl }); showNotice(`${catalog.length} jeu(x) trouvé(s).`); }
    catch (e) { showError(e); } finally { busy = ''; }
  }
  async function install(item: CatalogItem) {
    if (!isNative) { showError('Installation disponible dans la version bureau uniquement.'); return; }
    if (!confirm(`Télécharger et installer « ${item.title} » depuis sa source déclarée ?`)) return;
    busy = item.id;
    try {
      await invoke('install_game', { item });
      await refreshLibrary(); showNotice(`${item.title} installé.`);
      page = 'library';
    } catch (e) { showError(e); } finally { busy = ''; }
  }
  async function saveSettings() {
    if (!isNative) { showError('Paramètres natifs indisponibles en aperçu navigateur.'); return; }
    try { await invoke('save_settings', { settings: { catalogUrl, installRoot } }); showNotice('Paramètres enregistrés.'); }
    catch (e) { showError(e); }
  }
  init();
</script>

<svelte:head><title>NOVA Launcher</title><meta name="description" content="NOVA Launcher — bibliothèque de jeux légère."/></svelte:head>
<div class="shell">
  <aside class="sidebar">
    <a class="brand" href="#" onclick={(e)=>{e.preventDefault();page='library'}}><span class="mark">✦</span>NOVA</a>
    <div class="nav-label">ESPACE DE JEU</div>
    <button class:active={page==='library'} onclick={()=>page='library'}>▦ <span>Bibliothèque</span><b>{games.length}</b></button>
    <button class:active={page==='discover'} onclick={()=>{page='discover'; if(!catalog.length) loadCatalog()}}>⌕ <span>Découvrir</span></button>
    <button class:active={page==='downloads'} onclick={()=>page='downloads'}>⇩ <span>Téléchargements</span></button>
    <div class="side-bottom"><button class:active={page==='settings'} onclick={()=>page='settings'}>⚙ <span>Paramètres</span></button><div class="build">NOVA 0.2.0 · PREVIEW</div></div>
  </aside>
  <main>
    <header>
      <div><div class="eyebrow">VOTRE UNIVERS DE JEU</div><h1>{page==='library'?'Bibliothèque':page==='discover'?'Découvrir':page==='downloads'?'Téléchargements':'Paramètres'}</h1></div>
      {#if page==='library' || page==='discover'}<div class="head-actions"><input class="search" bind:value={search} placeholder="Rechercher un jeu…"/>{#if page==='library'}<button class="primary" onclick={()=>addOpen=true}>＋ Ajouter un jeu</button>{:else}<button class="secondary" onclick={loadCatalog} disabled={busy==='catalog'}>{busy==='catalog'?'Chargement…':'Actualiser'}</button>{/if}</div>{/if}
    </header>
    {#if notice}<div class="toast">{notice}</div>{/if}{#if error}<div class="toast error">{error}</div>{/if}
    {#if page==='library'}
      {#if filteredGames.length===0}<section class="empty"><div class="orb">✦</div><h2>{games.length?'Aucun résultat':'Votre bibliothèque commence ici'}</h2><p>{games.length?'Essayez une autre recherche.':'Ajoutez un jeu déjà installé ou découvrez les jeux disponibles dans le catalogue.'}</p><button class="primary" onclick={()=>addOpen=true}>Ajouter un jeu</button><button class="text-button" onclick={()=>{page='discover';loadCatalog()}}>Explorer le catalogue →</button></section>
      {:else}<div class="stats"><span><strong>{games.length}</strong> jeu(x) dans votre bibliothèque</span><span class="offline">● Bibliothèque locale</span></div><div class="grid">{#each filteredGames as game (game.id)}<article class="game-card"><div class="cover">{#if game.coverUrl}<img src={game.coverUrl} alt="Couverture de {game.title}"/>{:else}<span>✦</span>{/if}</div><div class="card-body"><h2>{game.title}</h2><p>Version {game.version}</p><div class="card-actions"><button class="launch" onclick={()=>launch(game)}>Jouer</button><button class="icon-btn" title="Retirer de la bibliothèque" onclick={()=>remove(game)}>···</button></div></div></article>{/each}</div>{/if}
    {:else if page==='discover'}
      <div class="intro"><h2>Catalogue de jeux</h2><p>Les jeux proposés dépendent du manifeste JSON configuré. Vérifiez toujours la provenance et les conditions de distribution.</p></div>
      {#if filteredCatalog.length===0}<section class="empty compact"><div class="orb">⌕</div><h2>Aucun jeu chargé</h2><p>Configurez l’adresse d’un catalogue compatible dans les paramètres, puis actualisez.</p><button class="primary" onclick={()=>page='settings'}>Configurer le catalogue</button></section>
      {:else}<div class="grid">{#each filteredCatalog as item (item.id)}<article class="game-card"><div class="cover">{#if item.coverUrl}<img src={item.coverUrl} alt="Couverture de {item.title}"/>{:else}<span>✦</span>{/if}</div><div class="card-body"><h2>{item.title}</h2><p>Version {item.version} · {item.platform||'Multi-plateforme'}</p><p class="description">{item.description}</p><button class="launch full" disabled={busy===item.id} onclick={()=>install(item)}>{busy===item.id?'Installation…':'Télécharger / Installer'}</button></div></article>{/each}</div>{/if}
    {:else if page==='downloads'}
      <section class="empty compact"><div class="orb">⇩</div><h2>Aucun téléchargement en cours</h2><p>Les installations démarrées depuis le catalogue apparaîtront ici dans une prochaine évolution. Pour le moment, NOVA termine chaque installation avant de confirmer.</p><button class="primary" onclick={()=>page='discover'}>Voir le catalogue</button></section>
    {:else}
      <section class="settings-panel"><h2>Sources et stockage</h2><p>Le catalogue est un fichier JSON hébergé par une source de confiance. Les archives ZIP sont extraites dans le dossier d’installation.</p><label>URL du catalogue JSON<input bind:value={catalogUrl} placeholder="https://exemple.org/catalog.json"/></label><label>Dossier d’installation (facultatif)<input bind:value={installRoot} placeholder="Laisser vide pour le dossier de données NOVA"/></label><button class="primary" onclick={saveSettings}>Enregistrer les paramètres</button><div class="note"><strong>Format du catalogue</strong><pre>{`{\n  "games": [{\n    "id": "mon-jeu", "title": "Mon jeu",\n    "version": "1.0.0",\n    "description": "Description",\n    "downloadUrl": "https://exemple.org/game.zip",\n    "sha256": "…",\n    "executable": "game.x86_64"\n  }]\n}`}</pre></div></section>
      <section class="settings-panel"><h2>À propos</h2><p>NOVA Launcher est un projet indépendant. Les jeux installés localement peuvent être lancés hors ligne. Le chargement du catalogue et les téléchargements nécessitent une connexion.</p><p class="muted">NOVA ne télécharge que des archives ZIP depuis des URL HTTPS et ne prend pas en charge les installations propriétaires sans autorisation.</p></section>
    {/if}
  </main>
</div>

{#if addOpen}<div class="overlay" role="presentation" onclick={(e)=>{if(e.target===e.currentTarget)addOpen=false}}><form class="modal" onsubmit={(e)=>{e.preventDefault();addManual()}}><div class="eyebrow">BIBLIOTHÈQUE LOCALE</div><h2>Ajouter un jeu installé</h2><label>Nom du jeu<input bind:value={title} required placeholder="Ex. Celeste"/></label><label>Chemin de l’exécutable<input bind:value={executablePath} required placeholder="/home/utilisateur/Jeux/jeu/jeu.x86_64"/></label><label>Dossier de travail (facultatif)<input bind:value={workingDirectory} placeholder="/home/utilisateur/Jeux/jeu"/></label><label>Version<input bind:value={version} placeholder="1.0.0"/></label><div class="modal-actions"><button type="button" class="secondary" onclick={()=>addOpen=false}>Annuler</button><button class="primary">Ajouter</button></div></form></div>{/if}
