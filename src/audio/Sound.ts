// Sound: every effect and the music are synthesized with the Web Audio API (gameplan M8). There
// are no audio files: nothing to download and nothing to license, and each theme can sound
// different for free. Effects follow the theme's finish (plastic pops, wooden knocks, icy
// tinkles); music is a soft generated loop per theme. The audio context is created in idle time
// after load (creating one can take ~0.4 s on a slow laptop, too long to do on the first tap), starts
// on the first tap (browsers block sound before one), and is suspended while the tab is hidden or an ad plays.
import type { Theme } from '../render/palette';

type Finish = Theme['finish'];
export type Sfx = 'tick' | 'grab' | 'locked' | 'click' | 'hint' | 'chapter' | 'complete';

const SFX_VOLUME = 0.6;
const MUSIC_VOLUME = 0.5;
const LOOKAHEAD = 0.6; // seconds of music scheduled ahead

/**
 * A song per theme: a calm chill-pop loop built to hold attention without getting in the way.
 * A repeating hook (rhythm + melodic contour, snapped to the current chord so it always fits),
 * a warm chord progression, bass, a sparkly arpeggio and a soft beat. Layers enter one by one,
 * the melody switches between two sections, and every 16th bar drops to a breakdown before the
 * beat returns: small cycles of anticipation and payoff.
 * Chords are semitones above the key's root, one chord per bar.
 */
interface Song {
  bpm: number;
  root: number;            // Hz of the key's root
  chords: number[][];      // one per bar, looping
  lead: OscillatorType;
  leadDecay: number;       // seconds: short pluck to long bell
  arpDecay: number;
  hooks: [rhythm: number[], contour: number[]][]; // section A and B: 16th-note steps in a 2-bar phrase, target scale degrees
}
const SONGS: Record<Finish, Song> = {
  plastic: { // Sunny Sky: bright and bouncy, the uplifting I-V-vi-IV
    bpm: 104, root: 262, lead: 'triangle', leadDecay: 0.32, arpDecay: 0.14,
    chords: [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]],
    hooks: [[[0, 3, 6, 8, 12, 16, 19, 22, 24], [4, 5, 7, 5, 4, 2, 4, 5, 2]], [[0, 2, 4, 8, 10, 16, 20, 24, 28], [7, 9, 7, 5, 4, 5, 4, 2, 0]]],
  },
  wood: { // Whispering Woods: warm and woody, vi-IV-I-V, soft marimba lead
    bpm: 96, root: 247, lead: 'sine', leadDecay: 0.28, arpDecay: 0.12,
    chords: [[9, 12, 16], [5, 9, 12], [0, 4, 7], [7, 11, 14]],
    hooks: [[[0, 4, 6, 10, 12, 16, 18, 22], [9, 7, 9, 12, 11, 9, 7, 4]], [[0, 3, 6, 8, 16, 19, 22, 24, 28], [4, 5, 7, 9, 7, 5, 4, 2, 4]]],
  },
  ice: { // Frosty Peaks: dreamy and sparkling, major-seventh chords, ringing bells
    bpm: 88, root: 330, lead: 'sine', leadDecay: 1.1, arpDecay: 0.5,
    chords: [[0, 4, 7, 11], [9, 12, 16, 19], [5, 9, 12, 16], [7, 11, 14, 17]],
    hooks: [[[0, 6, 8, 12, 16, 22, 24], [11, 9, 7, 4, 7, 9, 7]], [[0, 4, 8, 12, 16, 20, 24, 28], [14, 12, 11, 9, 11, 12, 14, 16]]],
  },
};
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
/** Bars at which each layer joins after the music starts (the build-up). */
const ENTER = { pad: 0, bass: 2, arp: 4, beat: 6, lead: 8 };

/** Scale degree (0 = root, 7 = octave) to semitones. */
const degree = (d: number) => MAJOR[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7);

/** The chord tone (any octave) closest to `target` semitones: the hook bends to fit each chord. */
const snap = (target: number, chord: number[]) => {
  let best = target, bestD = Infinity;
  for (const c of chord) for (const o of [-24, -12, 0, 12, 24]) {
    const d = Math.abs(c + o - target);
    if (d < bestD) [best, bestD] = [c + o, d];
  }
  return best;
};

export class Sound {
  private ctx?: AudioContext;
  private sfx?: GainNode;
  private music?: GainNode;
  private noiseBuf?: AudioBuffer;
  private finish: Finish = 'plastic';
  private sfxOn = true;
  private musicOn = true;
  private nextNote = 0; // audio time of the next scheduled 16th note
  private step = 0;     // 16th notes since the music started

