<script lang="ts">
  import { invoke } from '@tauri-apps/api/core';
  import { readLibrary, saveLibrary, type Game } from './lib/games';

  let games = readLibrary();
  let usesNativeLibrary = false;
  let isAdding = false;
  let isSettingsOpen = false;
  let title = '';
  let executablePath = '';
  let version = '1.0.0';
  let adminLicenseFile = 'nova-admin.key';
  let adminLicenseKey = '';
  let adminLicenseConfigured = false;
  let notice = '';

  async function loadNativeLibrary() {
    try {
      games = await invoke<Game[]>('list_games');
      usesNativeLibrary = true;
      adminLicenseConfigured = await invoke<boolean>('admin_license_configured');
    } catch {
      // Le mode navigateur est pratique pour prévisualiser l'interface.
    }
  }

  async function addGame() {
    const cleanTitle = title.trim();
    const cleanPath = executablePath.trim();
    if (!cleanTitle || !cleanPath) return;

    const newGame = {
      id: crypto.randomUUID(), title: cleanTitle, executablePath: cleanPath,
      adminLicenseFile: adminLicenseFile.trim() || undefined,
      version: version.trim() || 'Non renseignée', installedAt: new Date().toISOString()
    };
    try {
      if (usesNativeLibrary) {
        games = [...games, await invoke<Game>('add_game', { input: newGame })];
      } else {
        games = [...games, newGame];
        saveLibrary(games);
      }
    } catch (error) {
      notice = error instanceof Error ? error.message : String(error);
      return;
    }
    title = ''; executablePath = ''; version = '1.0.0'; adminLicenseFile = 'nova-admin.key';
    isAdding = false;
  }

  async function removeGame(id: string) {
    try {
      if (usesNativeLibrary) await invoke('remove_game', { id });
      games = games.filter((game) => game.id !== id);
      if (!usesNativeLibrary) saveLibrary(games);
    } catch (error) {
      notice = error instanceof Error ? error.message : String(error);
    }
  }

  async function launchGame(game: Game) {
    if (!usesNativeLibrary) {
      notice = `Le lancement réel de « ${game.title} » nécessite l'application NOVA installée.`;
      window.setTimeout(() => notice = '', 3500);
      return;
    }
    try {
      await invoke('launch_game', { id: game.id });
      notice = `Lancement de « ${game.title} »…`;
    } catch (error) {
      notice = error instanceof Error ? error.message : String(error);
    }
    window.setTimeout(() => notice = '', 3500);
  }

  function openSettings() {
    if (!usesNativeLibrary) {
      notice = 'Les paramètres de licence sont disponibles dans l’application NOVA installée.';
      return;
    }
    adminLicenseKey = '';
    isSettingsOpen = true;
  }

  async function saveAdminLicense() {
    try {
      await invoke('set_admin_license_key', { key: adminLicenseKey });
      adminLicenseConfigured = true;
      adminLicenseKey = '';
      isSettingsOpen = false;
      notice = 'Clé administrateur enregistrée.';
    } catch (error) {
      notice = error instanceof Error ? error.message : String(error);
    }
  }

  async function clearAdminLicense() {
    try {
      await invoke('clear_admin_license_key');
      adminLicenseConfigured = false;
      adminLicenseKey = '';
      notice = 'Clé administrateur supprimée.';
    } catch (error) {
      notice = error instanceof Error ? error.message : String(error);
    }
  }

  void loadNativeLibrary();
</script>

<svelte:head><title>NOVA Launcher</title></svelte:head>

