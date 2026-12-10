export type NovaVisibility = 'library' | 'admin';

export type NovaManifest = {
  schemaVersion: number;
  nova: {
    enabled: boolean;
    visibility: NovaVisibility;
    kind: string;
  };
  id: string;
  name: string;
  description: string;
  repository: string;
  iconUrl?: string;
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

export type NovaAsset = {
  name: string;
  url: string;
  size: number;
};

export type NovaRegistryStatus =
  | 'ready'
  | 'no-release'
  | 'invalid'
  | 'error';

export type NovaRegistryEntry = {
  manifest: NovaManifest;
  latestVersion: string | null;
  releaseUrl: string | null;
  assets: NovaAsset[];
  updateAvailable: boolean | null;
  status: NovaRegistryStatus;
  message?: string;
};

type GitHubRelease = {
  tag_name?: string;
  html_url?: string;
  assets?: Array<{
    name?: string;
    browser_download_url?: string;
    size?: number;
  }>;
};

type GitHubRepository = {
  default_branch: string;
};

const API = 'https://api.github.com';
const TIMEOUT = 15000;

// Définition de secours pour Plume si son manifeste distant manque temporairement.
// Un manifeste distant valide prend toujours la priorité.
const FALLBACK_MANIFESTS: Record<string, NovaManifest> = {
  'lefilou20contact-ai/plume-launcher': {
    schemaVersion: 1,
    nova: { enabled: true, visibility: 'library', kind: 'application' },
    id: 'plume-launcher',
    name: 'Plume Launcher',
    description: 'Launcher léger pour gérer et lancer des instances Minecraft.',
    repository: 'lefilou20contact-ai/plume-launcher',
    homepage: 'https://github.com/lefilou20contact-ai/plume-launcher',
    releaseApi: 'https://api.github.com/repos/lefilou20contact-ai/plume-launcher/releases/latest',
    platforms: {
      linux: {
        architecture: 'x86_64',
        preferredAsset: 'Plume_*_amd64.deb',
        fallbackAsset: 'Plume_*_amd64.AppImage',
        installMode: 'external_download'
      }
    },
    updateCheck: 'github_latest_release',
    autoInstall: false
  }
};

class GitHubError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message);
    this.name = 'GitHubError';
  }
}

function validRepo(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(value)
  );
}

function isSafeHttpsUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;

  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

function validateManifest(
  value: unknown,
  expectedRepo: string
): NovaManifest {
  if (!value || typeof value !== 'object') {
    throw new Error('Le fichier nova-app.json est invalide.');
  }

  const manifest = value as Partial<NovaManifest>;

  if (manifest.schemaVersion !== 1) {
    throw new Error('Version de schéma non prise en charge.');
  }

  if (
    !manifest.nova ||
    manifest.nova.enabled !== true
  ) {
    throw new Error('Projet désactivé dans le manifeste.');
  }

  if (
    manifest.nova.visibility !== 'library' &&
    manifest.nova.visibility !== 'admin'
  ) {
    throw new Error('Visibilité invalide.');
  }

  if (
    typeof manifest.nova.kind !== 'string' ||
    !manifest.nova.kind.trim()
  ) {
    throw new Error('Type de projet manquant.');
  }

  if (
    typeof manifest.id !== 'string' ||
    /^[a-z0-9][a-z0-9-]*$/.test(manifest.id) === false
  ) {
    throw new Error('Identifiant de projet invalide.');
  }

  if (
    typeof manifest.name !== 'string' ||
    !manifest.name.trim()
  ) {
    throw new Error('Nom du projet manquant.');
  }

  if (typeof manifest.description !== 'string') {
    throw new Error('Description du projet invalide.');
  }

  if (
    !validRepo(manifest.repository) ||
    manifest.repository.toLowerCase() !==
      expectedRepo.toLowerCase()
  ) {
    throw new Error(
      'Le dépôt déclaré ne correspond pas au dépôt analysé.'
    );
  }

  if (
    manifest.homepage !== undefined &&
    !isSafeHttpsUrl(manifest.homepage)
  ) {
    throw new Error('URL du projet invalide.');
  }

  if (
    manifest.iconUrl !== undefined &&
    !isSafeHttpsUrl(manifest.iconUrl)
  ) {
    throw new Error('URL de l’icône du projet invalide.');
  }

  if (manifest.releaseApi !== undefined) {
    const expectedUrl =
      `${API}/repos/${expectedRepo}/releases/latest`;

    if (manifest.releaseApi !== expectedUrl) {
      throw new Error(
        'URL de releases non autorisée pour ce dépôt.'
      );
    }
  }

  return manifest as NovaManifest;
}

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    headers: {
      Accept: 'application/vnd.github+json'
    },
    signal: AbortSignal.timeout(TIMEOUT)
  });

  if (!response.ok) {
    throw new GitHubError(
      `GitHub a répondu avec le code ${response.status}.`,
      response.status
    );
  }

  return await response.json() as T;
}

function placeholderManifest(
  repository: string
): NovaManifest {
  const safeId = repository
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'unknown-project';

  return {
    schemaVersion: 1,
    nova: {
      enabled: false,
      visibility: 'admin',
      kind: 'unknown'
    },
    id: `error-${safeId}`,
    name: repository,
    description: '',
    repository
  };
}

