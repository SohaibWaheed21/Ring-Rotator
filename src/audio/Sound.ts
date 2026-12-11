// Sound: effects are synthesized with the Web Audio API (gameplan M8): plastic pops, wooden knocks,
// icy tinkles, pearly clinks per theme finish. Music is one licensed track (src/audio/music.mp3, a 96 kbps copy of
// Music/), looped gaplessly from a decoded buffer and shaped to the flow of play: muffled behind the
// menu and the level-complete screen, opening up as the board empties, ducked under jingles, and
// toned per chapter (bright, warm, airy). The audio context is created in idle time after load
// (creating one can take ~0.4 s on a slow laptop, too long to do on the first tap), starts on the
// first tap (browsers block sound before one), and is suspended while the tab is hidden or an ad plays.
import type { Theme } from '../render/palette';
import musicUrl from './music.mp3';

type Finish = Theme['finish'];
export type Sfx = 'tick' | 'grab' | 'locked' | 'click' | 'hint' | 'chapter' | 'complete' | 'drop' | 'boom';

const SFX_VOLUME = 0.6;
const MUSIC_VOLUME = 0.4; // a mastered track: under the effects, not over them

/** Where the player is: the music is muffled behind menus, open while playing, ducked for a win. */
export type Mood = 'menu' | 'play' | 'win';
const MUFFLED = 1100;        // Hz: low-pass behind the menu and the complete screen, like music in the next room
const PLAY_FROM = 2600;      // Hz: low-pass when a level starts; opens to OPEN as the board empties
const OPEN = 20000;
/** Per chapter, the track's tone (shelf gains in dB): plain and bright, warm wood, airy frost. */
const TONE: Record<Finish, [low: number, high: number]> = { plastic: [0, 0], wood: [3, -5], ice: [-3, 3], pearl: [5, -10] }; // pearl: under water

export class Sound {
  private ctx?: AudioContext;
  private sfx?: GainNode;
  private music?: GainNode;
  private noiseBuf?: AudioBuffer;
  private finish: Finish = 'plastic';
  private sfxOn = true;
  private musicOn = true;
  private mood: Mood = 'menu';
  private progress = 0; // share of the board cleared (0..1) while playing
  private shape?: { low: BiquadFilterNode; high: BiquadFilterNode; lowpass: BiquadFilterNode; level: GainNode; duck: GainNode };
  private unlocked = false;
  /** Dev readout (main.ts): what the audio is doing, to debug a silent phone. */
  debug = 'not created';

