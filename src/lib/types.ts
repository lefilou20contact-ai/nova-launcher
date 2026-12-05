export type Game = {
  id: string;
  title: string;
  executablePath: string;
  workingDirectory?: string;
  version: string;
  installedAt: string;
  sourceUrl?: string;
  installDir?: string;
  coverUrl?: string;
  description?: string;
};

export type CatalogItem = {
  id: string;
  title: string;
  version: string;
  description: string;
  downloadUrl: string;
  sha256?: string;
  executable: string;
  coverUrl?: string;
  platform?: string;
};