function createEntry(
  manifest: NovaManifest,
  status: NovaRegistryStatus,
  message?: string
): NovaRegistryEntry {
  return {
    manifest,
    latestVersion: null,
    releaseUrl: null,
    assets: [],
    updateAvailable: null,
    status,
    message
  };
}

function createAssetList(
  assets: GitHubRelease['assets']
): NovaAsset[] {
  if (!Array.isArray(assets)) return [];

  return assets
    .filter(asset =>
      typeof asset.name === 'string' &&
      isSafeHttpsUrl(asset.browser_download_url)
    )
    .map(asset => ({
      name: asset.name!,
      url: asset.browser_download_url!,
      size:
        typeof asset.size === 'number' &&
        Number.isFinite(asset.size)
          ? asset.size
          : 0
    }));
}

async function scanRepository(
  repository: string
): Promise<NovaRegistryEntry> {
  let manifest: NovaManifest = placeholderManifest(repository);

  // Étape 1 : vérifier le dépôt. Si l'API GitHub est temporairement
  // indisponible (notamment limite de requêtes), une source connue peut
  // continuer avec son manifeste de secours et son endpoint de release.
  let defaultBranch = '';

  try {
    const repo = await getJson<GitHubRepository>(
      `${API}/repos/${repository}`
    );
    if (typeof repo.default_branch === 'string') {
      defaultBranch = repo.default_branch;
    }
  } catch (error) {
    const fallback = FALLBACK_MANIFESTS[repository.toLowerCase()];
    if (!fallback) throw error;
    manifest = fallback;
  }

  if (!defaultBranch) {
    const fallback = FALLBACK_MANIFESTS[repository.toLowerCase()];
    if (!fallback) {
      return createEntry(
        placeholderManifest(repository),
        'error',
        'Branche principale introuvable.'
      );
    }
    manifest = fallback;
  }

  if (defaultBranch) {
    // Étape 2 : récupérer et valider le manifeste publié.
    const manifestUrl =
      `https://raw.githubusercontent.com/${repository}/` +
      `${encodeURIComponent(defaultBranch)}/nova-app.json`;

    const response = await fetch(manifestUrl, {
      signal: AbortSignal.timeout(TIMEOUT)
    });

    if (!response.ok) {
      const fallback = FALLBACK_MANIFESTS[repository.toLowerCase()];
      if (response.status === 404 && fallback) {
        manifest = fallback;
      } else {
        return createEntry(
          placeholderManifest(repository),
          response.status === 404 ? 'invalid' : 'error',
          response.status === 404
            ? 'Fichier nova-app.json introuvable.'
            : `Impossible de lire le manifeste (${response.status}).`
        );
      }
    } else {
      try {
        const rawManifest: unknown = await response.json();
        manifest = validateManifest(rawManifest, repository);
      } catch (error) {
        return createEntry(
          placeholderManifest(repository),
          'invalid',
          error instanceof Error
            ? error.message
            : 'Manifeste invalide.'
        );
      }
    }
  }

  // Étape 3 : récupérer la dernière release.
  const releaseUrl =
    manifest.releaseApi ||
    `${API}/repos/${repository}/releases/latest`;

  let release: GitHubRelease;

  try {
    release = await getJson<GitHubRelease>(releaseUrl);
  } catch (error) {
    if (
      error instanceof GitHubError &&
      error.status === 404
    ) {
      return createEntry(
        manifest,
        'no-release',
        'Projet valide, mais aucune release publiée.'
      );
    }

    return createEntry(
      manifest,
      'error',
      error instanceof Error
        ? error.message
        : 'Impossible de récupérer les releases.'
    );
  }

  if (!release || typeof release !== 'object') {
    return createEntry(
      manifest,
      'no-release',
      'Aucune release exploitable.'
    );
  }

  const safeReleaseUrl = isSafeHttpsUrl(release.html_url)
    ? release.html_url
    : null;

  return {
    manifest,
    latestVersion:
      typeof release.tag_name === 'string'
        ? release.tag_name
        : null,
    releaseUrl: safeReleaseUrl,
    assets: createAssetList(release.assets),
    updateAvailable: null,
    status: 'ready'
  };
}

export async function scanNovaSources(
  repositories: string[]
): Promise<NovaRegistryEntry[]> {
  const uniqueRepositories = [
    ...new Set(
      repositories
        .map(repository => repository.trim())
        .filter(validRepo)
    )
  ];

  return Promise.all(
    uniqueRepositories.map(async repository => {
      try {
        return await scanRepository(repository);
      } catch (error) {
        return createEntry(
          placeholderManifest(repository),
          'error',
          error instanceof Error
            ? error.message
            : 'Erreur inconnue pendant la vérification.'
        );
      }
    })
  );
}

export function visibleInLibrary(
  entries: NovaRegistryEntry[]
): NovaRegistryEntry[] {
  return entries.filter(entry =>
    entry.manifest.nova.enabled &&
    entry.manifest.nova.visibility === 'library'
  );
}

export function visibleInAdmin(
  entries: NovaRegistryEntry[]
): NovaRegistryEntry[] {
  return entries.filter(entry =>
    entry.manifest.nova.enabled &&
    entry.manifest.nova.visibility === 'admin'
  );
}

export function registryProblems(
  entries: NovaRegistryEntry[]
): NovaRegistryEntry[] {
  return entries.filter(entry =>
    entry.status === 'invalid' ||
    entry.status === 'error'
  );
}
