import type { Game } from './types';

const key = 'nova-library-v2';

export function readLibrary(): Game[] {
  try {
    return JSON.parse(
      localStorage.getItem(key) || '[]'
    ) as Game[];
  } catch {
    return [];
  }
}

export function saveLibrary(items: Game[]): void {
  localStorage.setItem(key, JSON.stringify(items));
}