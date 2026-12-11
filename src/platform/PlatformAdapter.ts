// PlatformAdapter: the only door between game code and a portal SDK (Poki, CrazyGames, ...).
// Game calls these hooks; each portal gets its own adapter in M9. Ads must pause audio and
// input, and rewards are granted only when showRewardedAd resolves true.
export interface PlatformAdapter {
  /** Whether rewarded ads exist here; without them, "Watch ad" says the site allows none and gives nothing. */
  readonly rewardedAds: boolean;
  initialize(): Promise<void>;
  gameplayStart(): void;
  gameplayStop(): void;
  showMidgameAd(): Promise<void>;
  showRewardedAd(): Promise<boolean>;
}
