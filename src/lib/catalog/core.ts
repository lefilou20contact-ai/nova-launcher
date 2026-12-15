// Logique pure du catalogue NOVA (sans réseau, sans Svelte, sans Tauri).
import type {
  Arch,
  AssetSelection,
  CatalogApp,
  CatalogAsset,
  Environment,
  InstallFormat,
  NovaManifest,
  OsName,
  PlatformSpec,
  SourceDef,
  SourcesConfig
} from './types.ts';

const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const OS_KEYS: OsName[] = ['linux', 'windows', 'macos'];
const ARCHES: Arch[] = ['x86_64', 'aarch64'];

export function isValidRepo(value: unknown): value is string {
  return typeof value === 'string' && REPO_RE.test(value);
}

export function isHttpsUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Sources
// ---------------------------------------------------------------------------

/** Lit config/nova-sources.json. Tolère l'ancien format { repositories: [...] }. */
export function parseSourcesConfig(raw: unknown): SourcesConfig {
  const warnings: string[] = [];
  const result: SourcesConfig = { schemaVersion: 2, sources: [], warnings };
  if (!raw || typeof raw !== 'object') {
    warnings.push('Configuration des sources illisible.');
    return result;
  }
  const obj = raw as Record<string, unknown>;
  if (isHttpsUrl(obj.snapshotUrl)) result.snapshotUrl = obj.snapshotUrl;

  let defs: unknown[] = [];
  if (Array.isArray(obj.sources)) {
    defs = obj.sources;
  } else if (Array.isArray(obj.repositories)) {
    defs = obj.repositories.map((repository) => ({ type: 'github-repo', repository, enabled: true }));
  }

  const seenRepos = new Set<string>();
  const seenIds = new Set<string>();
  for (const item of defs) {
    if (!item || typeof item !== 'object') {
      warnings.push('Source ignorée : entrée invalide.');
      continue;
    }
    const d = item as Record<string, unknown>;
    if (d.enabled === false) continue; // désactivée volontairement : silencieux
    if (d.type !== 'github-repo') {
      warnings.push(`Source ignorée : type « ${String(d.type)} » non pris en charge.`);
      continue;
    }
    if (!isValidRepo(d.repository)) {
      warnings.push('Source ignorée : dépôt invalide.');
      continue;
    }
    const repoKey = d.repository.toLowerCase();
    const id =
      typeof d.id === 'string' && ID_RE.test(d.id)
        ? d.id
        : d.repository.split('/')[1].toLowerCase().replace(/[^a-z0-9-]+/g, '-');
    if (seenRepos.has(repoKey) || seenIds.has(id)) {
      warnings.push(`Source en double ignorée : ${d.repository}.`);
      continue;
    }
    seenRepos.add(repoKey);
    seenIds.add(id);
    const def: SourceDef = { id, type: 'github-repo', repository: d.repository, enabled: true };
    if (typeof d.label === 'string') def.label = d.label.slice(0, 80);
    if (typeof d.category === 'string') def.category = d.category.slice(0, 40);
    if (typeof d.publisher === 'string') def.publisher = d.publisher.slice(0, 80);
    if (typeof d.note === 'string') def.note = d.note;
    result.sources.push(def);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Manifeste nova-app.json
// ---------------------------------------------------------------------------

export class ManifestError extends Error {}

export function validateManifest(value: unknown, expectedRepo: string): NovaManifest {
  if (!value || typeof value !== 'object') throw new ManifestError('Le fichier nova-app.json est invalide.');
  const m = value as Record<string, any>;

  if (m.schemaVersion !== 1) throw new ManifestError('Version de schéma non prise en charge.');
  if (!m.nova || typeof m.nova !== 'object') throw new ManifestError('Section « nova » manquante.');
  if (typeof m.nova.enabled !== 'boolean') throw new ManifestError('Champ nova.enabled invalide.');
  if (m.nova.visibility !== 'library' && m.nova.visibility !== 'admin') {
    throw new ManifestError('Visibilité invalide.');
  }
  if (typeof m.nova.kind !== 'string' || !m.nova.kind.trim()) throw new ManifestError('Type de projet manquant.');
  if (typeof m.id !== 'string' || !ID_RE.test(m.id)) throw new ManifestError('Identifiant de projet invalide.');
  if (typeof m.name !== 'string' || !m.name.trim()) throw new ManifestError('Nom du projet manquant.');
  if (typeof m.description !== 'string') throw new ManifestError('Description du projet invalide.');
  if (!isValidRepo(m.repository) || m.repository.toLowerCase() !== expectedRepo.toLowerCase()) {
    throw new ManifestError('Le dépôt déclaré ne correspond pas au dépôt analysé.');
  }
  if (m.homepage !== undefined && !isHttpsUrl(m.homepage)) throw new ManifestError('URL du projet invalide.');
  if (m.iconUrl !== undefined && !isHttpsUrl(m.iconUrl)) throw new ManifestError('URL de l’icône invalide.');
  if (m.publisher !== undefined && (typeof m.publisher !== 'string' || m.publisher.length > 80)) {
    throw new ManifestError('Éditeur invalide.');
  }
  if (m.category !== undefined && (typeof m.category !== 'string' || m.category.length > 40)) {
    throw new ManifestError('Catégorie invalide.');
  }
  if (m.tags !== undefined) {
    if (!Array.isArray(m.tags) || m.tags.length > 10 || m.tags.some((t: unknown) => typeof t !== 'string' || t.length > 30)) {
      throw new ManifestError('Étiquettes invalides.');
    }
  }

  const platforms: Partial<Record<OsName, PlatformSpec>> = {};
  if (m.platforms !== undefined) {
    if (!m.platforms || typeof m.platforms !== 'object') throw new ManifestError('Plateformes invalides.');
    for (const [os, spec] of Object.entries<any>(m.platforms)) {
      if (!OS_KEYS.includes(os as OsName)) continue; // plateforme inconnue : ignorée
      if (!spec || typeof spec !== 'object') throw new ManifestError(`Plateforme ${os} invalide.`);
      if (spec.architecture !== undefined && !ARCHES.includes(spec.architecture)) {
        throw new ManifestError(`Architecture invalide pour ${os}.`);
      }
      for (const key of ['preferredAsset', 'fallbackAsset'] as const) {
        const v = spec[key];
        if (v !== undefined && (typeof v !== 'string' || !v || v.length > 120 || /[\\/]/.test(v))) {
          throw new ManifestError(`Motif ${key} invalide pour ${os}.`);
        }
      }
      platforms[os as OsName] = {
        architecture: spec.architecture,
        preferredAsset: spec.preferredAsset,
        fallbackAsset: spec.fallbackAsset,
        installMode: typeof spec.installMode === 'string' ? spec.installMode : undefined
      };
    }
  }

  return {
    schemaVersion: 1,
    nova: { enabled: m.nova.enabled, visibility: m.nova.visibility, kind: m.nova.kind.trim() },
    id: m.id,
    name: m.name.trim(),
    description: m.description,
    repository: m.repository,
    iconUrl: m.iconUrl,
    homepage: m.homepage,
    publisher: m.publisher?.trim() || undefined,
    category: m.category?.trim() || undefined,
    tags: m.tags,
    platforms
  };
}

// ---------------------------------------------------------------------------
// Formats, versions, assets
// ---------------------------------------------------------------------------

export function formatFromName(name: string): InstallFormat {
  const n = name.toLowerCase();
  if (n.endsWith('.deb')) return 'deb';
  if (n.endsWith('.appimage')) return 'appimage';
  if (n.endsWith('.exe')) return 'exe';
  if (n.endsWith('.msi')) return 'msi';
  if (n.endsWith('.dmg')) return 'dmg';
  if (n.endsWith('.zip')) return 'zip';
  return 'unknown';
}

export function formatLabel(f: InstallFormat): string {
  return { deb: '.deb', appimage: 'AppImage', exe: 'Installateur .exe', msi: '.msi', dmg: '.dmg', zip: '.zip', unknown: 'Fichier' }[f];
}

/** Motif simple : « * » = n'importe quelle suite de caractères ; insensible à la casse ; ancré. */
export function wildcardMatches(pattern: string, filename: string): boolean {
  const escaped = pattern.replace(/[.+^${}()|[\]\\?]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${escaped}$`, 'i').test(filename);
}

export function stripV(v: string): string {
  return v.trim().replace(/^v(?=\d)/i, '');
}

/** Compare deux versions « 1.2.3 » / « v1.2.3-beta.1 ». Une préversion est antérieure à la version finale. */
export function compareVersions(a: string, b: string): number {
  const parse = (v: string) => {
    const [core, pre] = stripV(v).split('+')[0].split(/-(.+)/);
    const nums = core.split('.').map((p) => {
      const n = parseInt(p, 10);
      return Number.isFinite(n) ? n : 0;
    });
    return { nums, pre: pre ?? '' };
  };
  const x = parse(a);
  const y = parse(b);
  const len = Math.max(x.nums.length, y.nums.length);
  for (let i = 0; i < len; i++) {
    const d = (x.nums[i] ?? 0) - (y.nums[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  if (x.pre === y.pre) return 0;
  if (!x.pre) return 1;
  if (!y.pre) return -1;
  return x.pre < y.pre ? -1 : 1;
}

function supportedHere(format: InstallFormat, env: Environment): boolean {
  switch (format) {
    case 'deb':
      return env.os === 'linux' && env.canInstallDeb;
    case 'appimage':
      return env.os === 'linux' && env.canRunAppImage;
    case 'exe':
    case 'msi':
      return env.os === 'windows';
    case 'dmg':
      return env.os === 'macos';
    default:
      return false;
  }
}

/** Installation entièrement suivie par NOVA (et non simple ouverture de l'installateur du système). */
export function isTrackedFormat(format: InstallFormat): boolean {
  return format === 'deb' || format === 'appimage';
}

export function osLabel(os: OsName): string {
  return { linux: 'Linux', windows: 'Windows', macos: 'macOS', unknown: 'votre système' }[os];
}

/**
 * Choisit l'installateur pour l'environnement donné.
 * Ordre : preferredAsset puis fallbackAsset du manifeste. Sous Linux, le .deb passe donc avant l'AppImage
 * (si le manifeste les déclare ainsi) et l'AppImage prend le relais si le .deb n'est pas installable ici.
 */
export function selectAssets(
  app: Pick<CatalogApp, 'platforms'>,
  assets: CatalogAsset[],
  env: Environment
): AssetSelection {
  const none = (reason: string): AssetSelection => ({
    compatible: false,
    reason,
    recommended: null,
    alternatives: [],
    installable: false
  });
  if (env.os === 'unknown') return none('Système non reconnu.');
  const spec = app.platforms[env.os];
  if (!spec) return none(`Aucune version déclarée pour ${osLabel(env.os)}.`);
  if (spec.architecture && env.arch !== 'unknown' && spec.architecture !== env.arch) {
    return none(`Version disponible pour ${spec.architecture}, votre machine est en ${env.arch}.`);
  }

  const patterns = [spec.preferredAsset, spec.fallbackAsset].filter((p): p is string => !!p);
  const matched: CatalogAsset[] = [];
  for (const pattern of patterns) {
    for (const asset of assets) {
      if (wildcardMatches(pattern, asset.name) && !matched.includes(asset)) matched.push(asset);
    }
  }
  if (matched.length === 0) return none('Aucun fichier de cette version ne correspond à votre système.');

  const recommended = matched.find((a) => supportedHere(a.format, env)) ?? null;
  return {
    compatible: true,
    recommended,
    alternatives: matched.filter((a) => a !== recommended),
    installable: recommended !== null,
    reason: recommended ? undefined : 'Aucun de ces formats ne peut être installé automatiquement ici.'
  };
}

// ---------------------------------------------------------------------------
// Fusion, doublons, filtres
// ---------------------------------------------------------------------------

export function latestRelease(app: Pick<CatalogApp, 'releases'>) {
  return app.releases.find((r) => !r.prerelease) ?? app.releases[0] ?? null;
}

/** Supprime les doublons (même id OU même dépôt). Le premier gagne ; les doublons sont signalés. */
export function mergeApps(apps: CatalogApp[]): { apps: CatalogApp[]; duplicates: string[] } {
  const ids = new Set<string>();
  const repos = new Set<string>();
  const out: CatalogApp[] = [];
  const duplicates: string[] = [];
  for (const app of apps) {
    const repoKey = app.repository.toLowerCase();
    if (ids.has(app.id) || repos.has(repoKey)) {
      duplicates.push(`${app.name} (${app.repository})`);
      continue;
    }
    ids.add(app.id);
    repos.add(repoKey);
    out.push(app);
  }
  return { apps: out, duplicates };
}

export function normalizeText(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export type CatalogView = 'all' | 'compatible' | 'installed' | 'updates';
export type CatalogFilter = { query: string; category: string; view: CatalogView };
export type AppFacts = { compatible: boolean; installed: boolean; update: boolean };

export function filterApps(
  apps: CatalogApp[],
  filter: CatalogFilter,
  facts: (app: CatalogApp) => AppFacts
): CatalogApp[] {
  const terms = normalizeText(filter.query).split(/\s+/).filter(Boolean);
  return apps.filter((app) => {
    if (filter.category && app.category !== filter.category) return false;
    const f = facts(app);
    if (filter.view === 'compatible' && !f.compatible) return false;
    if (filter.view === 'installed' && !f.installed) return false;
    if (filter.view === 'updates' && !f.update) return false;
    if (terms.length === 0) return true;
    const hay = normalizeText([app.name, app.description, app.publisher, app.category, app.kind, ...app.tags].join(' '));
    return terms.every((t) => hay.includes(t));
  });
}

export function listCategories(apps: CatalogApp[]): Array<{ name: string; count: number }> {
  const counts = new Map<string, number>();
  for (const a of apps) counts.set(a.category, (counts.get(a.category) ?? 0) + 1);
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

export function defaultCategory(kind: string): string {
  const k = kind.toLowerCase();
  if (k === 'game' || k === 'jeu') return 'Jeux';
  if (k === 'application' || k === 'app') return 'Applications';
  return 'Autres';
}

/** Normalise "1.2.3-1" / "1:1.2.3-0ubuntu1" (Debian) en "1.2.3" pour la comparaison avec un tag de release. */
export function normalizeInstalledVersion(v: string): string {
  return stripV(v.replace(/^\d+:/, '').replace(/-[^-]*$/, (m) => (/^-\d+(ubuntu\d*)?$/.test(m) ? '' : m)));
}

export function updateAvailable(installedVersion: string, latestVersion: string | null): boolean {
  if (!latestVersion) return false;
  return compareVersions(normalizeInstalledVersion(installedVersion), latestVersion) < 0;
}

// ---------------------------------------------------------------------------
// Données non fiables (cache local, snapshot publié) : on reconstruit un objet propre ou on rejette.
// ---------------------------------------------------------------------------

const str = (v: unknown, max = 2000): string | undefined => (typeof v === 'string' ? v.slice(0, max) : undefined);

export function sanitizeApp(raw: unknown, origin: CatalogApp['origin']): CatalogApp | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, any>;
  if (typeof r.id !== 'string' || !ID_RE.test(r.id) || !isValidRepo(r.repository) || typeof r.name !== 'string') return null;

  const releases = (Array.isArray(r.releases) ? r.releases : []).slice(0, 8).flatMap((rel: any) => {
    if (!rel || typeof rel.tag !== 'string') return [];
    const assets: CatalogAsset[] = (Array.isArray(rel.assets) ? rel.assets : []).flatMap((a: any) =>
      a && typeof a.name === 'string' && isHttpsUrl(a.url)
        ? [{
            name: a.name.slice(0, 200),
            url: a.url,
            size: typeof a.size === 'number' && Number.isFinite(a.size) ? a.size : 0,
            format: formatFromName(a.name),
            ...(typeof a.sha256 === 'string' && /^[0-9a-f]{64}$/i.test(a.sha256) ? { sha256: a.sha256.toLowerCase() } : {})
          }]
        : []
    );
    return [{
      tag: rel.tag.slice(0, 100),
      version: stripV(rel.tag).slice(0, 100),
      url: isHttpsUrl(rel.url) ? rel.url : null,
      prerelease: rel.prerelease === true,
      publishedAt: str(rel.publishedAt, 40) ?? null,
      assets
    }];
  });

  const platforms: Partial<Record<OsName, PlatformSpec>> = {};
  for (const os of OS_KEYS) {
    const p = r.platforms?.[os];
    if (p && typeof p === 'object') {
      platforms[os] = {
        architecture: ARCHES.includes(p.architecture) ? p.architecture : undefined,
        preferredAsset: str(p.preferredAsset, 120),
        fallbackAsset: str(p.fallbackAsset, 120),
        installMode: str(p.installMode, 40)
      };
    }
  }

  const status = ['ready', 'no-release', 'invalid', 'error', 'disabled'].includes(r.status) ? r.status : 'error';
  return {
    id: r.id,
    sourceId: str(r.sourceId, 64) ?? r.id,
    repository: r.repository,
    name: r.name.slice(0, 120),
    description: str(r.description, 1000) ?? '',
    kind: str(r.kind, 40) ?? 'unknown',
    category: str(r.category, 40) ?? defaultCategory(str(r.kind, 40) ?? ''),
    tags: Array.isArray(r.tags) ? r.tags.filter((t: unknown): t is string => typeof t === 'string').slice(0, 10) : [],
    publisher: str(r.publisher, 80) ?? r.repository.split('/')[0],
    publisherFromOwner: r.publisherFromOwner !== false,
    iconUrl: isHttpsUrl(r.iconUrl) ? r.iconUrl : undefined,
    homepage: isHttpsUrl(r.homepage) ? r.homepage : undefined,
    visibility: r.visibility === 'library' ? 'library' : 'admin',
    platforms,
    releases,
    status,
    message: str(r.message, 300),
    origin,
    fetchedAt: str(r.fetchedAt, 40) ?? new Date(0).toISOString()
  };
}
