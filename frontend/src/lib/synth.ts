/* Piano Web Audio à échantillons : Salamander Grand Piano (Yamaha C5, CC-BY 3.0,
   Alexander Holm), un enregistrement toutes les 3 demi-tons (public/piano/*.mp3).
   Chaque note joue l'échantillon le plus proche, transposé de ±1 demi-ton au plus.

   Réalisme :
   - étouffoir : au relâchement, le son s'éteint vite (plus vite dans l'aigu) ;
     au-dessus de Fa6 il n'y a pas d'étouffoir sur un vrai piano -> la note résonne ;
   - vélocité : volume + brillance (filtre passe-bas) ;
   - même touche rejouée : la note précédente est étouffée ;
   - petite réverbération de salle.
   Tant que les échantillons ne sont pas chargés, un synthé additif prend le relais. */

const freq = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

const SAMPLE_NAMES: [string, number][] = (() => {
  const out: [string, number][] = [["A0", 21]];
  const pcs: [string, number][] = [
    ["C", 0],
    ["Ds", 3],
    ["Fs", 6],
    ["A", 9],
  ];
  for (let o = 1; o <= 7; o++) for (const [n, pc] of pcs) out.push([`${n}${o}`, 12 * (o + 1) + pc]);
  out.push(["C8", 108]);
  return out;
})();

const NO_DAMPER_FROM = 90; // Fa#6 et au-dessus : cordes sans étouffoir
const MAX_VOICES = 96;

const PARTIALS: [number, number][] = [
  [1, 1],
  [2.001, 0.42],
  [3.004, 0.18],
  [4.01, 0.09],
  [5.02, 0.04],
];

type Voice = { midi: number; stop: (when?: number, tau?: number) => void; done: boolean };

export class PianoSynth {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private bus: GainNode | null = null; // entrée commune (sec + réverb)
  private samples = new Map<number, AudioBuffer>();
  private loading: Promise<void> | null = null;
  private voices: Voice[] = [];
  private byMidi = new Map<number, Voice>();
  volume = 0.6;

  private ensure(): AudioContext {
    if (!this.ctx) {
      const ctx = new AudioContext({ latencyHint: "interactive" });
      this.ctx = ctx;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 12;
      comp.ratio.value = 2.5;
      this.master = ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(comp).connect(ctx.destination);

      this.bus = ctx.createGain();
      this.bus.connect(this.master);
      const reverb = ctx.createConvolver();
      reverb.buffer = roomImpulse(ctx, 1.8);
      const wet = ctx.createGain();
      wet.gain.value = 0.22;
      this.bus.connect(reverb).connect(wet).connect(this.master);
    }
    return this.ctx;
  }

  /** Télécharge et décode les échantillons (une seule fois). */
  load(base = "/piano"): Promise<void> {
    if (this.loading) return this.loading;
    const ctx = this.ensure();
    this.loading = Promise.all(
      SAMPLE_NAMES.map(async ([name, midi]) => {
        try {
          const res = await fetch(`${base}/${name}.mp3`);
          if (!res.ok) return;
          this.samples.set(midi, await ctx.decodeAudioData(await res.arrayBuffer()));
        } catch {
          /* échantillon manquant : la note la plus proche servira */
        }
      }),
    ).then(() => undefined);
    return this.loading;
  }

  get ready() {
    return this.samples.size > 0;
  }

  async resume() {
    const ctx = this.ensure();
    void this.load();
    if (ctx.state === "suspended") await ctx.resume();
  }

  setVolume(v: number) {
    this.volume = v;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
  }

  /** Joue une note maintenant, touche tenue pendant `duration` secondes (temps réel). */
  play(midi: number, duration: number, velocity = 0.7) {
    const ctx = this.ensure();
    if (!this.bus) return;
    const now = ctx.currentTime + 0.005;

    // même touche frappée à nouveau : l'ancienne vibration est coupée par le marteau
    const prev = this.byMidi.get(midi);
    if (prev && !prev.done) prev.stop(now, 0.04);

    const voice = this.ready ? this.sampleVoice(ctx, midi, duration, velocity, now) : this.synthVoice(ctx, midi, duration, velocity, now);
    this.byMidi.set(midi, voice);
    this.voices.push(voice);
    if (this.voices.length > MAX_VOICES) {
      this.voices = this.voices.filter((v) => !v.done);
      while (this.voices.length > MAX_VOICES) this.voices.shift()!.stop(now, 0.05);
    }
  }