  constructor() {
    document.addEventListener('visibilitychange', () => (document.hidden ? this.pause() : this.resume()));
    const idle = window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 1000));
    idle(() => this.create());
    if (import.meta.env.DEV) (window as unknown as { __sound?: Sound }).__sound = this;
  }

  /** Call from any user gesture: resumes the audio context (browsers require a gesture). */
  unlock() {
    this.create();
    if (!document.hidden) this.resume();
    if (this.ctx && !this.unlocked) { // iPhones: a sound started inside the gesture unlocks audio for good (a silent one will do)
      this.unlocked = true;
      const src = this.ctx.createBufferSource();
      src.buffer = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
      src.connect(this.ctx.destination);
      src.start();
    }
  }

  /** The audio context and its fixed parts; starts suspended until a gesture resumes it. */
  private create() {
    if (!this.ctx) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return; // no Web Audio: play silently
      this.ctx = new Ctx();
      this.debug = 'loading music';
      this.sfx = this.gain(this.ctx.destination, this.sfxOn ? SFX_VOLUME : 0);
      this.music = this.gain(this.ctx.destination, this.musicOn ? MUSIC_VOLUME : 0);
      this.noiseBuf = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      void this.startMusic();
    }
  }

  setEnabled(sound: boolean, music: boolean) {
    [this.sfxOn, this.musicOn] = [sound, music];
    const t = this.ctx?.currentTime ?? 0;
    this.sfx?.gain.setTargetAtTime(sound ? SFX_VOLUME : 0, t, 0.05);
    this.music?.gain.setTargetAtTime(music ? MUSIC_VOLUME : 0, t, 0.3);
  }

  setTheme(finish: Finish) {
    this.finish = finish;
    this.shapeMusic();
  }

  /** Follow the game's flow: muffled in menus, opening up while playing, a dip for a win. */
  setMood(mood: Mood) {
    this.mood = mood;
    if (mood === 'play') this.progress = 0;
    this.shapeMusic();
  }

  /** While playing: how much of the board is cleared (0..1); the music opens up with it. */
  setProgress(cleared: number) {
    this.progress = cleared;
    this.shapeMusic();
  }

  /** Dip the music for `seconds` so a jingle comes through, then bring it back. */
  private duck(seconds: number, to = 0.35) {
    const d = this.shape?.duck.gain, t = this.ctx?.currentTime ?? 0;
    if (!d) return;
    d.cancelScheduledValues(t);
    d.setTargetAtTime(to, t, 0.04);
    d.setTargetAtTime(1, t + seconds, 0.5);
  }

  pause() {
    void this.ctx?.suspend();
  }

  resume() {
    // not only 'suspended': Safari also has 'interrupted' (after a call, Siri, or the screen locking)
    if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch((e) => (this.debug = `resume failed: ${e}`));
  }

  play(name: Sfx) {
    const c = this.ctx;
    if (!c || !this.sfxOn || c.state !== 'running') return;
    const t = c.currentTime;
    switch (name) {
      case 'tick': return this.tone(t, 1700 + Math.random() * 300, 0.025, 'triangle', 0.05);
      case 'grab': return this.tone(t, 700, 0.06, 'sine', 0.12, 1100);
      case 'click': return this.tone(t, 1250, 0.035, 'square', 0.03);
      case 'locked':
        this.tone(t, 150, 0.16, 'triangle', 0.3, 95);
        return this.noise(t, 0.07, 0.12, 'lowpass', 500);
      case 'hint':
        this.duck(0.6, 0.6);
        this.tone(t, 1319, 0.25, 'sine', 0.15);
        return this.tone(t + 0.12, 1760, 0.4, 'sine', 0.15);
      case 'chapter':
        this.duck(1.2);
        return [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(t + i * 0.09, f, 0.5, 'triangle', 0.1));
      case 'drop': // a cartoon falling whistle (the bomb's flight, ~0.75 s) over a fizzing fuse
        this.noise(t, 0.75, 0.04, 'highpass', 4000);
        return this.tone(t, 1900, 0.75, 'sine', 0.08, 500, 0.05);
      case 'boom': // the blast: a deep thump, a noisy roar that darkens, and some debris
        this.duck(1.2, 0.3);
        this.tone(t, 120, 0.6, 'sine', 0.6, 35);
        this.noise(t, 0.9, 0.5, 'lowpass', 2200, 150);
        return [0.08, 0.15, 0.24].forEach((d) => this.noise(t + d, 0.1, 0.12, 'bandpass', 1200 + Math.random() * 1500));
      case 'complete':
        this.duck(1.6, 0.25);
        [523, 659, 784].forEach((f, i) => this.tone(t + i * 0.12, f, 0.25, 'triangle', 0.16));
        this.tone(t + 0.36, 1047, 0.8, 'triangle', 0.18);
        return [2093, 2637, 3136].forEach((f, i) => this.tone(t + 0.45 + i * 0.07, f, 0.3, 'sine', 0.05)); // sparkle
    }
  }

  /** A ring (or rod) breaking, in the theme's material; `combo` (1, 2, ...) raises the pitch in a cascade. */
  shatter(combo = 1) {
    const c = this.ctx;
    if (!c || !this.sfxOn || c.state !== 'running') return;
    const t = c.currentTime, up = 2 ** ((combo - 1) * 2 / 12); // a whole tone higher per ring of the cascade
    this.noise(t, 0.22, 0.12, 'bandpass', 900 * up, 1500 * up); // whoosh as it flies out
    if (this.finish === 'wood') {
      this.tone(t, 190 * up, 0.2, 'triangle', 0.35, 120 * up);            // hollow knock
      for (let i = 0; i < 4; i++) this.noise(t + i * 0.035, 0.08, 0.2, 'bandpass', 700 + i * 250); // crunching splinters
    } else if (this.finish === 'ice') {
      this.noise(t, 0.18, 0.18, 'highpass', 5000);                         // glassy crash
      for (let i = 0; i < 6; i++) this.tone(t + Math.random() * 0.15, (2200 + Math.random() * 2600) * up, 0.35, 'sine', 0.07); // tinkles
    } else if (this.finish === 'pearl') {
      for (let i = 0; i < 3; i++) this.tone(t + i * 0.05, (1500 + i * 520) * up, 0.4, 'sine', 0.09); // pearly clinks
      this.tone(t + 0.04, 320 * up, 0.25, 'sine', 0.12, 900 * up);                                  // a bubble
    } else {
      this.tone(t, 560 * up, 0.12, 'square', 0.07, 280 * up);              // pop
      this.noise(t, 0.16, 0.2, 'highpass', 2500);                          // crackle
    }
  }

  /** A breeze gust (~2.6 s): a light airy breeze in the sky, soft wind in the forest, a whistling icy gust in the frost, bubbles on the reef. */
  gust(kind: 'sky' | 'wood' | 'ice' | 'pearl') {
    const c = this.ctx;
    if (!c || !this.sfxOn || c.state !== 'running') return;
    const t = c.currentTime, ice = kind === 'ice';
    if (kind === 'pearl') { // a stream of soft bubble blips
      for (let i = 0; i < 7; i++) this.tone(t + 0.15 + i * (0.18 + Math.random() * 0.2), 260 + Math.random() * 260, 0.18, 'sine', 0.05, 700 + Math.random() * 500);
      return;
    }
    if (kind === 'sky') { this.noise(t, 2.6, 0.05, 'bandpass', 800, 1300, 1.1); return; } // lighter and airier than the forest
    this.noise(t, 2.6, ice ? 0.1 : 0.08, 'bandpass', ice ? 1400 : 500, ice ? 2600 : 900, 0.9);
    if (ice) this.tone(t + 0.5, 1500, 1.6, 'sine', 0.025, 1700, 0.6);
  }

  private gain(to: AudioNode, value: number) {
    const g = this.ctx!.createGain();
    g.gain.value = value;
    g.connect(to);
    return g;
  }

  /** One note with a quick attack and an exponential fade; `to` glides the pitch; `attack` in seconds. */
  private tone(t: number, freq: number, dur: number, wave: OscillatorType, vol: number, to?: number, attack = 0.005, out = this.sfx!) {
    const c = this.ctx!, o = c.createOscillator(), g = this.gain(out, 0);
    o.type = wave;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /** Filtered white noise with an envelope; the filter sweeps from `freq` to `to`. */
  private noise(t: number, dur: number, vol: number, type: BiquadFilterType, freq: number, to = freq, attack = 0.005, out = this.sfx!) {
    const c = this.ctx!, src = c.createBufferSource(), f = c.createBiquadFilter(), g = this.gain(out, 0);
    src.buffer = this.noiseBuf!;
    src.loop = true;
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  /**
   * Decode the track and loop it from a buffer (an <audio loop> leaves a gap at the seam), through
   * tone shelves, a low-pass and two gains (mood level, jingle ducking). Fades in on first play.
   */
  private async startMusic() {
    const c = this.ctx!;
    const low = c.createBiquadFilter(), high = c.createBiquadFilter(), lowpass = c.createBiquadFilter();
    [low.type, low.frequency.value] = ['lowshelf', 250];
    [high.type, high.frequency.value] = ['highshelf', 4000];
    lowpass.type = 'lowpass';
    const level = this.gain(this.music!, 0), duck = this.gain(level, 1);
    low.connect(high).connect(lowpass).connect(duck);
    this.shape = { low, high, lowpass, level, duck };
    this.shapeMusic();
    try {
      const buf = await c.decodeAudioData(await (await fetch(musicUrl)).arrayBuffer());
      const src = c.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(low);
      src.start();
      this.debug = 'music playing';
    } catch (e) { this.debug = `no music: ${e}`; /* offline, or the browser cannot decode it: effects still play */ }
  }

  /** Set the music's filters and level for the current theme, mood and progress (smoothly). */
  private shapeMusic() {
    const m = this.shape, t = this.ctx?.currentTime ?? 0;
    if (!m) return;
    const [lowDb, highDb] = TONE[this.finish];
    m.low.gain.setTargetAtTime(lowDb, t, 0.5);
    m.high.gain.setTargetAtTime(highDb, t, 0.5);
    const play = this.mood === 'play';
    const cutoff = play ? PLAY_FROM * (OPEN / PLAY_FROM) ** this.progress : MUFFLED;
    m.lowpass.frequency.setTargetAtTime(cutoff, t, play ? 0.6 : 0.25);
    m.level.gain.setTargetAtTime(play ? 0.8 + 0.2 * this.progress : 0.7, t, 0.6); // the first call fades in from 0
  }
}
