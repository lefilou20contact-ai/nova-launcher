// État global du catalogue : sources, installation, progression, mises à jour.
import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import sourcesRaw from '../../../config/nova-sources.json';
import {
  latestRelease,
  mergeApps,
  parseSourcesConfig,
  sanitizeApp,
  selectAssets,
  updateAvailable
} from './core.ts';
import { scanSource } from './github.ts';
import type {
  AppFacts
} from './core.ts';
import type {
  AssetSelection,
  CatalogApp,
  CatalogAsset,
  CatalogRelease,
  Environment,
  OsName,
  SourceReport
} from './types.ts';

export let sourcesConfig = parseSourcesConfig(sourcesRaw);

async function loadManagedSources(): Promise<void> {
  const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\\/$/, '');
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  if (!url || !key) return;
  try {
    const response = await fetch(`${url}/rest/v1/nova_projects?select=repository,enabled,category,note&order=repository.asc`, {
      headers: { apikey: key, Accept: 'application/json' },
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) return;
    const rows = await response.json() as Array<{repository:string;enabled:boolean;category:string;note:string}>;
    if (!Array.isArray(rows) || rows.length === 0) return;
    const sources = rows.map((row) => ({
      id: row.repository.split('/')[1].toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
      type: 'github-repo', repository: row.repository, enabled: row.enabled,
      category: row.category, note: row.note
    }));
    sourcesConfig = parseSourcesConfig({ schemaVersion: 2, snapshotUrl: 'https://lefilou20contact-ai.github.io/nova-launcher/catalog.json', sources });
  } catch {
    // La configuration embarquée reste utilisable si Supabase est momentanément indisponible.
  }
}

export type InstalledApp = {
  id: string;
  name: string;
  version: string;
  repository: string;
  format: string;
  installedAt: number; // secondes Unix
  assetName: string;
  present: boolean; // vérifié sur la machine à chaque lecture
  launchable: boolean;
  integrityVerified: boolean;
  note?: string;
};

export type InstallOutcome = {
  status: 'installed' | 'handed-off';
  message: string;
  app?: InstalledApp;
};

export type Transfer = {
  appId: string;
  name: string;
  version: string;
  assetName: string;
  phase: 'downloading' | 'verifying' | 'installing' | 'done' | 'handed-off' | 'error' | 'cancelled';
  received: number;
  total: number;
  message: string;
  startedAt: number;
  finishedAt?: number;
};

type ProgressEvent = {
  appId: string;
  phase: Transfer['phase'];
  received: number;
  total: number;
  message?: string;
};

const CACHE_KEY = 'nova-catalog-cache-v1';
const CACHE_TTL_MS = 10 * 60 * 1000;
const CONCURRENCY = 4;

export const catalog = $state({
  apps: [] as CatalogApp[],
  reports: [] as SourceReport[],
  warnings: [...sourcesConfig.warnings] as string[],
  loading: false,
  loaded: false,
  lastRefresh: null as Date | null,
  env: { os: 'unknown', arch: 'unknown', canInstallDeb: false, canRunAppImage: false, native: false } as Environment,
  installed: [] as InstalledApp[],
  transfers: {} as Record<string, Transfer>,
  history: [] as Transfer[],
  notice: '',
  error: ''
});

// --------------------------------------------------------------------------- environnement

function envFromUserAgent(): Environment {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const os: OsName = /Windows/i.test(ua) ? 'windows' : /Macintosh|Mac OS X/i.test(ua) ? 'macos' : /Linux|X11/i.test(ua) ? 'linux' : 'unknown';
  const arch = /aarch64|arm64/i.test(ua) ? 'aarch64' : /x86_64|Win64|x64|WOW64|amd64/i.test(ua) ? 'x86_64' : 'unknown';
  // Aperçu navigateur : aucune installation, mais on propose le fichier adapté au système détecté.
  return { os, arch, canInstallDeb: os === 'linux', canRunAppImage: os === 'linux', native: false };
}

let started = false;

/** À appeler une fois au démarrage : détecte le système, écoute la progression, lit les apps installées. */
export async function initCatalog(): Promise<void> {
  if (started) return;
  started = true;
  catalog.env = envFromUserAgent();
  try {
    if (await isTauri()) {
      const info = await invoke<{ os: OsName; arch: Environment['arch']; canInstallDeb: boolean; canRunAppImage: boolean }>('get_platform_info');
      catalog.env = { ...info, native: true };
      await listen<ProgressEvent>('nova-install-progress', (e) => applyProgress(e.payload));
      await loadInstalled();
    }
  } catch (e) {
    catalog.error = `Détection du système impossible : ${String(e)}`;
  }
}

// --------------------------------------------------------------------------- cache & snapshot

type Cache = { savedAt: number; apps: unknown[] };

