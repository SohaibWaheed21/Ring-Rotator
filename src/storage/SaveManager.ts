// SaveManager: player progress, hints, bombs and settings in localStorage (gameplan 9.4, 9.5). Every access is wrapped in
// try/catch because storage can be missing or blocked (private mode, portal iframes); the game
// then still works, it just forgets progress on reload. Game asks it what to play and reports wins.

const KEY = 'ringloop.save';

export interface Settings { sound: boolean; music: boolean; vibration: boolean; }

export interface SaveData {
  version: 1;
  completed: string[];           // level ids finished at least once
  best: Record<string, number>;  // best score per level id
  settings?: Partial<Settings>;  // optional: saves from before settings existed have none
  hints?: number;                // hints in stock; missing means a new player (START_HINTS)
  seen?: string[];               // one-time tutorials already shown (e.g. 'hints')
  bombs?: number;                // bombs in stock (from level 10: one as a gift, more from rewarded ads)
  times?: Record<string, number>; // fastest solve per level id, in ms
}

const DEFAULT_SETTINGS: Settings = { sound: true, music: true, vibration: true };
export const START_HINTS = 2;  // a new player's hints
export const HINT_EVERY = 5;   // one more hint for every this many levels finished for the first time
export const BOMB_EVERY = 10;  // and one more bomb for every this many (a chapter)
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

  /** Fastest solve of a level in ms, if it was ever timed. */
  bestTime(id: string): number | undefined {
    return this.data.times?.[id];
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

  get settings(): Settings {
    return { ...DEFAULT_SETTINGS, ...this.data.settings };
  }

  setSetting(key: keyof Settings, on: boolean) {
    this.data.settings = { ...this.data.settings, [key]: on };
    this.write();
  }

  /** Whether a one-time tutorial was already shown. */
  hasSeen(key: string) {
    return !!this.data.seen?.includes(key);
  }

  markSeen(key: string) {
    if (this.hasSeen(key)) return;
    this.data.seen = [...(this.data.seen ?? []), key];
    this.write();
  }

  get hints() {
    return this.data.hints ?? START_HINTS;
  }

  addHints(n: number) {
    this.data.hints = this.hints + n;
    this.write();
  }

  /** Spend a hint; false (and nothing spent) when there are none. */
  useHint() {
    if (this.hints < 1) return false;
    this.addHints(-1);
    return true;
  }

  get bombs() {
    return this.data.bombs ?? 0;
  }

  addBombs(n: number) {
    this.data.bombs = this.bombs + n;
    this.write();
  }

  /** Spend a bomb; false (and nothing spent) when there are none. */
  useBomb() {
    if (this.bombs < 1) return false;
    this.addBombs(-1);
    return true;
  }

  /** Forget all progress, best scores and hints; settings stay. */
  resetProgress() {
    this.data = { ...empty(), settings: this.data.settings };
    this.write();
  }

  /** Record a win; returns what it earned: a hint per HINT_EVERY and a bomb per BOMB_EVERY levels finished for the first time. */
  complete(id: string, score: number, ms?: number) {
    const first = !this.isCompleted(id);
    if (first) this.data.completed.push(id);
    const n = this.data.completed.length;
    const hints = first && n % HINT_EVERY === 0 ? 1 : 0, bombs = first && n % BOMB_EVERY === 0 ? 1 : 0;
    this.data.hints = this.hints + hints;
    this.data.bombs = this.bombs + bombs;
    this.data.best[id] = Math.max(this.best(id), score);
    if (ms !== undefined) this.data.times = { ...this.data.times, [id]: Math.min(this.bestTime(id) ?? Infinity, ms) };
    this.write();
    return { hints, bombs };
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
