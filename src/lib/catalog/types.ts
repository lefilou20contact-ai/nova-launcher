// Types partagés du catalogue NOVA.
// Ce dossier (types.ts, core.ts, github.ts) est volontairement "pur" : aucun import Svelte/Tauri,
// uniquement de la syntaxe TypeScript effaçable, pour être exécuté tel quel par Node
// (scripts/build-catalog.mjs, tests) ET par l'application.

export type OsName = 'linux' | 'windows' | 'macos' | 'unknown';
export type Arch = 'x86_64' | 'aarch64' | 'unknown';
export type InstallFormat = 'deb' | 'appimage' | 'exe' | 'msi' | 'dmg' | 'zip' | 'unknown';
export type NovaVisibility = 'library' | 'admin';

/** Une source déclarée dans config/nova-sources.json. */
export type SourceDef = {
  id: string;
  type: string; // aujourd'hui : "github-repo". Les autres types sont ignorés avec un message clair.
  repository: string; // "owner/repo"
  enabled: boolean;
  label?: string;
  category?: string; // repli si le manifeste distant n'en déclare pas
  publisher?: string; // repli si le manifeste distant n'en déclare pas
  note?: string;
};

export type SourcesConfig = {
  schemaVersion: 2;
  snapshotUrl?: string;
  sources: SourceDef[];
  warnings: string[]; // entrées ignorées à la lecture (type inconnu, dépôt invalide, doublon…)
};

export type PlatformSpec = {
  architecture?: Arch;
  preferredAsset?: string;
  fallbackAsset?: string;
  installMode?: string;
};

/** Contenu validé d'un nova-app.json (schemaVersion 1, champs optionnels additifs). */
export type NovaManifest = {
  schemaVersion: 1;
  nova: { enabled: boolean; visibility: NovaVisibility; kind: string };
  id: string;
  name: string;
  description: string;
  repository: string;
  iconUrl?: string;
  homepage?: string;
  publisher?: string;
  category?: string;
  tags?: string[];
  platforms?: Partial<Record<OsName, PlatformSpec>>;
};

export type CatalogAsset = {
  name: string;
  url: string;
  size: number;
  sha256?: string;
  format: InstallFormat;
};

export type CatalogRelease = {
  tag: string;
  version: string; // tag sans "v" initial
  url: string | null;
  prerelease: boolean;
  publishedAt: string | null;
  assets: CatalogAsset[];
};

export type EntryStatus = 'ready' | 'no-release' | 'invalid' | 'error' | 'disabled';
export type EntryOrigin = 'live' | 'cache' | 'snapshot';

export type CatalogApp = {
  id: string;
  sourceId: string;
  repository: string;
  name: string;
  description: string;
  kind: string; // "application", "game"…
  category: string;
  tags: string[];
  publisher: string;
  publisherFromOwner: boolean; // true si l'éditeur est déduit du propriétaire du dépôt
  iconUrl?: string;
  homepage?: string;
  visibility: NovaVisibility;
  platforms: Partial<Record<OsName, PlatformSpec>>;
  releases: CatalogRelease[]; // plus récente d'abord
  status: EntryStatus;
  message?: string;
  origin: EntryOrigin;
  fetchedAt: string; // ISO
};

export type Environment = {
  os: OsName;
  arch: Arch;
  canInstallDeb: boolean;
  canRunAppImage: boolean;
  native: boolean; // true dans l'application bureau (installation automatique possible)
};

export type AssetSelection = {
  compatible: boolean;
  reason?: string;
  recommended: CatalogAsset | null;
  alternatives: CatalogAsset[];
  /** true si recommended peut être installé automatiquement par NOVA dans cet environnement. */
  installable: boolean;
};

export type SourceReport = {
  sourceId: string;
  repository: string;
  status: EntryStatus;
  origin: EntryOrigin | 'none';
  message?: string;
};
