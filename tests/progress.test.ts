// Level system tests (M5): the registry, the loader's error messages, and saved progress,
// including storage that is missing or throws (the game must still run).
import { expect, test } from 'vitest';
import { LEVELS } from '../src/levels/registry';
import { parseLevel } from '../src/levels/LevelLoader';
import { HINT_EVERY, BOMB_EVERY, SaveManager, START_HINTS } from '../src/storage/SaveManager';

test('registry: 40 levels in order; every board of a level shares its id; generated levels have variants', () => {
  expect(LEVELS.length).toBe(40);
  LEVELS.forEach((boards, i) => {
    for (const b of boards) expect(b.id).toBe(`o-${String(i + 1).padStart(3, '0')}`);
  });
  expect(LEVELS.slice(8).every((boards) => boards.length >= 2)).toBe(true);
});

test('loader explains what is wrong', () => {
  expect(() => parseLevel(null, 'x.json')).toThrow('x.json: not an object');
  expect(() => parseLevel({ schema: 2 })).toThrow('unsupported schema 2');
  expect(() => parseLevel({ ...LEVELS[0][0], rings: [{ id: 'a' }] })).toThrow('ring 0 is malformed');
  expect(parseLevel(structuredClone(LEVELS[0][0]))).toEqual(LEVELS[0][0]);
});

/** In-memory stand-in for localStorage. */
const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};
const ids = ['o-001', 'o-002', 'o-003'];

test('progress: the fastest solve time is kept, and survives a reload', () => {
  const store = memory();
  const s = new SaveManager(store);
  s.complete('o-001', 300);
  expect(s.bestTime('o-001')).toBeUndefined(); // untimed wins record no time
  s.complete('o-001', 300, 42000);
  s.complete('o-001', 300, 50000); // a slower replay keeps the best
  s.complete('o-001', 300, 31000);
  expect(new SaveManager(store).bestTime('o-001')).toBe(31000);
});

test('progress: resume, unlock, best score, and it survives a reload', () => {
  const store = memory();
  const s = new SaveManager(store);
  expect(s.resumeIndex(ids)).toBe(0);
  expect(s.isUnlocked(ids, 1)).toBe(false);
  s.complete('o-001', 300);
  s.complete('o-001', 200); // a worse replay keeps the best
  expect(s.best('o-001')).toBe(300);
  expect(s.isUnlocked(ids, 1)).toBe(true);
  expect(new SaveManager(store).resumeIndex(ids)).toBe(1); // reloaded from storage
  for (const id of ids) s.complete(id, 1);
  expect(s.resumeIndex(ids)).toBe(2); // all done: stay on the last level
});

test('settings: default on, survive a reload, and a progress reset keeps them', () => {
  const store = memory();
  const s = new SaveManager(store);
  expect(s.settings).toEqual({ sound: true, music: true, vibration: true });
  s.setSetting('music', false);
  s.complete('o-001', 300);
  const reloaded = new SaveManager(store);
  expect(reloaded.settings.music).toBe(false);
  reloaded.resetProgress();
  expect(reloaded.isCompleted('o-001')).toBe(false);
  expect(reloaded.best('o-001')).toBe(0);
  expect(new SaveManager(store).settings).toEqual({ sound: true, music: false, vibration: true });
});

test('hints: a new player has START_HINTS, spending stops at zero, every HINT_EVERY first wins earn one', () => {
  const store = memory();
  const s = new SaveManager(store);
  expect(s.hints).toBe(START_HINTS);
  for (let i = 0; i < START_HINTS; i++) expect(s.useHint()).toBe(true);
  expect(s.useHint()).toBe(false);
  expect(s.hints).toBe(0);
  const earned = Array.from({ length: HINT_EVERY }, (_, i) => s.complete(`o-${100 + i}`, 1).hints);
  expect(earned).toEqual([...Array(HINT_EVERY - 1).fill(0), 1]);
  expect(s.complete('o-100', 5)).toEqual({ hints: 0, bombs: 0 }); // a replay earns nothing
  expect(new SaveManager(store).hints).toBe(1); // survives a reload
  s.addHints(2); // a rewarded ad, for example
  s.resetProgress();
  expect(s.hints).toBe(START_HINTS); // a reset starts over
});

test('progress: no storage, throwing storage, or corrupt data never break the game', () => {
  const throwing = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('full'); } };
  for (const storage of [null, throwing, { getItem: () => '{not json', setItem: () => {} }]) {
    const s = new SaveManager(storage);
    expect(() => s.complete('o-001', 100)).not.toThrow();
    expect(s.resumeIndex(ids)).toBe(1); // progress still counts for this session
  }
});

test('bombs: every BOMB_EVERY first wins earn one', () => {
  const s = new SaveManager(memory());
  const earned = Array.from({ length: BOMB_EVERY * 2 }, (_, i) => s.complete(`o-${200 + i}`, 1).bombs);
  expect(earned.filter(Boolean)).toHaveLength(2);
  expect(earned[BOMB_EVERY - 1]).toBe(1);
  expect(s.bombs).toBe(2);
});

test('bombs: none to start, spending stops at zero, kept across reloads, gone on reset', () => {
  const store = memory();
  const s = new SaveManager(store);
  expect(s.bombs).toBe(0);
  expect(s.useBomb()).toBe(false);
  s.addBombs(1); // the level 10 gift
  expect(new SaveManager(store).bombs).toBe(1);
  expect(s.useBomb()).toBe(true);
  expect(s.bombs).toBe(0);
  s.addBombs(2);
  s.resetProgress();
  expect(s.bombs).toBe(0);
});
