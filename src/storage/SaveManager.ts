// SaveManager: player progress in localStorage (gameplan 9.5). Every access is wrapped in
// try/catch because storage can be missing or blocked (private mode, portal iframes); the game
// then still works, it just forgets progress on reload. Game asks it what to play and reports wins.

const KEY = 'ringloop.save';

export interface SaveData {
  version: 1;
  completed: string[];           // level ids finished at least once
  best: Record<string, number>;  // best score per level id
}

const empty = (): SaveData => ({ version: 1, completed: [], best: {} });

export class SaveManager {
  private data: SaveData;

  constructor(private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null = SaveManager.defaultStorage()) {
    this.data = this.read();
  }

  isCompleted(id: string) {
    return this.data.completed.includes(id);
  }

  best(id: string) {
    return this.data.best[id] ?? 0;
  }

  /** Index of the first level not yet completed (or the last level if all are done). */
  resumeIndex(ids: readonly string[]) {
    const i = ids.findIndex((id) => !this.isCompleted(id));
    return i < 0 ? ids.length - 1 : i;
  }

  /** Level n is playable once the one before it is completed (level 0 always is). */
  isUnlocked(ids: readonly string[], n: number) {
    return n === 0 || this.isCompleted(ids[n - 1]);
  }

  complete(id: string, score: number) {
    if (!this.isCompleted(id)) this.data.completed.push(id);
    this.data.best[id] = Math.max(this.best(id), score);
    this.write();
  }

  private read(): SaveData {
    try {
      const raw = this.storage?.getItem(KEY);
      const d = raw ? (JSON.parse(raw) as SaveData) : null;
      return d?.version === 1 && Array.isArray(d.completed) && d.best ? d : empty();
    } catch {
      return empty();
    }
  }

  private write() {
    try {
      this.storage?.setItem(KEY, JSON.stringify(this.data));
    } catch {
      // storage full or blocked: keep playing without saving
    }
  }

  private static defaultStorage() {
    try {
      return globalThis.localStorage ?? null;
    } catch {
      return null; // accessing localStorage itself can throw in sandboxed iframes
    }
  }
}
