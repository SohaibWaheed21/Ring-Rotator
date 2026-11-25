// M0 sample test: proves Vitest runs. Replaced by real engine tests in M2.
import { expect, test } from 'vitest';
import { GAME_TITLE } from '../src/config';

test('game title is set', () => {
  expect(GAME_TITLE).toBe('RingLoop');
});
