
<script lang="ts">
  import { invoke, isTauri } from '@tauri-apps/api/core';
  import { readLibrary, saveLibrary } from './lib/games';
  import type { Game, CatalogItem } from './lib/types';

  type Page = 'home' | 'library' | 'discover' | 'projects' | 'downloads' | 'settings';

  let page: Page = 'home';
  let games: Game[] = readLibrary();
  let catalog: CatalogItem[] = [];

  let search = '';
  let catalogUrl = 'https://example.com/nova/catalog.json';
  let installRoot = '';

  let busy = '';
  let notice = '';
  let error = '';
  let isNative = false;
  let initialized = false;

  let addOpen = false;
  let title = '';
  let executablePath = '';
  let workingDirectory = '';
  let version = '1.0.0';

  $: filteredGames = games.filter(game =>
    game.title.toLowerCase().includes(search.toLowerCase())
  );

  $: filteredCatalog = catalog.filter(item =>
    item.title.toLowerCase().includes(search.toLowerCase())
  );

  async function init() {
    try {
      isNative = await isTauri();

      if (isNative) {
        games = await invoke<Game[]>('list_games');

        try {
          const settings = await invoke<{
            catalogUrl: string;
            installRoot: string;
          }>('get_settings');

          catalogUrl = settings.catalogUrl || catalogUrl;
          installRoot = settings.installRoot || '';
        } catch {
          // Les paramètres ne sont pas encore configurés.
        }
      }
    } catch (e) {
      showError(e);
    } finally {
      initialized = true;
    }
  }

  function showError(e: unknown) {
    error = String(e);
    notice = '';
  }

  function showNotice(message: string) {
    notice = message;
    error = '';
  }

  async function refreshLibrary() {
    if (isNative) {
      games = await invoke<Game[]>('list_games');
    } else {
      games = readLibrary();
    }
  }

  async function addManual() {
    if (!title.trim() || !executablePath.trim()) return;

    try {
      const input = {
        title: title.trim(),
        executablePath: executablePath.trim(),
        workingDirectory: workingDirectory.trim() || null,
        version: version.trim() || '1.0.0'
      };

      if (isNative) {
        await invoke('add_game', { input });
      } else {
        games = [
          ...games,
          {
            id: crypto.randomUUID(),
            title: input.title,
            executablePath: input.executablePath,
            workingDirectory: input.workingDirectory || undefined,
            version: input.version,
            installedAt: new Date().toISOString()
          }
        ];

        saveLibrary(games);
      }

      await refreshLibrary();

      addOpen = false;
      title = '';
      executablePath = '';
      workingDirectory = '';
      version = '1.0.0';

      showNotice('Jeu ajouté à votre bibliothèque.');
    } catch (e) {
      showError(e);
    }
  }

  async function launchGame(game: Game) {
    if (!isNative) {
      showError('Le lancement réel nécessite la version bureau de NOVA.');
      return;
    }

    try {
      await invoke('launch_game', { id: game.id });
      showNotice(`Lancement de ${game.title}…`);
    } catch (e) {
      showError(e);
    }
  }

  async function removeGame(game: Game) {
    if (!confirm(`Retirer ${game.title} de NOVA ? Les fichiers resteront sur le disque.`)) {
      return;
    }

    try {
      if (isNative) {
        await invoke('remove_game', { id: game.id });
      } else {
        games = games.filter(item => item.id !== game.id);
        saveLibrary(games);
      }

      await refreshLibrary();
      showNotice('Jeu retiré de la bibliothèque.');
    } catch (e) {
      showError(e);
    }
  }

  async function loadCatalog() {
    if (!isNative) {
      showError('Le catalogue distant nécessite la version bureau.');
      return;
    }

    if (!catalogUrl.trim()) {
      showError('Veuillez renseigner une URL de catalogue.');
      return;
    }

    busy = 'catalog';

    try {
      catalog = await invoke<CatalogItem[]>('fetch_catalog', {
        url: catalogUrl
      });

      showNotice(`${catalog.length} projet(s) trouvé(s).`);
    } catch (e) {
      showError(e);
    } finally {
      busy = '';
    }
  }

  async function installItem(item: CatalogItem) {
    if (!isNative) {
      showError('Installation disponible dans la version bureau uniquement.');
      return;
    }

    if (!confirm(`Télécharger et installer ${item.title} ?`)) return;

    busy = item.id;

    try {
      await invoke('install_game', { item });
      await refreshLibrary();

      showNotice(`${item.title} installé.`);
      page = 'library';
    } catch (e) {
      showError(e);
    } finally {
      busy = '';
    }
  }

  async function saveSettings() {
    if (!isNative) {
      showError('Les paramètres natifs nécessitent la version bureau.');
      return;
    }

    try {
      await invoke('save_settings', {
        settings: {
          catalogUrl,
          installRoot
        }
      });

      showNotice('Paramètres enregistrés.');
    } catch (e) {
      showError(e);
    }
  }

  function navigate(target: Page) {
    page = target;
    search = '';

    if (target === 'discover' && catalog.length === 0) {
      loadCatalog();
    }
  }

  init();