<main>
  <aside class="sidebar">
    <a class="brand" href="/" aria-label="NOVA Launcher"><span class="nova-mark">✦</span>NOVA</a>
    <nav aria-label="Navigation principale">
      <a class="active" href="/">Bibliothèque</a>
      <a href="/" on:click|preventDefault={() => notice = 'Le catalogue arrive bientôt.'}>Découvrir</a>
      <a href="/" on:click|preventDefault={() => notice = 'Les téléchargements arrivent bientôt.'}>Téléchargements</a>
    </nav>
    <button class="settings" on:click={openSettings}>Paramètres</button>
  </aside>

  <section class="content">
    <header>
      <div><p class="eyebrow">VOTRE UNIVERS DE JEU</p><h1>Bibliothèque</h1></div>
      <button class="primary" on:click={() => isAdding = true}><span>+</span> Ajouter un jeu</button>
    </header>

    {#if notice}<div class="notice" role="status">{notice}</div>{/if}

    {#if games.length === 0}
      <section class="empty-state">
        <div class="orb">✦</div>
        <h2>Votre bibliothèque est prête</h2>
        <p>Ajoutez un jeu installé sur votre ordinateur pour commencer.</p>
        <button class="primary" on:click={() => isAdding = true}>Ajouter mon premier jeu</button>
      </section>
    {:else}
      <div class="game-grid">
        {#each games as game (game.id)}
          <article class="game-card">
            <div class="cover"><span>✦</span></div>
            <div class="game-details"><h2>{game.title}</h2><p>Version {game.version}{game.adminLicenseFile ? ' · licence admin' : ''}</p></div>
            <div class="game-actions">
              <button class="launch" on:click={() => launchGame(game)}>Jouer</button>
              <button class="remove" title="Retirer de la bibliothèque" on:click={() => removeGame(game.id)}>×</button>
            </div>
          </article>
        {/each}
      </div>
    {/if}
  </section>
</main>

{#if isAdding}
  <div class="modal-backdrop" role="presentation" on:click={(event) => { if (event.currentTarget === event.target) isAdding = false; }}>
    <form class="modal" on:submit|preventDefault={addGame}>
      <p class="eyebrow">BIBLIOTHÈQUE LOCALE</p><h2>Ajouter un jeu</h2>
      <label>Nom du jeu<input bind:value={title} placeholder="Ex. Celeste" required /></label>
      <label>Exécutable ou script de lancement<input bind:value={executablePath} placeholder="/chemin/vers/le-jeu" required /></label>
      <label>Version<input bind:value={version} placeholder="1.0.0" /></label>
      <label>Fichier de licence admin<input bind:value={adminLicenseFile} placeholder="nova-admin.key" /><small>Chemin relatif au dossier du jeu. Laissez vide pour ne rien créer.</small></label>
      <div class="modal-actions"><button type="button" class="secondary" on:click={() => isAdding = false}>Annuler</button><button class="primary" type="submit">Ajouter</button></div>
    </form>
  </div>
{/if}

{#if isSettingsOpen}
  <div class="modal-backdrop" role="presentation" on:click={(event) => { if (event.currentTarget === event.target) isSettingsOpen = false; }}>
    <form class="modal" on:submit|preventDefault={saveAdminLicense}>
      <p class="eyebrow">SÉCURITÉ LOCALE</p><h2>Licence administrateur</h2>
      <p class="help-text">Avant le lancement d’un jeu configuré, NOVA écrit la clé exacte dans le fichier indiqué. Le jeu peut ensuite vérifier ce fichier.</p>
      <label>Clé administrateur<input type="password" bind:value={adminLicenseKey} autocomplete="new-password" placeholder={adminLicenseConfigured ? 'Nouvelle clé' : 'Clé attendue par le jeu'} required={!adminLicenseConfigured} /></label>
      <p class="license-status">{adminLicenseConfigured ? 'Une clé est enregistrée localement.' : 'Aucune clé enregistrée.'}</p>
      <div class="modal-actions">
        {#if adminLicenseConfigured}<button type="button" class="secondary danger" on:click={clearAdminLicense}>Supprimer la clé</button>{/if}
        <button type="button" class="secondary" on:click={() => isSettingsOpen = false}>Annuler</button>
        <button class="primary" type="submit" disabled={!adminLicenseKey.trim()}>Enregistrer</button>
      </div>
    </form>
  </div>
{/if}