  private sampleVoice(ctx: AudioContext, midi: number, duration: number, velocity: number, now: number): Voice {
    let ref = -1;
    for (const m of this.samples.keys()) if (ref < 0 || Math.abs(m - midi) < Math.abs(ref - midi)) ref = m;
    const buf = this.samples.get(ref)!;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = Math.pow(2, (midi - ref) / 12);

    // vélocité : volume (courbe) + brillance
    const v = Math.max(0.05, Math.min(1, velocity));
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 1800 + 18000 * v * v;
    lp.Q.value = 0.5;
    const out = ctx.createGain();
    out.gain.value = 0.9 * Math.pow(v, 1.4);
    src.connect(lp).connect(out).connect(this.bus!);

    const natural = buf.duration / src.playbackRate.value;
    const hold = Math.max(0.09, duration);
    // étouffoir : extinction plus rapide dans l'aigu, plus lente dans le grave
    const tau = midi >= NO_DAMPER_FROM ? Infinity : 0.035 + 0.25 * Math.max(0, Math.min(1, (72 - midi) / 48));
    const voice: Voice = {
      midi,
      done: false,
      stop: (when = ctx.currentTime, t = 0.05) => {
        if (voice.done) return;
        voice.done = true;
        out.gain.cancelScheduledValues(when);
        out.gain.setTargetAtTime(0, when, t);
        try {
          src.stop(when + 6 * t);
        } catch {}
      },
    };
    src.start(now);
    if (Number.isFinite(tau) && hold < natural) {
      out.gain.setTargetAtTime(0, now + hold, tau);
      src.stop(Math.min(now + natural, now + hold + 6 * tau));
    }
    src.addEventListener("ended", () => {
      voice.done = true;
      if (this.byMidi.get(midi) === voice) this.byMidi.delete(midi);
    });
    return voice;
  }

  /** Repli sans échantillons : quelques partiels avec attaque percussive. */
  private synthVoice(ctx: AudioContext, midi: number, duration: number, velocity: number, now: number): Voice {
    const f = freq(midi);
    const natural = Math.max(0.6, 4.5 - (midi - 40) * 0.06);
    const hold = Math.min(duration, natural);
    const release = 0.25;
    const out = ctx.createGain();
    const peak = 0.16 * (0.35 + 0.65 * velocity);
    out.gain.setValueAtTime(0, now);
    out.gain.linearRampToValueAtTime(peak, now + 0.006);
    out.gain.exponentialRampToValueAtTime(peak * 0.45, now + 0.25);
    out.gain.exponentialRampToValueAtTime(Math.max(0.0005, peak * 0.12), now + Math.max(0.3, natural));
    out.gain.setTargetAtTime(0.0001, now + hold, release / 3);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(Math.min(16000, f * 14), now);
    lp.frequency.exponentialRampToValueAtTime(Math.min(8000, f * 4), now + 0.6);
    lp.connect(out).connect(this.bus!);
    const oscs: OscillatorNode[] = [];
    for (const [ratio, amp] of PARTIALS) {
      if (f * ratio > 18000) break;
      const o = ctx.createOscillator();
      o.frequency.value = f * ratio;
      const g = ctx.createGain();
      g.gain.value = amp;
      o.connect(g).connect(lp);
      o.start(now);
      o.stop(now + hold + release * 2);
      oscs.push(o);
    }
    const voice: Voice = {
      midi,
      done: false,
      stop: (when = ctx.currentTime, t = 0.03) => {
        voice.done = true;
        out.gain.cancelScheduledValues(when);
        out.gain.setTargetAtTime(0.0001, when, t);
        oscs.forEach((o) => {
          try {
            o.stop(when + 6 * t);
          } catch {}
        });
      },
    };
    oscs[0]?.addEventListener("ended", () => (voice.done = true));
    return voice;
  }

  stopAll() {
    const when = this.ctx?.currentTime ?? 0;
    this.voices.forEach((v) => v.stop(when, 0.04));
    this.voices = [];
    this.byMidi.clear();
  }
}

/** Réponse impulsionnelle synthétique d'une petite salle (bruit stéréo à décroissance exponentielle). */
function roomImpulse(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * seconds);
  const buf = ctx.createBuffer(2, len, rate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / rate;
      // bruit filtré (les aigus s'amortissent plus vite dans une salle)
      const a = 0.25 + 0.6 * Math.min(1, t / seconds);
      lp = lp + (1 - a) * ((Math.random() * 2 - 1) - lp);
      d[i] = lp * Math.pow(1 - t / seconds, 2.2) * (t < 0.012 ? t / 0.012 : 1);
    }
  }
  return buf;
}