</script>

<svelte:head>
  <title>NOVA Launcher</title>
  <meta name="description" content="NOVA Launcher — votre bibliothèque de jeux et projets." />
  <meta name="theme-color" content="#090e18" />
</svelte:head>

<div class="app-shell">

  <aside class="sidebar">
    <a class="brand" href="#home" onclick={(e) => { e.preventDefault(); navigate('home'); }}>
      <span class="brand-symbol">✦</span>
      <span>NOVA</span>
      <small>LAUNCHER</small>
    </a>

    <div class="nav-section">
      <span class="nav-heading">ESPACE PERSONNEL</span>

      <button class:active={page === 'home'} onclick={() => navigate('home')}>
        <span class="nav-icon">⌂</span>
        <span>Accueil</span>
      </button>

      <button class:active={page === 'library'} onclick={() => navigate('library')}>
        <span class="nav-icon">▦</span>
        <span>Bibliothèque</span>
        <span class="nav-count">{games.length}</span>
      </button>

      <button class:active={page === 'discover'} onclick={() => navigate('discover')}>
        <span class="nav-icon">⌕</span>
        <span>Découvrir</span>
      </button>
    </div>

    <div class="nav-section">
      <span class="nav-heading">NOVA</span>

      <button class:active={page === 'projects'} onclick={() => navigate('projects')}>
        <span class="nav-icon">◇</span>
        <span>Projets NOVA</span>
      </button>

      <button class:active={page === 'downloads'} onclick={() => navigate('downloads')}>
        <span class="nav-icon">↓</span>
        <span>Téléchargements</span>
      </button>
    </div>

    <div class="sidebar-bottom">
      <button class:active={page === 'settings'} onclick={() => navigate('settings')}>
        <span class="nav-icon">⚙</span>
        <span>Paramètres</span>
      </button>

      <div class="profile">
        <div class="profile-avatar">N</div>
        <div class="profile-info">
          <strong>NOVA</strong>
          <small>Launcher indépendant</small>
        </div>
        <span class="profile-status"></span>
      </div>

      <div class="version-label">NOVA 0.2.0 · PREVIEW</div>
    </div>
  </aside>

  <main class="main-content">

    <header class="topbar">
      <div class="breadcrumb">
        <span>NOVA</span>
        <span class="breadcrumb-separator">/</span>
        <strong>
          {#if page === 'home'}Accueil
          {:else if page === 'library'}Bibliothèque
          {:else if page === 'discover'}Découvrir
          {:else if page === 'projects'}Projets NOVA
          {:else if page === 'downloads'}Téléchargements
          {:else}Paramètres{/if}
        </strong>
      </div>

      <div class="topbar-right">
        <span class:connected={isNative} class="connection-status">
          <span class="status-dot"></span>
          {isNative ? 'Application bureau' : 'Aperçu navigateur'}
        </span>
      </div>
    </header>

    {#if notice}
      <div class="notification success">
        <span>✓</span>
        {notice}
        <button onclick={() => notice = ''}>×</button>
      </div>
    {/if}

    {#if error}
      <div class="notification danger">
        <span>!</span>
        {error}
        <button onclick={() => error = ''}>×</button>
      </div>
    {/if}

    {#if page === 'home'}

      <section class="welcome-section">
        <div>
          <span class="eyebrow">VOTRE ESPACE DE JEU</span>
          <h1>Bienvenue sur <span>NOVA.</span></h1>
          <p>Retrouvez vos jeux et vos projets au même endroit.</p>
        </div>
        <div class="welcome-decoration">✦</div>
      </section>

      <section class="hero-panel">
        <div class="hero-content">
          <span class="hero-tag">NOVA LAUNCHER</span>
          <h2>Tout votre univers.<br />Un seul endroit.</h2>
          <p>Une bibliothèque simple, rapide et pensée pour vos jeux.</p>
          <button class="primary-button" onclick={() => navigate('library')}>
            Ouvrir ma bibliothèque <span>→</span>
          </button>
        </div>
        <div class="hero-art">
          <div class="hero-ring ring-one"></div>
          <div class="hero-ring ring-two"></div>
          <div class="hero-core">✦</div>
        </div>
      </section>

      <section class="section-block">
        <div class="section-title">
          <div>
            <span class="eyebrow">VOTRE COLLECTION</span>
            <h2>Accès rapide</h2>
          </div>
          <button class="quiet-button" onclick={() => navigate('library')}>
            Voir tout <span>→</span>
          </button>
        </div>

        {#if games.length === 0}
          <div class="empty-card">
            <div class="empty-icon">▦</div>
            <h3>Votre bibliothèque est vide</h3>
            <p>Ajoutez un jeu déjà installé pour commencer.</p>
            <button class="primary-button" onclick={() => addOpen = true}>
              + Ajouter un jeu
            </button>
          </div>
        {:else}
          <div class="game-grid">
            {#each games.slice(0, 4) as game (game.id)}
              <article class="game-card">
                <div class="game-cover">
                  {#if game.coverUrl}
                    <img src={game.coverUrl} alt={game.title} />
                  {:else}
                    <span>✦</span>
                  {/if}
                </div>
                <div class="game-info">
                  <h3>{game.title}</h3>
                  <p>Version {game.version}</p>
                  <button class="play-button" onclick={() => launchGame(game)}>
                    Jouer <span>▶</span>
                  </button>
                </div>
              </article>
            {/each}
          </div>
        {/if}
      </section>

      <section class="quick-links">
        <button onclick={() => navigate('discover')}>
          <span class="quick-icon">⌕</span>
          <span><strong>Découvrir</strong><small>Explorer les projets disponibles</small></span>
          <span class="quick-arrow">→</span>
        </button>

        <button onclick={() => navigate('projects')}>
          <span class="quick-icon">◇</span>
          <span><strong>Projets NOVA</strong><small>Les projets de l'écosystème</small></span>
          <span class="quick-arrow">→</span>
        </button>
      </section>

    {:else if page === 'library'}

      <section class="page-heading">
        <div>
          <span class="eyebrow">VOTRE COLLECTION</span>
          <h1>Bibliothèque</h1>
          <p>Tous vos jeux installés, réunis au même endroit.</p>
        </div>
        <button class="primary-button" onclick={() => addOpen = true}>
          + Ajouter un jeu
        </button>
      </section>

      <div class="toolbar">
        <input bind:value={search} placeholder="Rechercher dans votre bibliothèque…" />
        <span>{filteredGames.length} jeu(x)</span>
      </div>

      {#if filteredGames.length === 0}
        <div class="empty-card large">
          <div class="empty-icon">▦</div>
          <h3>{games.length ? 'Aucun résultat' : 'Aucun jeu installé'}</h3>
          <p>{games.length ? 'Essayez un autre terme.' : 'Ajoutez un jeu installé sur votre ordinateur.'}</p>
          {#if !games.length}
            <button class="primary-button" onclick={() => addOpen = true}>
              Ajouter un jeu
            </button>
          {/if}
        </div>
      {:else}
        <div class="game-grid">
          {#each filteredGames as game (game.id)}
            <article class="game-card">
              <div class="game-cover">
                {#if game.coverUrl}
                  <img src={game.coverUrl} alt={game.title} />
                {:else}
                  <span>✦</span>
                {/if}
              </div>
              <div class="game-info">
                <h3>{game.title}</h3>
                <p>Version {game.version}</p>
                <div class="game-actions">
                  <button class="play-button" onclick={() => launchGame(game)}>
                    Jouer <span>▶</span>
                  </button>
                  <button class="remove-button" title="Retirer" onclick={() => removeGame(game)}>
                    ···
                  </button>
                </div>
              </div>
            </article>
          {/each}
        </div>
      {/if}

    {:else if page === 'discover'}

      <section class="page-heading">
        <div>
          <span class="eyebrow">EXPLORATION</span>
          <h1>Découvrir</h1>
          <p>Explorez les jeux disponibles dans votre catalogue.</p>
        </div>
        <button class="secondary-button" disabled={busy === 'catalog'} onclick={loadCatalog}>
          {busy === 'catalog' ? 'Chargement…' : '↻ Actualiser'}
        </button>
      </section>

      <div class="toolbar">
        <input bind:value={search} placeholder="Rechercher un jeu…" />
        <span>{filteredCatalog.length} résultat(s)</span>
      </div>

      {#if filteredCatalog.length === 0}
        <div class="empty-card large">
          <div class="empty-icon">⌕</div>
          <h3>Aucun jeu chargé</h3>
          <p>Configurez votre catalogue dans les paramètres, puis actualisez.</p>
          <button class="primary-button" onclick={() => navigate('settings')}>
            Configurer le catalogue
          </button>
        </div>
      {:else}
        <div class="game-grid">
          {#each filteredCatalog as item (item.id)}
            <article class="game-card">
              <div class="game-cover">
                {#if item.coverUrl}
                  <img src={item.coverUrl} alt={item.title} />
                {:else}
                  <span>✦</span>
                {/if}
              </div>
              <div class="game-info">
                <h3>{item.title}</h3>
                <p>Version {item.version}</p>
                <p class="catalog-description">{item.description}</p>
                <button class="play-button full" disabled={busy === item.id} onclick={() => installItem(item)}>
                  {busy === item.id ? 'Installation…' : 'Télécharger / Installer'}
                </button>
              </div>
            </article>
          {/each}
        </div>
      {/if}

    {:else if page === 'projects'}

      <section class="page-heading">
        <div>
          <span class="eyebrow">ÉCOSYSTÈME NOVA</span>
          <h1>Projets NOVA</h1>
          <p>Les applications et projets associés à votre launcher.</p>
        </div>
      </section>

      <div class="empty-card large">
        <div class="empty-icon">◇</div>
        <h3>Registre des projets</h3>
        <p>Le registre GitHub est présent dans le projet, mais son affichage n'est pas encore relié à cette page.</p>
        <p class="muted">La prochaine intégration devra afficher les projets marqués « admin » dans leurs manifestes.</p>
      </div>

    {:else if page === 'downloads'}

      <section class="page-heading">
        <div>
          <span class="eyebrow">TRANSFERTS</span>
          <h1>Téléchargements</h1>
          <p>Suivez vos installations depuis NOVA.</p>
        </div>
      </section>

      <div class="empty-card large">
        <div class="empty-icon">↓</div>
        <h3>Aucun téléchargement en cours</h3>
        <p>Les installations actuelles sont traitées jusqu'à leur fin. Une vraie file d'attente avec progression sera ajoutée dans une évolution du backend.</p>
        <button class="primary-button" onclick={() => navigate('discover')}>
          Explorer le catalogue
        </button>
      </div>

    {:else if page === 'settings'}

      <section class="page-heading">
        <div>
          <span class="eyebrow">PERSONNALISATION</span>
          <h1>Paramètres</h1>
          <p>Configurez le fonctionnement de NOVA.</p>
        </div>
      </section>

      <section class="settings-card">
        <div class="settings-title">
          <div class="settings-icon">⌕</div>
          <div>
            <h2>Catalogue</h2>
            <p>Adresse du catalogue distant utilisé par NOVA.</p>
          </div>
        </div>

        <label>
          URL du catalogue JSON
          <input bind:value={catalogUrl} placeholder="https://exemple.org/catalog.json" />
        </label>

        <label>
          Dossier d'installation
          <input bind:value={installRoot} placeholder="Dossier de données NOVA par défaut" />
        </label>

        <button class="primary-button" onclick={saveSettings}>
          Enregistrer les paramètres
        </button>
      </section>

      <section class="settings-card">
        <div class="settings-title">
          <div class="settings-icon">✦</div>
          <div>
            <h2>À propos de NOVA</h2>
            <p>Informations sur votre launcher.</p>
          </div>
        </div>

        <div class="about-row">
          <span>Version</span>
          <strong>0.2.0</strong>
        </div>
        <div class="about-row">
          <span>Application</span>
          <strong>NOVA Launcher</strong>
        </div>
        <div class="about-row">
          <span>Mode</span>
          <strong>{isNative ? 'Bureau' : 'Aperçu navigateur'}</strong>
        </div>
      </section>

    {/if}

    <footer class="footer">
      <span>NOVA Launcher</span>
      <span>Un projet indépendant.</span>
    </footer>
  </main>
</div>

{#if addOpen}
  <div class="modal-overlay" role="presentation" onclick={(e) => { if (e.target === e.currentTarget) addOpen = false; }}>
    <form class="modal" onsubmit={(e) => { e.preventDefault(); addManual(); }}>
      <div class="modal-header">
        <div>
          <span class="eyebrow">BIBLIOTHÈQUE LOCALE</span>
          <h2>Ajouter un jeu</h2>
        </div>
        <button type="button" class="modal-close" onclick={() => addOpen = false}>×</button>
      </div>

      <label>
        Nom du jeu
        <input bind:value={title} required placeholder="Ex. Mon jeu" />
      </label>

      <label>
        Chemin de l'exécutable
        <input bind:value={executablePath} required placeholder="/home/utilisateur/Jeux/jeu/jeu.x86_64" />
      </label>

      <label>
        Dossier de travail (facultatif)
        <input bind:value={workingDirectory} placeholder="/home/utilisateur/Jeux/jeu" />
      </label>

      <label>
        Version
        <input bind:value={version} placeholder="1.0.0" />
      </label>

      <div class="modal-actions">
        <button type="button" class="secondary-button" onclick={() => addOpen = false}>
          Annuler
        </button>
        <button class="primary-button">
          Ajouter à NOVA
        </button>
      </div>
    </form>
  </div>
{/if}
