// Score: our own scoring rule (placeholder until tuned; gameplan 9, experiment E5).
// Pure logic, no DOM. Game feeds it the departures of each move; Hud displays the total.

export const RING_POINTS = 100;

export class Score {
  total = 0;

  reset() {
    this.total = 0;
  }

  /** `n` rings left in one move. Cascades pay more: the k-th ring of a move is worth k x RING_POINTS. */
  addMove(n: number) {
    this.total += (RING_POINTS * n * (n + 1)) / 2;
    return this.total;
  }
}
