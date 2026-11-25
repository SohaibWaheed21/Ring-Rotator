// LocalAdapter: PlatformAdapter for local dev and itch.io. No ads; rewarded "ads" succeed
// at once so reward flows can be tested without a portal SDK.
import type { PlatformAdapter } from './PlatformAdapter';

export class LocalAdapter implements PlatformAdapter {
  async initialize() {}
  gameplayStart() {}
  gameplayStop() {}
  async showMidgameAd() {}
  async showRewardedAd() {
    return true;
  }
}