function readCache(): Cache | null {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null') as Cache | null;
    return c && typeof c.savedAt === 'number' && Array.isArray(c.apps) ? c : null;
  } catch {
    return null;
  }
}

function writeCache(apps: CatalogApp[]) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), apps }));
  } catch {
    /* stockage plein ou indisponible : sans conséquence */
  }
}

async function fetchSnapshot(): Promise<CatalogApp[]> {
  if (!sourcesConfig.snapshotUrl) return [];
  try {
    const res = await fetch(sourcesConfig.snapshotUrl, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) return [];
    const data = (await res.json()) as { apps?: unknown };
    return (Array.isArray(data.apps) ? data.apps : []).flatMap((a) => {
      const app = sanitizeApp(a, 'snapshot');
      return app ? [app] : [];
    });
  } catch {
    return [];
  }
}

async function pool<T, R>(items: T[], size: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    })
  );
  return out;
}

// --------------------------------------------------------------------------- chargement

/** Lit toutes les sources. `force` ignore le cache récent. Ne lève jamais. */
export async function refreshCatalog(force = false): Promise<void> {
  if (catalog.loading) return;
  await loadManagedSources();
  const cache = readCache();
  if (!force && cache && Date.now() - cache.savedAt < CACHE_TTL_MS && catalog.apps.length === 0) {
    const cached = cache.apps.flatMap((a) => {
      const app = sanitizeApp(a, 'cache');
      return app ? [app] : [];
    });
    if (cached.length > 0) {
      applyResult(cached, sourcesConfig.sources.map((s) => reportFor(s.id, s.repository, cached.find((c) => c.sourceId === s.id) ?? null)), new Date(cache.savedAt));
      return;
    }
  }

  catalog.loading = true;
  catalog.error = '';
  try {
    const live = await pool(sourcesConfig.sources, CONCURRENCY, (s) => scanSource(s));
    const cachedById = new Map<string, CatalogApp>();
    for (const a of cache?.apps ?? []) {
      const app = sanitizeApp(a, 'cache');
      if (app && app.status === 'ready') cachedById.set(app.sourceId, app);
    }

    let snapshot: CatalogApp[] | null = null;
    const finalApps: CatalogApp[] = [];
    const reports: SourceReport[] = [];

    for (let i = 0; i < sourcesConfig.sources.length; i++) {
      const source = sourcesConfig.sources[i];
      let app = live[i];
      let message = app.message;
      const failed = app.status === 'error' || app.status === 'invalid';
      if (failed) {
        // Source indisponible : on garde la dernière lecture réussie, sinon l'instantané publié. Toujours signalé.
        const cached = cachedById.get(source.id);
        if (cached) {
          app = { ...cached, origin: 'cache', message: `Données du ${new Date(cached.fetchedAt).toLocaleString('fr-FR')} — ${message}` };
        } else {
          snapshot ??= await fetchSnapshot();
          const snap = snapshot.find((s) => s.sourceId === source.id || s.repository.toLowerCase() === source.repository.toLowerCase());
          if (snap) app = { ...snap, origin: 'snapshot', message: `Instantané publié du ${new Date(snap.fetchedAt).toLocaleString('fr-FR')} — ${message}` };
        }
      }
      reports.push(reportFor(source.id, source.repository, app, failed ? message : undefined));
      if (app.status !== 'disabled') finalApps.push(app);
    }

    const merged = mergeApps(finalApps);
    if (merged.duplicates.length) catalog.warnings = [...sourcesConfig.warnings, ...merged.duplicates.map((d) => `Doublon ignoré : ${d}`)];
    applyResult(merged.apps, reports, new Date());
    writeCache(merged.apps.filter((a) => a.origin === 'live' && a.status === 'ready'));
  } catch (e) {
    catalog.error = e instanceof Error ? e.message : 'Impossible de charger le catalogue.';
  } finally {
    catalog.loading = false;
  }
}

function reportFor(sourceId: string, repository: string, app: CatalogApp | null, liveMessage?: string): SourceReport {
  if (!app) return { sourceId, repository, status: 'error', origin: 'none', message: 'Aucune donnée.' };
  return { sourceId, repository, status: app.status, origin: app.origin, message: liveMessage ?? app.message };
}

function applyResult(apps: CatalogApp[], reports: SourceReport[], when: Date) {
  catalog.apps = apps;
  catalog.reports = reports;
  catalog.lastRefresh = when;
  catalog.loaded = true;
}

// --------------------------------------------------------------------------- vues dérivées

export function installedFor(id: string): InstalledApp | undefined {
  return catalog.installed.find((i) => i.id === id && i.present);
}

export function selectionFor(app: CatalogApp, release: CatalogRelease | null): AssetSelection {
  if (!release) return { compatible: false, reason: 'Aucune release publiée.', recommended: null, alternatives: [], installable: false };
  return selectAssets(app, release.assets, catalog.env);
}

