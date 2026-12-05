// CrazyGames HTML5 SDK v3 integration with safe fallbacks for local play.
// Loading/gameplay events, happytime, midgame + rewarded ads (audio muted and
// the game paused while an ad runs), cloud-synced data and the mute setting.
const MIDGAME_GAP_MS = 3 * 60 * 1000;

export class Platform {
  constructor() {
    this.sdk = null;
    this.available = false;
    this.env = 'local';
    this.lastMidgame = 0;
    this.lastRewarded = 0;
    this.adPlaying = false;
    this.gameplayOn = false;
    this.onAdStart = null; this.onAdEnd = null;
    this.onMuteChange = null;
  }

  async init() {
    const sdk = window.CrazyGames && window.CrazyGames.SDK;
    if (!sdk) return false;
    try {
      await Promise.race([sdk.init(), new Promise((_, rej) => setTimeout(() => rej(new Error('sdk init timeout')), 6000))]);
      this.sdk = sdk;
      this.env = sdk.environment || 'crazygames';
      this.available = this.env !== 'disabled';
      try {
        sdk.game.addSettingsChangeListener?.((s) => { if (s && 'muteAudio' in s) this.onMuteChange?.(!!s.muteAudio); });
        const st = sdk.game.settings;
        if (st && st.muteAudio) setTimeout(() => this.onMuteChange?.(true), 0);
      } catch (e) { /* optional */ }
      return this.available;
    } catch (e) {
      console.warn('[CrazyGames] SDK unavailable, running standalone:', e.message || e);
      this.sdk = null; this.available = false;
      return false;
    }
  }

  loadingStart() { try { this.sdk?.game.loadingStart(); } catch (e) { /* noop */ } }
  loadingStop() { try { this.sdk?.game.loadingStop(); } catch (e) { /* noop */ } }
  gameplayStart() { if (this.gameplayOn) return; this.gameplayOn = true; try { this.sdk?.game.gameplayStart(); } catch (e) { /* noop */ } }
  gameplayStop() { if (!this.gameplayOn) return; this.gameplayOn = false; try { this.sdk?.game.gameplayStop(); } catch (e) { /* noop */ } }
  happytime() { try { this.sdk?.game.happytime(); } catch (e) { /* noop */ } }

  canMidgame() { return Date.now() - this.lastMidgame > MIDGAME_GAP_MS; }

  // Resolves true when an ad finished, false when it errored or was unavailable.
  _ad(type) {
    return new Promise((resolve) => {
      if (!this.sdk || !this.available || this.adPlaying) { resolve(false); return; }
      let settled = false;
      const done = (ok) => {
        if (settled) return; settled = true;
        if (this.adPlaying) { this.adPlaying = false; this.onAdEnd?.(); }
        resolve(ok);
      };
      try {
        this.sdk.ad.requestAd(type, {
          adStarted: () => { this.adPlaying = true; this.onAdStart?.(); },
          adFinished: () => done(true),
          adError: (err) => { console.warn('[CrazyGames] ad error', err); done(false); },
        });
      } catch (e) { done(false); }
      // safety net so the game can never get stuck behind an ad
      setTimeout(() => done(false), 90000);
    });
  }

  async midgame() {
    if (!this.canMidgame()) return false;
    this.lastMidgame = Date.now();
    return this._ad('midgame');
  }

  async rewarded() {
    if (!this.sdk || !this.available) return 'unavailable';
    const ok = await this._ad('rewarded');
    if (ok) { this.lastRewarded = Date.now(); this.lastMidgame = Date.now(); }
    return ok ? 'ok' : 'failed';
  }

  // ---- data: SDK data module (cloud-synced for logged-in players) with localStorage fallback
  getItem(key) {
    try { if (this.sdk?.data) { const v = this.sdk.data.getItem(key); if (v !== null && v !== undefined) return v; } } catch (e) { /* noop */ }
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  setItem(key, value) {
    try { this.sdk?.data?.setItem(key, value); } catch (e) { /* noop */ }
    try { localStorage.setItem(key, value); } catch (e) { /* noop */ }
  }
  removeItem(key) {
    try { this.sdk?.data?.removeItem(key); } catch (e) { /* noop */ }
    try { localStorage.removeItem(key); } catch (e) { /* noop */ }
  }
}
