export type ControllerMode = 'default' | 'steam-input' | 'keyboard-map';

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
  iconUrl?: string;
  description?: string;
  controllerMode?: ControllerMode;
  steamAppId?: string;
  controllerLayout?: 'zqsd' | 'wasd' | 'arrows';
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
  iconUrl?: string;
  platform?: string;
};