export function hasUpdate(app: CatalogApp): boolean {
  const inst = installedFor(app.id);
  const latest = latestRelease(app);
  return !!inst && !!latest && updateAvailable(inst.version, latest.version);
}

export function factsFor(app: CatalogApp): AppFacts {
  const sel = selectionFor(app, latestRelease(app));
  return { compatible: sel.compatible, installed: !!installedFor(app.id), update: hasUpdate(app) };
}

// --------------------------------------------------------------------------- applications installées

export async function loadInstalled(): Promise<void> {
  if (!catalog.env.native) return;
  try {
    catalog.installed = await invoke<InstalledApp[]>('list_installed_apps');
  } catch (e) {
    catalog.error = `Lecture des applications installées impossible : ${String(e)}`;
  }
}

function applyProgress(p: ProgressEvent) {
  const t = catalog.transfers[p.appId];
  if (!t) return;
  catalog.transfers[p.appId] = { ...t, phase: p.phase, received: p.received, total: p.total || t.total, message: p.message ?? t.message };
}

export function isBusy(appId: string): boolean {
  const t = catalog.transfers[appId];
  return !!t && ['downloading', 'verifying', 'installing'].includes(t.phase);
}

function archive(t: Transfer) {
  catalog.history = [{ ...t, finishedAt: Date.now() }, ...catalog.history].slice(0, 25);
}

/** Installe (ou met à jour) une application. Ne marque « installé » que si le backend le confirme. */
export async function installApp(app: CatalogApp, release: CatalogRelease, asset: CatalogAsset): Promise<void> {
  if (isBusy(app.id)) return;
  catalog.error = '';
  catalog.notice = '';

  if (!catalog.env.native) {
    window.open(asset.url, '_blank', 'noopener,noreferrer');
    catalog.notice = 'Téléchargement ouvert dans le navigateur. L’installation automatique nécessite l’application bureau NOVA.';
    return;
  }

  catalog.transfers[app.id] = {
    appId: app.id,
    name: app.name,
    version: release.version,
    assetName: asset.name,
    phase: 'downloading',
    received: 0,
    total: asset.size,
    message: 'Téléchargement…',
    startedAt: Date.now()
  };

  try {
    const outcome = await invoke<InstallOutcome>('install_app', {
      request: {
        appId: app.id,
        name: app.name,
        version: release.version,
        repository: app.repository,
        assetName: asset.name,
        assetUrl: asset.url,
        assetSize: asset.size || null,
        sha256: asset.sha256 ?? null
      }
    });
    catalog.transfers[app.id] = {
      ...catalog.transfers[app.id],
      phase: outcome.status === 'installed' ? 'done' : 'handed-off',
      message: outcome.message
    };
    catalog.notice = outcome.message;
    await loadInstalled();
  } catch (e) {
    const message = String(e);
    const cancelled = /annulé/i.test(message);
    catalog.transfers[app.id] = { ...catalog.transfers[app.id], phase: cancelled ? 'cancelled' : 'error', message };
    if (cancelled) catalog.notice = message;
    else catalog.error = `${app.name} : ${message}`;
  } finally {
    archive(catalog.transfers[app.id]);
    delete catalog.transfers[app.id];
  }
}

export async function cancelInstall(appId: string): Promise<void> {
  try {
    await invoke('cancel_install', { appId });
  } catch (e) {
    catalog.error = String(e);
  }
}

export async function launchApp(id: string, name: string): Promise<void> {
  catalog.error = '';
  try {
    catalog.notice = await invoke<string>('launch_installed_app', { id });
  } catch (e) {
    catalog.error = `${name} : ${String(e)}`;
    await loadInstalled(); // l'application a peut-être disparu : on réaligne l'état affiché
  }
}

/** Relit GitHub puis compare aux versions réellement installées. */
export async function checkUpdates(): Promise<string> {
  await refreshCatalog(true);
  await loadInstalled();
  const present = catalog.installed.filter((i) => i.present);
  if (present.length === 0) return 'Aucune application installée via NOVA : rien à vérifier.';

  const updates: string[] = [];
  const unknown: string[] = [];
  for (const inst of present) {
    const app = catalog.apps.find((a) => a.id === inst.id);
    if (!app || app.origin !== 'live') unknown.push(inst.name);
    else if (hasUpdate(app)) updates.push(`${app.name} ${latestRelease(app)?.version}`);
  }
  const parts: string[] = [];
  if (updates.length) parts.push(`Mise(s) à jour disponible(s) : ${updates.join(', ')}.`);
  if (unknown.length) parts.push(`Vérification impossible pour : ${unknown.join(', ')} (source injoignable).`);
  if (!updates.length && !unknown.length) parts.push('Toutes vos applications sont à jour.');
  return parts.join(' ');
}