  constructor() {
    document.addEventListener('visibilitychange', () => (document.hidden ? this.pause() : this.resume()));
    const idle = window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 1000));
    idle(() => this.create());
  }

  /** Call from any user gesture: resumes the audio context (browsers require a gesture). */
  unlock() {
    this.create();
    if (!document.hidden) this.resume();
  }

  /** The audio context and its fixed parts; starts suspended until a gesture resumes it. */
  private create() {
    if (!this.ctx) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return; // no Web Audio: play silently
      this.ctx = new Ctx();
      this.sfx = this.gain(this.ctx.destination, this.sfxOn ? SFX_VOLUME : 0);
      this.music = this.gain(this.ctx.destination, this.musicOn ? MUSIC_VOLUME : 0);
      this.noiseBuf = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.startMusic();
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
  }

  pause() {
    void this.ctx?.suspend();
  }

  resume() {
    if (this.ctx?.state === 'suspended') void this.ctx.resume();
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
        this.tone(t, 1319, 0.25, 'sine', 0.15);
        return this.tone(t + 0.12, 1760, 0.4, 'sine', 0.15);
      case 'chapter':
        return [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(t + i * 0.09, f, 0.5, 'triangle', 0.1));
      case 'complete':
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
    } else {
      this.tone(t, 560 * up, 0.12, 'square', 0.07, 280 * up);              // pop
      this.noise(t, 0.16, 0.2, 'highpass', 2500);                          // crackle
    }
  }

  /** A breeze gust (~2.6 s): soft wind in the forest, a whistling icy gust in the frost. */
  gust(kind: 'wood' | 'ice') {
    const c = this.ctx;
    if (!c || !this.sfxOn || c.state !== 'running') return;
    const t = c.currentTime, ice = kind === 'ice';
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

  /** The music loop: schedules 16th notes a little ahead of the audio clock. */
  private startMusic() {
    this.nextNote = this.ctx!.currentTime + 0.3;
    window.setInterval(() => {
      const c = this.ctx!;
      if (c.state !== 'running' || !this.musicOn) { this.nextNote = c.currentTime + 0.3; return; }
      while (this.nextNote < c.currentTime + LOOKAHEAD) {
        this.playStep(this.nextNote, this.step);
        this.nextNote += 60 / SONGS[this.finish].bpm / 4;
        this.step++;
      }
    }, 150);
  }

  /** Everything that sounds on one 16th-note step of the song. */
  private playStep(t: number, step: number) {
    const song = SONGS[this.finish], out = this.music!;
    const bar = Math.floor(step / 16), s16 = step % 16;
    const chord = song.chords[bar % song.chords.length];
    const hz = (semi: number) => song.root * 2 ** (semi / 12);
    const breakdown = bar % 16 === 15;          // a quiet bar before the beat comes back
    const section = Math.floor(bar / 8) % 2;    // A, then B, then A...
    const beat16 = 60 / song.bpm / 4;

    if (s16 === 0 && bar >= ENTER.pad) {        // pad: the whole chord, soft and slow
      for (const n of chord) this.tone(t, hz(n), beat16 * 16, 'sine', 0.035, undefined, 0.35, out);
    }
    if (bar >= ENTER.bass && !breakdown && [0, 6, 8, 14].includes(s16)) { // bass: bouncing root, a fifth before the next bar
      this.tone(t, hz(chord[0] - 24 + (s16 === 14 ? 7 : 0)), beat16 * 3, 'sine', 0.2, undefined, 0.01, out);
    }
    if (bar >= ENTER.arp && s16 % 2 === 0) {    // arpeggio: chord tones climbing an octave up
      const i = (s16 / 2) % (chord.length + 1);
      this.tone(t, hz(chord[i % chord.length] + 12 + (i === chord.length ? 12 : 0)), song.arpDecay, 'triangle', breakdown ? 0.025 : 0.04, undefined, 0.005, out);
    }
    if (bar >= ENTER.beat && !breakdown) {      // soft beat: kick, snap, shaker
      if (s16 === 0 || s16 === 8 || (section && s16 === 10)) this.tone(t, 110, 0.22, 'sine', 0.3, 42, 0.003, out);
      if (s16 === 4 || s16 === 12) this.noise(t, 0.07, 0.09, 'bandpass', 1900, 1900, 0.002, out);
      if (s16 % 2 === 1 || (section && s16 % 4 === 2)) this.noise(t, 0.035, s16 % 4 === 3 ? 0.035 : 0.02, 'highpass', 7500, 7500, 0.002, out);
    }
    if (bar >= ENTER.lead) {                    // the hook: a 2-bar phrase, snapped to each bar's chord
      const [rhythm, contour] = song.hooks[section];
      const i = rhythm.indexOf(step % 32);
      if (i >= 0) {
        const semi = snap(degree(contour[i]) + 12, chord.map((n) => n + 12));
        const last = i === rhythm.length - 1;
        this.tone(t, hz(semi), song.leadDecay * (last ? 1.8 : 1), song.lead, 0.11, undefined, 0.01, out);
        if (song.lead === 'sine') this.tone(t, hz(semi + 12), song.leadDecay * 0.5, 'sine', 0.025, undefined, 0.01, out); // a soft overtone: rounder, bell-like
      }
    }
  }
}

