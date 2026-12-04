
export type NovaVisibility = 'library' | 'admin';

export type NovaManifest = {
  schemaVersion: number;
  nova: { enabled: boolean; visibility: NovaVisibility; kind: string };
  id: string;
  name: string;
  description: string;
  repository: string;
  homepage?: string;
  releaseApi?: string;
  platforms?: Record<string, {
    architecture?: string;
    preferredAsset?: string;
    fallbackAsset?: string;
    installMode?: 'external_download' | 'zip';
  }>;
  updateCheck?: string;
  autoInstall?: boolean;
};

export type NovaRegistryEntry = {
  manifest: NovaManifest;
  latestVersion: string | null;
  releaseUrl: string | null;
  assets: Array<{ name: string; url: string; size: number }>;
  updateAvailable: boolean | null;
  status: 'ready' | 'no-release' | 'invalid' | 'error';
  message?: string;
};

type GitHubRelease = {
  tag_name?: string;
  html_url?: string;
  assets?: Array<{
    name: string;
    browser_download_url: string;
    size: number;
  }>;
};

const API = 'https://api.github.com';

function headers(): HeadersInit {
  return { Accept: 'application/vnd.github+json' };
}

function validRepo(value: unknown): value is string {
  return typeof value === 'string' &&
    /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(value);
}

function validateManifest(
  value: unknown,
  expectedRepo: string
): NovaManifest {
  if (!value || typeof value !== 'object') {
    throw new Error('Manifest JSON invalide.');
  }

  const m = value as Partial<NovaManifest>;

  if (m.schemaVersion !== 1) {
    throw new Error('Version de schéma non prise en charge.');
  }

  if (!m.nova || m.nova.enabled !== true) {
    throw new Error('Projet non autorisé par NOVA.');
  }

  if (!['library', 'admin'].includes(String(m.nova.visibility))) {
    throw new Error('Visibilité invalide.');
  }

  if (!m.id || !/^[a-z0-9][a-z0-9-]*$/.test(m.id)) {
    throw new Error('Identifiant invalide.');
  }

  if (!m.name?.trim() || !m.description?.trim()) {
    throw new Error('Nom ou description manquant.');
  }

  if (
    !validRepo(m.repository) ||
    m.repository.toLowerCase() !== expectedRepo.toLowerCase()
  ) {
    throw new Error('Le dépôt déclaré ne correspond pas au dépôt analysé.');
  }

  if (
    m.releaseApi &&
    !m.releaseApi.startsWith('https://api.github.com/repos/')
  ) {
    throw new Error('URL de releases non autorisée.');
  }

  return m as NovaManifest;
}

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    headers: headers(),
    signal: AbortSignal.timeout(15000)
  });

  if (!response.ok) {
    throw new Error(`GitHub a répondu ${response.status}.`);
  }

  return await response.json() as T;
}

function noReleaseEntry(
  manifest: NovaManifest
): NovaRegistryEntry {
  return {
    manifest,
    latestVersion: null,
    releaseUrl: null,
    assets: [],
    updateAvailable: null,
    status: 'no-release',
    message: 'Manifest valide, mais aucune release GitHub accessible.'
  };
}

export async function scanNovaSources(
  repositories: string[]
): Promise<NovaRegistryEntry[]> {
  const unique = [
    ...new Set(
      repositories
        .map(x => x.trim())
        .filter(validRepo)
    )
  ];

  const results = await Promise.all(
    unique.map(async repository => {
      try {
        const repo = await getJson<{ default_branch: string }>(
          `${API}/repos/${repository}`
        );

        const rawUrl =
          `https://raw.githubusercontent.com/${repository}/` +
          `${encodeURIComponent(repo.default_branch)}/nova-app.json`;

        const raw = await fetch(rawUrl, {
          signal: AbortSignal.timeout(15000)
        });

        if (!raw.ok) {
          throw new Error(
            raw.status === 404
              ? 'Aucun nova-app.json trouvé.'
              : `Manifest inaccessible (${raw.status}).`
          );
        }

        const manifest = validateManifest(
          await raw.json(),
          repository
        );

        const releaseApi =
          manifest.releaseApi ||
          `${API}/repos/${repository}/releases/latest`;

        let release: GitHubRelease | null = null;

        try {
          release = await getJson<GitHubRelease>(releaseApi);
        } catch {
          return noReleaseEntry(manifest);
        }

        // Protection supplémentaire : une réponse JSON null
        // ne doit jamais provoquer une erreur TypeScript ou runtime.
        if (!release) {
          return noReleaseEntry(manifest);
        }

        const assets = (release.assets || []).map(a => ({
          name: a.name,
          url: a.browser_download_url,
          size: a.size
        }));

        return {
          manifest,
          latestVersion: release.tag_name || null,
          releaseUrl: release.html_url || null,
          assets,
          updateAvailable: null,
          status: 'ready'
        } satisfies NovaRegistryEntry;

      } catch (error) {
        return {
          manifest: {
            schemaVersion: 1,
            nova: {
              enabled: false,
              visibility: 'admin',
              kind: 'unknown'
            },
            id: repository.replace('/', '-').toLowerCase(),
            name: repository,
            description: '',
            repository
          },
          latestVersion: null,
          releaseUrl: null,
          assets: [],
          updateAvailable: null,
          status: 'error',
          message:
            error instanceof Error
              ? error.message
              : String(error)
        } satisfies NovaRegistryEntry;
      }
    })
  );

  return results;
}

export function visibleInLibrary(
  entries: NovaRegistryEntry[]
): NovaRegistryEntry[] {
  return entries.filter(
    e =>
      e.status === 'ready' &&
      e.manifest.nova.visibility === 'library'
  );
}

export function visibleInAdmin(
  entries: NovaRegistryEntry[]
): NovaRegistryEntry[] {
  return entries.filter(
    e => e.manifest.nova.visibility === 'admin'
  );
}
