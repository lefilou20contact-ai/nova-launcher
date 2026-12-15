// Lecture d'une source GitHub : nova-app.json + releases. Fonctionne dans l'application (webview) et sous Node.
import { defaultCategory, formatFromName, isHttpsUrl, latestRelease, ManifestError, stripV, validateManifest, wildcardMatches } from './core.ts';
import type { CatalogApp, CatalogAsset, CatalogRelease, NovaManifest, SourceDef } from './types.ts';

const API = 'https://api.github.com';
const RAW = 'https://raw.githubusercontent.com';
const MAX_RELEASES = 5;

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
export type ScanOptions = { fetch?: FetchLike; timeoutMs?: number; token?: string };

export class FetchProblem extends Error {
  kind: 'network' | 'rate-limit' | 'not-found' | 'http';
  status: number;
  constructor(kind: FetchProblem['kind'], message: string, status = 0) {
    super(message);
    this.kind = kind;
    this.status = status;
  }
}

async function request(url: string, opts: ScanOptions, accept: string): Promise<Response> {
  const f: FetchLike = opts.fetch ?? ((u, i) => fetch(u, i));
  const headers: Record<string, string> = { Accept: accept };
  if (opts.token && url.startsWith(API)) headers.Authorization = `Bearer ${opts.token}`;
  let res: Response;
  try {
    res = await f(url, { headers, signal: AbortSignal.timeout(opts.timeoutMs ?? 15000) });
  } catch (e) {
    const timeout = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');
    throw new FetchProblem('network', timeout ? 'Délai dépassé : GitHub ne répond pas.' : 'Réseau indisponible ou GitHub injoignable.');
  }
  if (res.ok) return res;
  if (res.status === 404) throw new FetchProblem('not-found', 'Ressource introuvable (404).', 404);
  if ((res.status === 403 || res.status === 429) && res.headers.get('x-ratelimit-remaining') === '0') {
    const reset = Number(res.headers.get('x-ratelimit-reset'));
    const when = Number.isFinite(reset) && reset > 0 ? ` Réessayez vers ${new Date(reset * 1000).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}.` : '';
    throw new FetchProblem('rate-limit', `Limite de requêtes GitHub atteinte.${when}`, res.status);
  }
  if (res.status === 403 || res.status === 429) {
    throw new FetchProblem('rate-limit', `GitHub a refusé la requête (code ${res.status}), probablement à cause de la limite de requêtes. Réessayez plus tard.`, res.status);
  }
  throw new FetchProblem('http', `GitHub a répondu avec le code ${res.status}.`, res.status);
}

type RawRelease = {
  tag_name?: unknown;
  html_url?: unknown;
  draft?: unknown;
  prerelease?: unknown;
  published_at?: unknown;
  assets?: Array<{ name?: unknown; browser_download_url?: unknown; size?: unknown; digest?: unknown }>;
};

function toRelease(raw: RawRelease, manifest: NovaManifest): CatalogRelease | null {
  if (raw.draft === true || typeof raw.tag_name !== 'string') return null;
  const patterns: string[] = [];
  for (const spec of Object.values(manifest.platforms ?? {})) {
    if (spec?.preferredAsset) patterns.push(spec.preferredAsset);
    if (spec?.fallbackAsset) patterns.push(spec.fallbackAsset);
  }
  const assets: CatalogAsset[] = [];
  for (const a of Array.isArray(raw.assets) ? raw.assets : []) {
    if (typeof a.name !== 'string' || !isHttpsUrl(a.browser_download_url)) continue;
    const format = formatFromName(a.name);
    // On ne garde que les fichiers utiles (installateurs connus ou désignés par le manifeste) : ni .sig, ni latest.json…
    if (format === 'unknown' && !patterns.some((p) => wildcardMatches(p, a.name as string))) continue;
    const digest = typeof a.digest === 'string' ? /^sha256:([0-9a-f]{64})$/i.exec(a.digest) : null;
    assets.push({
      name: a.name,
      url: a.browser_download_url,
      size: typeof a.size === 'number' && Number.isFinite(a.size) ? a.size : 0,
      format,
      ...(digest ? { sha256: digest[1].toLowerCase() } : {})
    });
  }
  return {
    tag: raw.tag_name,
    version: stripV(raw.tag_name),
    url: isHttpsUrl(raw.html_url) ? raw.html_url : null,
    prerelease: raw.prerelease === true,
    publishedAt: typeof raw.published_at === 'string' ? raw.published_at : null,
    assets
  };
}

function baseApp(source: SourceDef, status: CatalogApp['status'], message?: string, manifest?: NovaManifest): CatalogApp {
  const owner = source.repository.split('/')[0];
  const fromManifest = manifest?.publisher;
  const publisher = fromManifest ?? source.publisher ?? owner;
  return {
    id: manifest?.id ?? source.id,
    sourceId: source.id,
    repository: source.repository,
    name: manifest?.name ?? source.label ?? source.repository,
    description: manifest?.description ?? '',
    kind: manifest?.nova.kind ?? 'unknown',
    category: manifest?.category ?? source.category ?? defaultCategory(manifest?.nova.kind ?? ''),
    tags: manifest?.tags ?? [],
    publisher,
    publisherFromOwner: !fromManifest && !source.publisher,
    iconUrl: manifest?.iconUrl,
    homepage: manifest?.homepage,
    visibility: manifest?.nova.visibility ?? 'admin',
    platforms: manifest?.platforms ?? {},
    releases: [],
    status,
    message,
    origin: 'live',
    fetchedAt: new Date().toISOString()
  };
}

/** Lit une source. Ne lève jamais : toute erreur est exprimée dans le statut de l'entrée retournée. */
export async function scanSource(source: SourceDef, opts: ScanOptions = {}): Promise<CatalogApp> {
  // 1) Manifeste (branche par défaut via HEAD ; raw.githubusercontent.com n'est pas soumis à l'API REST).
  let manifest: NovaManifest;
  try {
    const res = await request(`${RAW}/${source.repository}/HEAD/nova-app.json`, opts, 'application/json');
    manifest = validateManifest(await res.json(), source.repository);
  } catch (e) {
    if (e instanceof FetchProblem) {
      return baseApp(source, e.kind === 'not-found' ? 'invalid' : 'error', e.kind === 'not-found' ? 'Fichier nova-app.json introuvable dans le dépôt.' : e.message);
    }
    if (e instanceof ManifestError) return baseApp(source, 'invalid', e.message);
    return baseApp(source, 'invalid', 'nova-app.json n’est pas un JSON valide.');
  }

  if (!manifest.nova.enabled) return baseApp(source, 'disabled', 'Projet désactivé dans son manifeste.', manifest);

  // 2) Releases.
  try {
    const res = await request(`${API}/repos/${source.repository}/releases?per_page=${MAX_RELEASES + 3}`, opts, 'application/vnd.github+json');
    const list = (await res.json()) as unknown;
    const releases = (Array.isArray(list) ? (list as RawRelease[]) : [])
      .map((r) => toRelease(r, manifest))
      .filter((r): r is CatalogRelease => r !== null)
      .slice(0, MAX_RELEASES);
    const app = baseApp(source, releases.length ? 'ready' : 'no-release', releases.length ? undefined : 'Projet valide, mais aucune release publiée.', manifest);
    app.releases = releases;
    return app;
  } catch (e) {
    return baseApp(source, 'error', e instanceof Error ? e.message : 'Impossible de lire les releases.', manifest);
  }
}

export { latestRelease };
