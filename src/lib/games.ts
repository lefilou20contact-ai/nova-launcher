export type Game = {
  id: string;
  title: string;
  executablePath: string;
  workingDirectory?: string;
  adminLicenseFile?: string;
  version: string;
  installedAt: string;
};

const storageKey = 'nova-library-v1';

export function readLibrary(): Game[] {
  try {
    const saved = localStorage.getItem(storageKey);
    return saved ? JSON.parse(saved) as Game[] : [];
  } catch {
    return [];
  }
}

export function saveLibrary(games: Game[]): void {
  localStorage.setItem(storageKey, JSON.stringify(games));
}
