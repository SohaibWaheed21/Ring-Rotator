// LocalAdapter: PlatformAdapter for local dev and itch.io. itch.io has no ads: "Watch ad" says so and gives nothing;
// in dev, rewarded "ads" succeed at once so reward flows can be tested without a portal SDK.
import type { PlatformAdapter } from './PlatformAdapter';

export class LocalAdapter implements PlatformAdapter {
  readonly rewardedAds = import.meta.env.DEV;
  async initialize() {}
  gameplayStart() {}
  gameplayStop() {}
  async showMidgameAd() {}
  async showRewardedAd() {
    return true;
  }
}
