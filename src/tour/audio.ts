import type { DayMode } from "./world";
import type { DoorSfxKind } from "./context";

/**
 * Full procedural Web Audio engine — zero external audio files, zero autoplay
 * until the user clicks "Begin the walkthrough", and muted cleanly with one toggle.
 * Includes:
 * - Outdoor wind bed, day/afternoon birdsong bed, night crickets
 * - Spatial terrace fire bowl rumble & intermittent ember crackles
 * - Surface-aware footsteps (wood/stone indoors, gravel/lawn outdoors, stairs)
 * - Collision bump ("dashing with things") with strength scaling & cooldown
 * - Door/gate open & close (wood door latch, heavy gate swing, glass slider)
 * - Subtle jhula swing creak synced to pendulum peaks
 * - Live garden bird chirps synced to 3D birds
 */
export class Ambience {
  private ac: AudioContext | null = null;
  private master: GainNode | null = null;
  private wind: GainNode | null = null;
  private birds: GainNode | null = null;
  private crickets: GainNode | null = null;
  private fireBus: GainNode | null = null;
  private rainBus: GainNode | null = null;
  private waterfallBus: GainNode | null = null;
  private shoreBus: GainNode | null = null;
  private shoreFilter: BiquadFilterNode | null = null;
  private airplaneBus: GainNode | null = null;
  private airplaneAirLp: BiquadFilterNode | null = null;
  private airplanePanner: StereoPannerNode | null = null;
  private airplaneRoarLo: BiquadFilterNode | null = null;
  private airplaneRoarHi: BiquadFilterNode | null = null;
  private airplaneFanA: OscillatorNode | null = null;
  private airplaneFanB: OscillatorNode | null = null;
  private airplaneFanHarm: OscillatorNode | null = null;
  private airplaneFanGain: GainNode | null = null;
  private airplaneGainLevel = 0;
  private raining = false;
  private noise: AudioBuffer | null = null;
  private whiteNoise: AudioBuffer | null = null;
  private timer = 0;
  private mode: DayMode = "afternoon";
  private muted = false;
  private running = false;
  private lastBump = 0;
  private lastCreak = 0;
  private fireProximity = 0;
  private waterfallProximity = 0;
  private beachProximity = 0;
  private nextShoreWaveAt = 0;
  private nextChirpAt = 0;
  private nextWaveAt = 0;
  private outdoorFactor = 1;

  private makeWhiteNoise(ac: AudioContext) {
    // Flat-spectrum noise: real splash spray is bright and hissy, which the
    // brown (integrated) buffer below physically cannot reproduce.
    const buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  private makeNoise(ac: AudioContext) {
    const buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      d[i] = last * 3.2;
    }
    return buf;
  }

  private loopNoise(ac: AudioContext, dest: GainNode, freq: number, q: number, gain: number) {
    const src = ac.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filt = ac.createBiquadFilter();
    filt.type = "bandpass";
    filt.frequency.value = freq;
    filt.Q.value = q;
    const g = ac.createGain();
    g.gain.value = gain;
    src.connect(filt).connect(g).connect(dest);
    src.start();
    return src;
  }

  start() {
    if (this.running) {
      if (this.ac && this.ac.state === "suspended") this.ac.resume().catch(() => undefined);
      return;
    }
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    try {
      const ac = new Ctor();
      this.ac = ac;
      this.noise = this.makeNoise(ac);
      this.whiteNoise = this.makeWhiteNoise(ac);
      this.master = ac.createGain();
      this.master.gain.value = this.muted ? 0 : 0.55;
      this.master.connect(ac.destination);

      this.wind = ac.createGain();
      this.wind.gain.value = 0.45;
      this.wind.connect(this.master);
      this.loopNoise(ac, this.wind, 380, 0.6, 0.14);
      this.loopNoise(ac, this.wind, 120, 0.8, 0.18);

      this.birds = ac.createGain();
      this.birds.gain.value = 0;
      this.birds.connect(this.master);

      this.crickets = ac.createGain();
      this.crickets.gain.value = 0;
      this.crickets.connect(this.master);
      this.loopNoise(ac, this.crickets, 4600, 22, 0.45);

      // Rain: layered broadband hiss plus a low wash, faded by the weather toggle.
      this.rainBus = ac.createGain();
      this.rainBus.gain.value = 0;
      this.rainBus.connect(this.master);
      this.loopNoise(ac, this.rainBus, 1800, 0.45, 0.5);
      this.loopNoise(ac, this.rainBus, 5200, 0.7, 0.16);
      this.loopNoise(ac, this.rainBus, 620, 0.6, 0.22);

      // Terrace fire bowl warm low rumble bus (gain updated by proximity)
      this.fireBus = ac.createGain();
      this.fireBus.gain.value = 0;
      this.fireBus.connect(this.master);
      this.loopNoise(ac, this.fireBus, 160, 0.9, 0.55);
      this.loopNoise(ac, this.fireBus, 650, 1.2, 0.14);

      // Park mountain waterfall + stream multi-layer rushing water bus (plunge rumble + cascade roar + spray hiss)
      this.waterfallBus = ac.createGain();
      this.waterfallBus.gain.value = 0;
      this.waterfallBus.connect(this.master);
      this.loopNoise(ac, this.waterfallBus, 115, 0.55, 0.62); // deep plunge-pool bass rumble
      this.loopNoise(ac, this.waterfallBus, 520, 0.65, 0.44); // heavy falling-water body roar
      this.loopNoise(ac, this.waterfallBus, 1550, 0.75, 0.24); // turbulent rapids & cascade
      this.loopNoise(ac, this.waterfallBus, 4200, 0.9, 0.12); // crisp splash & spray mist hiss

      // Coastal surf: a continuous wash plus independently enveloped breaking waves.
      this.shoreBus = ac.createGain();
      this.shoreBus.gain.value = 0;
      this.shoreFilter = ac.createBiquadFilter();
      this.shoreFilter.type = "lowpass";
      this.shoreFilter.frequency.value = 4200;
      this.shoreFilter.Q.value = 0.45;
      this.shoreBus.connect(this.shoreFilter).connect(this.master);
      this.loopNoise(ac, this.shoreBus, 95, 0.55, 0.34);
      this.loopNoise(ac, this.shoreBus, 430, 0.62, 0.28);
      this.loopNoise(ac, this.shoreBus, 1450, 0.72, 0.17);
      this.loopNoise(ac, this.shoreBus, 3600, 0.9, 0.07);

      // Realistic overhead commercial jetliner sound bus: sub-bass exhaust rumble + sweeping jet wash
      // + dual high-bypass N1 turbofan hum + atmospheric air-absorption lowpass + live stereo panning
      this.airplaneBus = ac.createGain();
      this.airplaneBus.gain.value = 0;
      this.airplaneAirLp = ac.createBiquadFilter();
      this.airplaneAirLp.type = "lowpass";
      this.airplaneAirLp.frequency.value = 1200;
      this.airplaneAirLp.Q.value = 0.6;
      if (typeof ac.createStereoPanner === "function") {
        this.airplanePanner = ac.createStereoPanner();
        this.airplanePanner.pan.value = 0;
        this.airplaneBus.connect(this.airplaneAirLp).connect(this.airplanePanner).connect(this.master);
      } else {
        this.airplaneBus.connect(this.airplaneAirLp).connect(this.master);
      }

      // Layer 1: Deep sub-bass atmospheric jet exhaust rumble
      this.loopNoise(ac, this.airplaneBus, 78, 0.58, 0.85);

      // Layer 2 & 3: Sweeping hollow aerodynamic jet-wash roar (frequency shifts live with Doppler)
      const roarSrcA = ac.createBufferSource();
      roarSrcA.buffer = this.noise;
      roarSrcA.loop = true;
      roarSrcA.playbackRate.value = 0.88;
      this.airplaneRoarLo = ac.createBiquadFilter();
      this.airplaneRoarLo.type = "bandpass";
      this.airplaneRoarLo.frequency.value = 285;
      this.airplaneRoarLo.Q.value = 0.72;
      const roarGA = ac.createGain();
      roarGA.gain.value = 0.58;
      roarSrcA.connect(this.airplaneRoarLo).connect(roarGA).connect(this.airplaneBus);
      roarSrcA.start(0, 0.2);

      const roarSrcB = ac.createBufferSource();
      roarSrcB.buffer = this.noise;
      roarSrcB.loop = true;
      roarSrcB.playbackRate.value = 1.24;
      this.airplaneRoarHi = ac.createBiquadFilter();
      this.airplaneRoarHi.type = "bandpass";
      this.airplaneRoarHi.frequency.value = 780;
      this.airplaneRoarHi.Q.value = 0.85;
      const roarGB = ac.createGain();
      roarGB.gain.value = 0.34;
      roarSrcB.connect(this.airplaneRoarHi).connect(roarGB).connect(this.airplaneBus);
      roarSrcB.start(0, 0.85);

      // Layer 4: Subtle twin detuned N1 turbofan hum + upper compressor whine (Doppler shifted)
      this.airplaneFanGain = ac.createGain();
      this.airplaneFanGain.gain.value = 0.042;
      const fanBp = ac.createBiquadFilter();
      fanBp.type = "bandpass";
      fanBp.frequency.value = 420;
      fanBp.Q.value = 1.1;
      this.airplaneFanGain.connect(fanBp).connect(this.airplaneBus);

      this.airplaneFanA = ac.createOscillator();
      this.airplaneFanA.type = "sawtooth";
      this.airplaneFanA.frequency.value = 178;
      const gFA = ac.createGain();
      gFA.gain.value = 0.42;
      this.airplaneFanA.connect(gFA).connect(this.airplaneFanGain);
      this.airplaneFanA.start();

      this.airplaneFanB = ac.createOscillator();
      this.airplaneFanB.type = "triangle";
      this.airplaneFanB.frequency.value = 183.5;
      const gFB = ac.createGain();
      gFB.gain.value = 0.46;
      this.airplaneFanB.connect(gFB).connect(this.airplaneFanGain);
      this.airplaneFanB.start();

      this.airplaneFanHarm = ac.createOscillator();
      this.airplaneFanHarm.type = "sine";
      this.airplaneFanHarm.frequency.value = 510;
      const gFH = ac.createGain();
      gFH.gain.value = 0.24;
      this.airplaneFanHarm.connect(gFH).connect(this.airplaneFanGain);
      this.airplaneFanHarm.start();

      this.running = true;
      this.applyMode();
      this.timer = window.setInterval(() => this.tick(), 650);
      const now = performance.now();
      this.nextChirpAt = now + 3500 + Math.random() * 3000;
      this.nextWaveAt = now + 9000 + Math.random() * 7000;
      this.nextShoreWaveAt = now + 1200 + Math.random() * 1800;
    } catch {
      this.running = false;
    }
  }

  private applyMode() {
    if (!this.ac || !this.birds || !this.crickets || !this.wind) return;
    const t = this.ac.currentTime;
    // Chirps are sparse events (see birdChirp), so the bird bus is a simple outdoor gain.
    const birdGain = this.mode === "day" ? 0.92 : this.mode === "afternoon" ? 0.86 : 0;
    const cricketGain = this.mode === "night" ? 0.18 : 0;
    const windGain = this.mode === "night" ? 0.28 : 0.48;
    this.birds.gain.linearRampToValueAtTime(birdGain * this.outdoorFactor, t + 1.2);
    this.crickets.gain.linearRampToValueAtTime(cricketGain, t + 1.2);
    this.wind.gain.linearRampToValueAtTime(windGain * this.outdoorFactor, t + 1.2);
    this.applyRainGain();
  }

  private applyRainGain() {
    if (!this.ac || !this.rainBus) return;
    const target = this.raining && !this.muted ? 0.24 * this.outdoorFactor * (this.mode === "night" ? 0.85 : 1) : 0;
    this.rainBus.gain.setTargetAtTime(target, this.ac.currentTime, 0.35);
  }

  setRain(on: boolean) {
    this.raining = on;
    this.applyRainGain();
  }

  private rainDrop() {
    const ac = this.ac;
    if (!ac || !this.rainBus || !this.noise || !this.raining || this.muted) return;
    const t = ac.currentTime + Math.random() * 0.08;
    const src = ac.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 1.7 + Math.random() * 1.2;
    const f = ac.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 2800 + Math.random() * 2200;
    f.Q.value = 1.2;
    const g = ac.createGain();
    const dur = 0.025 + Math.random() * 0.03;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.015 + Math.random() * 0.025, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.rainBus);
    src.start(t, Math.random());
    src.stop(t + dur + 0.02);
  }

  /** Update spatial fireplace loudness & intermittent wood ember crackles. */
  setFireProximity(level: number) {
    this.fireProximity = Math.max(0, Math.min(1, level));
    if (!this.ac || !this.fireBus) return;
    const target = this.muted ? 0 : this.fireProximity * 0.45;
    this.fireBus.gain.setTargetAtTime(target, this.ac.currentTime, 0.14);
  }

  /** Spatial waterfall & stream volume based on distance to plunge pool & stream. */
  setWaterfallProximity(level: number) {
    this.waterfallProximity = Math.max(0, Math.min(1, level));
    if (!this.ac || !this.waterfallBus) return;
    const target = this.muted ? 0 : this.waterfallProximity * 0.56 * (0.28 + 0.72 * this.outdoorFactor);
    this.waterfallBus.gain.setTargetAtTime(target, this.ac.currentTime, 0.22);
  }

  /** Distance-aware beach wash; indoor visits are naturally muffled. */
  setBeachProximity(level: number) {
    this.beachProximity = Math.max(0, Math.min(1, level));
    if (!this.ac || !this.shoreBus || !this.shoreFilter) return;
    const target = this.muted ? 0 : this.beachProximity * 0.62 * (0.18 + 0.82 * this.outdoorFactor);
    this.shoreBus.gain.setTargetAtTime(target, this.ac.currentTime, 0.35);
    this.shoreFilter.frequency.setTargetAtTime(this.outdoorFactor < 0.5 ? 680 : 4600, this.ac.currentTime, 0.3);
  }

  /** A breaking crest, foamy impact and long backwash, synthesized from noise. */
  private playShoreWave() {
    const ac = this.ac;
    if (!ac || !this.shoreBus || !this.noise || this.muted || this.beachProximity < 0.06) return;
    const t0 = ac.currentTime + 0.03;
    const duration = 4.8 + Math.random() * 2.8;
    const strength = this.beachProximity * (0.72 + Math.random() * 0.28);
    const layers: [number, number, BiquadFilterType, number, number][] = [
      [0.62, 240, "lowpass", 0.15, 0.2],
      [0.92, 980, "bandpass", 0.11, 0.34],
      [1.35, 3200, "highpass", 0.055, 0.43],
    ];
    for (const [rate, frequency, type, volume, peak] of layers) {
      const source = ac.createBufferSource();
      source.buffer = this.noise;
      source.loop = true;
      source.playbackRate.value = rate;
      const filter = ac.createBiquadFilter();
      filter.type = type;
      filter.Q.value = type === "bandpass" ? 0.65 : 0.4;
      filter.frequency.setValueAtTime(frequency * 0.72, t0);
      filter.frequency.exponentialRampToValueAtTime(frequency * 1.35, t0 + duration * peak);
      filter.frequency.exponentialRampToValueAtTime(frequency * 0.62, t0 + duration);
      const gain = ac.createGain();
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume * strength), t0 + duration * peak);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
      source.connect(filter).connect(gain).connect(this.shoreBus);
      source.start(t0, Math.random());
      source.stop(t0 + duration + 0.05);
    }
  }

  /**
   * A real foot/hand splash, in the order it actually happens:
   *  1. displacement thump (foot pushing water aside, 60-180 Hz),
   *  2. surface-break transient + turbulent rush whose brightness falls
   *     as the churn settles (matched white + brown noise, fluttered),
   *  3. spray hiss tail,
   *  4. individual droplets landing - dozens of tiny filtered-noise pings,
   *     not oscillator beeps - plus a few soft delayed bloop/drip sounds
   *     as droplets fall back and micro-rings collapse,
   *  with one short shoreline echo so it sits in open air, not a studio.
   */
  /** A soft exhaled-breath bubble cluster heard from underwater. */
  underwaterBubbles() {
    const ac = this.ac;
    if (!ac || !this.master || this.muted) return;
    const t0 = ac.currentTime + 0.02;
    const out = ac.createGain();
    out.gain.value = 0.5;
    const lp = ac.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 900;
    out.connect(lp).connect(this.master);
    const count = 7 + Math.floor(Math.random() * 5);
    for (let i = 0; i < count; i++) {
      const t = t0 + i * (0.05 + Math.random() * 0.07);
      const osc = ac.createOscillator();
      osc.type = "sine";
      const f0 = 480 + Math.random() * 420;
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f0 * 1.7, t + 0.07);
      const g = ac.createGain();
      const vol = 0.05 + Math.random() * 0.06;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1 + Math.random() * 0.06);
      osc.connect(g).connect(out);
      osc.start(t);
      osc.stop(t + 0.25);
    }
  }

  waterSplash(strength = 1, pan = 0) {
    const ac = this.ac;
    if (!ac || !this.master || !this.noise || this.muted) return;
    const white = this.whiteNoise ?? this.noise;
    const t = ac.currentTime;
    const force = Math.min(1.3, Math.max(0.45, strength));
    const basePan = Math.max(-0.85, Math.min(0.85, pan));

    const out = ac.createGain();
    out.gain.value = 1;
    out.connect(this.master);
    // Single early reflection off the wet shore / water surface.
    const echo = ac.createDelay(0.5);
    echo.delayTime.value = 0.085 + Math.random() * 0.03;
    const echoGain = ac.createGain();
    echoGain.gain.value = 0.11;
    const echoFilter = ac.createBiquadFilter();
    echoFilter.type = "lowpass";
    echoFilter.frequency.value = 2200;
    out.connect(echo).connect(echoFilter).connect(echoGain).connect(this.master);

    const pannerAt = (extra: number) => {
      const pn = ac.createStereoPanner();
      pn.pan.value = Math.max(-0.9, Math.min(0.9, basePan + extra));
      pn.connect(out);
      return pn;
    };
    const mainPan = pannerAt(0);

    // Filtered-noise burst with a swept filter and a fluttered envelope:
    // `flutter` sub-divides the decay into irregular swells like turbulence.
    const burst = (
      dest: AudioNode, buffer: AudioBuffer, type: BiquadFilterType,
      freqFrom: number, freqTo: number, q: number,
      start: number, dur: number, level: number, rate = 1, flutter = 0,
    ) => {
      const src = ac.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.playbackRate.value = rate * (0.9 + Math.random() * 0.2);
      const f = ac.createBiquadFilter();
      f.type = type;
      f.Q.value = q;
      f.frequency.setValueAtTime(Math.max(30, freqFrom), start);
      f.frequency.exponentialRampToValueAtTime(Math.max(30, freqTo), start + dur);
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), start + Math.min(0.03, dur * 0.18));
      if (flutter > 0) {
        const bumps = 3 + Math.floor(Math.random() * 3);
        for (let b = 1; b <= bumps; b++) {
          const at = start + (dur * b) / (bumps + 1);
          const dip = level * (1 - flutter * (0.35 + Math.random() * 0.45));
          g.gain.exponentialRampToValueAtTime(Math.max(0.0002, dip), at);
          // Only ramp back up if there is room before the final decay ramp:
          // two ramps ending at the same time can throw in some engines.
          if (at + 0.045 < start + dur - 0.01) {
            g.gain.exponentialRampToValueAtTime(Math.max(0.0002, level * (0.8 + Math.random() * 0.3)), at + 0.045);
          }
        }
      }
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      src.connect(f).connect(g).connect(dest);
      src.start(start, Math.random() * 1.5);
      src.stop(start + dur + 0.05);
    };

    // 1) Displacement thump: sine pitch-drop buried under lowpassed churn.
    {
      const o = ac.createOscillator();
      const og = ac.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(105 + Math.random() * 35, t);
      o.frequency.exponentialRampToValueAtTime(46 + Math.random() * 12, t + 0.17);
      og.gain.setValueAtTime(0.0001, t);
      og.gain.exponentialRampToValueAtTime(0.11 * force, t + 0.012);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
      o.connect(og).connect(mainPan);
      o.start(t);
      o.stop(t + 0.22);
    }
    burst(mainPan, this.noise, "lowpass", 420, 150, 0.7, t, 0.2, 0.13 * force, 0.7);

    // 2) Surface-break transient: the bright crack of the surface giving way.
    burst(mainPan, white, "highpass", 900, 2600, 0.6, t, 0.07, 0.12 * force, 1.6);

    // 3) Turbulent rush: brightness falls as churn settles; fluttered envelope.
    const rushDur = 0.34 + 0.22 * force;
    burst(mainPan, white, "bandpass", 2400, 750, 0.55, t + 0.008, rushDur, 0.16 * force, 1.15, 0.5);
    burst(mainPan, this.noise, "bandpass", 950, 380, 0.6, t + 0.015, rushDur * 0.9, 0.15 * force, 0.8, 0.45);
    burst(mainPan, white, "bandpass", 4200, 1900, 0.8, t + 0.03, rushDur * 0.62, 0.055 * force, 1.9, 0.4);

    // 4) Spray hiss tail.
    burst(mainPan, white, "highpass", 3200, 3800, 0.5, t + 0.05, 0.3 + 0.12 * force, 0.028 * force, 1.7);

    // 5) Droplets landing: many tiny band-passed noise pings, each in its
    // own slightly different stereo position. This is the part the old
    // sine "plinks" got wrong - real droplets are noise transients.
    const droplets = 8 + Math.floor(Math.random() * 5 * force);
    for (let k = 0; k < droplets; k++) {
      const at = t + 0.05 + Math.random() * 0.42;
      const dest = k % 3 === 0 ? mainPan : pannerAt((Math.random() - 0.5) * 0.45);
      burst(
        dest, white, "bandpass",
        1700 + Math.random() * 3400, 1200 + Math.random() * 1600,
        2.2 + Math.random() * 1.8,
        at, 0.03 + Math.random() * 0.035,
        (0.018 + Math.random() * 0.03) * force, 1.8 + Math.random() * 1.2,
      );
    }

    // 6) Delayed fall-back bloops + drips: quiet pitch-dropping sine ALWAYS
    // summed with a noise tick under the same envelope (never a pure beep).
    const bloops = 2 + Math.floor(Math.random() * 3);
    for (let k = 0; k < bloops; k++) {
      const at = t + 0.16 + Math.random() * 0.5;
      const dest = pannerAt((Math.random() - 0.5) * 0.3);
      const o = ac.createOscillator();
      const og = ac.createGain();
      const f0 = 480 + Math.random() * 620;
      o.type = "sine";
      o.frequency.setValueAtTime(f0, at);
      o.frequency.exponentialRampToValueAtTime(f0 * (0.5 + Math.random() * 0.12), at + 0.1);
      const lp = ac.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 1800;
      const lvl = (0.012 + Math.random() * 0.012) * force;
      og.gain.setValueAtTime(0.0001, at);
      og.gain.exponentialRampToValueAtTime(lvl, at + 0.008);
      og.gain.exponentialRampToValueAtTime(0.0001, at + 0.14);
      o.connect(lp).connect(og).connect(dest);
      o.start(at);
      o.stop(at + 0.17);
      burst(dest, white, "bandpass", 2400 + Math.random() * 1800, 1600, 2.5, at, 0.045, lvl * 0.9, 2.1);
    }

    window.setTimeout(() => { out.disconnect(); echo.disconnect(); echoFilter.disconnect(); echoGain.disconnect(); }, 1500);
  }

  /** Synced to the visible cliff impact: low impact, foamy roar and rock echo. */
  cliffWave(strength: number, pan = .6) {
    const ac = this.ac;
    if (!ac || !this.master || !this.noise || this.muted || strength < .03) return;
    const t = ac.currentTime;
    const panner = ac.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    panner.connect(this.master);
    const echo = ac.createDelay(.5);
    echo.delayTime.value = .16;
    const echoGain = ac.createGain();
    echoGain.gain.value = .22;
    panner.connect(echo).connect(echoGain).connect(this.master);
    for (const [frequency, peak, tail, level] of [[120, .08, 1.3, .75], [780, .2, 2.6, .65], [2900, .1, 1.7, .32]]) {
      const source = ac.createBufferSource();
      source.buffer = this.noise;
      source.loop = true;
      const filter = ac.createBiquadFilter();
      filter.type = frequency < 200 ? "lowpass" : "bandpass";
      filter.frequency.value = frequency;
      filter.Q.value = .65;
      const gain = ac.createGain();
      gain.gain.setValueAtTime(.0001, t);
      gain.gain.exponentialRampToValueAtTime(level * strength * (0.25 + .75 * this.outdoorFactor), t + peak);
      gain.gain.exponentialRampToValueAtTime(.0001, t + tail);
      source.connect(filter).connect(gain).connect(panner);
      source.start(t, Math.random());
      source.stop(t + tail + .1);
    }
    window.setTimeout(() => { panner.disconnect(); echo.disconnect(); echoGain.disconnect(); }, 3300);
  }

  /** Dry grains sliding and packing as a visitor shapes a sandcastle. */
  sandcastle() {
    const ac = this.ac;
    if (!ac || !this.master || !this.noise || this.muted) return;
    const t0 = ac.currentTime;
    for (let i = 0; i < 9; i++) {
      const at = t0 + i * 0.075 + Math.random() * 0.035;
      const source = ac.createBufferSource();
      source.buffer = this.noise;
      source.playbackRate.value = 0.55 + Math.random() * 0.45;
      const filter = ac.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 650 + Math.random() * 1500;
      filter.Q.value = 0.75;
      const gain = ac.createGain();
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.045 + Math.random() * 0.035, at + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.11 + Math.random() * 0.08);
      source.connect(filter).connect(gain).connect(this.master);
      source.start(at, Math.random());
      source.stop(at + 0.22);
    }
  }

  /**
   * Real-time spatial Doppler audio update for overhead commercial airliners:
   * smoothly sweeps jet-wash frequencies, turbofan N1 blade pitch, air-absorption
   * lowpass cutoff, indoor muffling and stereo pan as each plane crosses the sky.
   */
  setAirplaneAudio(gain: number, doppler: number, pan: number, distanceNorm: number, character = 0) {
    this.airplaneGainLevel = Math.max(0, Math.min(1, gain));
    const ac = this.ac;
    if (!ac || !this.airplaneBus || !this.airplaneAirLp) return;
    const now = ac.currentTime;
    const indoorsScale = 0.22 + 0.78 * this.outdoorFactor;
    const targetGain = this.muted ? 0 : this.airplaneGainLevel * 0.68 * indoorsScale;
    this.airplaneBus.gain.setTargetAtTime(targetGain, now, 0.14);

    // Air absorption + indoor acoustic muffling
    const openCutoff = 460 + (1 - distanceNorm) * 3200;
    const cutoff = this.outdoorFactor < 0.5 ? Math.min(openCutoff, 380) : openCutoff;
    this.airplaneAirLp.frequency.setTargetAtTime(cutoff, now, 0.16);

    if (this.airplanePanner) {
      this.airplanePanner.pan.setTargetAtTime(Math.max(-0.92, Math.min(0.92, pan)), now, 0.12);
    }

    // Doppler frequency shift across turbulent roar bands + spinning turbofan harmonics
    const d = Math.max(0.75, Math.min(1.3, doppler));
    const charPitch = 1.0 + character * 0.24; // regional twinjet has slightly higher N1 whine than widebody
    this.airplaneRoarLo?.frequency.setTargetAtTime(265 * d * charPitch, now, 0.14);
    this.airplaneRoarHi?.frequency.setTargetAtTime(760 * d * charPitch, now, 0.14);
    this.airplaneFanA?.frequency.setTargetAtTime(168 * d * charPitch, now, 0.12);
    this.airplaneFanB?.frequency.setTargetAtTime(173.5 * d * charPitch, now, 0.12);
    this.airplaneFanHarm?.frequency.setTargetAtTime(485 * d * charPitch, now, 0.12);
    // Turbine fan whine is crispest on approach / overhead, softening behind the jet exhaust
    const approachFan = d > 1.0 ? 0.055 : 0.028;
    this.airplaneFanGain?.gain.setTargetAtTime(approachFan * (1 - distanceNorm * 0.65), now, 0.16);
  }

  private waterfallSplash() {
    const ac = this.ac;
    if (!ac || !this.waterfallBus || !this.noise || this.waterfallProximity < 0.08) return;
    const t = ac.currentTime + Math.random() * 0.14;
    const vol = (0.06 + Math.random() * 0.12) * this.waterfallProximity;
    // Bright white-noise churn (falling water is a broadband hiss, not the
    // dark rumble of the brown buffer) with a falling band sweep...
    const src = ac.createBufferSource();
    src.buffer = this.whiteNoise ?? this.noise;
    src.loop = true;
    src.playbackRate.value = 1.2 + Math.random() * 1.1;
    const bp = ac.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(1100 + Math.random() * 1600, t);
    bp.frequency.exponentialRampToValueAtTime(650 + Math.random() * 700, t + 0.18);
    bp.Q.value = 1.3;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    src.connect(bp).connect(g).connect(this.waterfallBus);
    src.start(t, Math.random());
    src.stop(t + 0.25);
    // ...plus two tiny droplet ticks riding on top of it.
    for (let k = 0; k < 2; k++) {
      const at = t + 0.02 + Math.random() * 0.16;
      const ds = ac.createBufferSource();
      ds.buffer = this.whiteNoise ?? this.noise;
      ds.loop = true;
      ds.playbackRate.value = 1.8 + Math.random() * 1.4;
      const df = ac.createBiquadFilter();
      df.type = "bandpass";
      df.frequency.value = 2600 + Math.random() * 2600;
      df.Q.value = 2.6;
      const dg = ac.createGain();
      dg.gain.setValueAtTime(0.0001, at);
      dg.gain.exponentialRampToValueAtTime(vol * 0.35, at + 0.006);
      dg.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
      ds.connect(df).connect(dg).connect(this.waterfallBus);
      ds.start(at, Math.random());
      ds.stop(at + 0.08);
    }
  }

  /** Attenuate wind + bird calls by 3D position and remember it for the next wave. */
  setOutdoorFactor(outdoor: number) {
    this.outdoorFactor = Math.max(0.2, Math.min(1, outdoor));
    if (!this.ac || !this.wind || !this.birds) return;
    const f = this.outdoorFactor;
    const baseWind = this.mode === "night" ? 0.28 : 0.48;
    const baseBirds = this.mode === "day" ? 0.92 : this.mode === "afternoon" ? 0.86 : 0;
    this.wind.gain.setTargetAtTime(baseWind * f, this.ac.currentTime, 0.25);
    this.birds.gain.setTargetAtTime(baseBirds * f, this.ac.currentTime, 0.25);
    this.applyRainGain();
  }

  private fireCrackle() {
    const ac = this.ac;
    if (!ac || !this.fireBus || !this.noise || this.fireProximity < 0.08) return;
    const t = ac.currentTime + Math.random() * 0.12;
    const src = ac.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 1.6 + Math.random() * 1.4;
    const bp = ac.createBiquadFilter();
    bp.type = "highpass";
    bp.frequency.value = 1800 + Math.random() * 2400;
    const g = ac.createGain();
    const vol = (0.25 + Math.random() * 0.45) * this.fireProximity;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.022 + Math.random() * 0.02);
    src.connect(bp).connect(g).connect(this.fireBus);
    src.start(t, Math.random());
    src.stop(t + 0.06);
  }

  /**
   * Play a live bird phrase. Calls are deliberately rare: a phrase is allowed at
   * most once every 30–60 seconds, whichever bird (or the timer) asks first.
   */
  birdChirp(volume = 0.7, pitch = 1) {
    const ac = this.ac;
    if (!ac || !this.birds || this.muted || this.mode === "night") return;
    const now = performance.now();
    if (now < this.nextChirpAt) return;
    this.nextChirpAt = now + 30_000 + Math.random() * 30_000;
    const t = ac.currentTime + 0.02;
    // three phrase shapes: a fast trill, a two-note whistle or a short warble
    const kind = Math.floor(Math.random() * 3);
    const base = (2050 + Math.random() * 1250) * pitch;
    const notes = kind === 0 ? 5 + Math.floor(Math.random() * 3) : kind === 1 ? 2 : 3 + Math.floor(Math.random() * 2);
    const v = Math.max(0.12, Math.min(1, volume));
    for (let i = 0; i < notes; i++) {
      const o = ac.createOscillator();
      const g = ac.createGain();
      const at = t + (kind === 0 ? i * 0.062 : i * (0.13 + Math.random() * 0.035));
      const f0 = kind === 1 ? base * (i === 0 ? 1 : 1.26) : base * (0.92 + Math.random() * 0.2);
      o.type = "sine";
      o.frequency.setValueAtTime(f0, at);
      if (kind === 0) {
        o.frequency.exponentialRampToValueAtTime(f0 * 0.82, at + 0.05);
      } else if (kind === 1) {
        o.frequency.exponentialRampToValueAtTime(f0 * 1.08, at + 0.08);
        o.frequency.exponentialRampToValueAtTime(f0 * 0.94, at + 0.2);
      } else {
        o.frequency.exponentialRampToValueAtTime(f0 * 1.22, at + 0.07);
        o.frequency.exponentialRampToValueAtTime(f0 * 0.9, at + 0.15);
      }
      const dur = kind === 0 ? 0.07 : kind === 1 ? 0.22 : 0.17;
      const peak = (kind === 0 ? 0.07 : 0.085) * v;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(peak, at + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      o.connect(g).connect(this.birds);
      o.start(at);
      o.stop(at + dur + 0.02);
    }
  }

  /** Distant ocean surf: a low-pass swell with a hiss as the crest breaks. */
  private playWave() {
    const ac = this.ac;
    if (!ac || !this.master || !this.noise || this.muted) return;
    const level = 0.35 + 0.65 * this.outdoorFactor;
    const t0 = ac.currentTime + 0.08;
    const dur = 5.0 + Math.random() * 1.6;
    const bus = ac.createGain();
    bus.gain.setValueAtTime(0.0001, t0);
    bus.gain.exponentialRampToValueAtTime(0.09 * level, t0 + dur * 0.28);
    bus.gain.setValueAtTime(0.09 * level, t0 + dur * 0.38);
    bus.gain.exponentialRampToValueAtTime(0.034 * level, t0 + dur * 0.64);
    bus.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    bus.connect(this.master);
    const layers: [number, number, BiquadFilterType, number][] = [
      [0.62, 380, "lowpass", 0.9],
      [0.86, 900, "bandpass", 0.55],
      [1.2, 2400, "bandpass", 0.16],
    ];
    for (const [rate, freq, type, g] of layers) {
      const src = ac.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      src.playbackRate.value = rate;
      const f = ac.createBiquadFilter();
      f.type = type;
      f.Q.value = type === "lowpass" ? 0.7 : 0.9;
      f.frequency.setValueAtTime(freq * 0.72, t0);
      f.frequency.linearRampToValueAtTime(freq * 1.38, t0 + dur * 0.34);
      f.frequency.linearRampToValueAtTime(freq * 0.9, t0 + dur * 0.72);
      const lg = ac.createGain();
      lg.gain.value = g;
      src.connect(f).connect(lg).connect(bus);
      src.start(t0, Math.random() * 1.5);
      src.stop(t0 + dur + 0.05);
    }
    const hissT = t0 + dur * 0.25;
    const hiss = ac.createBufferSource();
    hiss.buffer = this.noise;
    hiss.loop = true;
    const hp = ac.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 1700;
    const hg = ac.createGain();
    hg.gain.setValueAtTime(0.0001, hissT);
    hg.gain.exponentialRampToValueAtTime(0.02 * level, hissT + 0.55);
    hg.gain.exponentialRampToValueAtTime(0.0001, hissT + dur * 0.55);
    hiss.connect(hp).connect(hg).connect(bus);
    hiss.start(hissT, Math.random());
    hiss.stop(hissT + dur * 0.6);
  }

  private tick() {
    if (!this.running || this.muted) return;
    const now = performance.now();
    // Guarantees a bird phrase every 30–60 s in daylight, even when no bird is near.
    if (this.mode !== "night" && now >= this.nextChirpAt) this.birdChirp(0.58, 0.9 + Math.random() * 0.3);
    // One ocean wave every 30–60 seconds (1–2 per minute).
    if (now >= this.nextWaveAt) {
      this.playWave();
      this.nextWaveAt = now + 30_000 + Math.random() * 30_000;
    }
    if (this.fireProximity > 0.1 && Math.random() < 0.65) {
      this.fireCrackle();
      if (Math.random() < 0.4) setTimeout(() => this.fireCrackle(), 120 + Math.random() * 180);
    }
    if (this.waterfallProximity > 0.1 && Math.random() < 0.78) {
      this.waterfallSplash();
      if (Math.random() < 0.5) setTimeout(() => this.waterfallSplash(), 140 + Math.random() * 200);
    }
    if (this.beachProximity > 0.06 && now >= this.nextShoreWaveAt) {
      this.playShoreWave();
      this.nextShoreWaveAt = now + 5200 + Math.random() * 5200;
    }
    if (this.raining) for (let i = 0; i < 6; i++) this.rainDrop();
  }

  /**
   * Surface-aware footstep fired on every half stride of the walk cycle.

  /**
   * Surface-aware footstep fired on every half stride of the walk cycle.
   * `surface` adapts tone for stairs (hollow step), outdoor lawn/pavers, or indoor stone/wood.
   */
  step(running: boolean, surface: "indoor" | "outdoor" | "stairs" | "snow" | "sand" = "indoor") {
    const ac = this.ac;
    if (!ac || !this.master || !this.noise || this.muted) return;
    const t = ac.currentTime;
    const level = running ? 1.5 : 1.0;
    const V = Math.random();
    const bus = ac.createGain();
    bus.gain.value = 0.9;
    bus.connect(this.master);

    const noiseBurst = (
      start: number,
      dur: number,
      gain: number,
      rate: number,
      type: BiquadFilterType,
      freq: number,
      q: number,
      attack = 0.004,
    ) => {
      const src = ac.createBufferSource();
      src.buffer = this.noise!;
      src.loop = true;
      src.playbackRate.value = rate;
      const f = ac.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), start + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      src.connect(f).connect(g).connect(bus);
      src.start(start, Math.random() * 1.5);
      src.stop(start + dur + 0.03);
    };

    const thud = (start: number, from: number, to: number, dur: number, gain: number, wave: OscillatorType = "sine") => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = wave;
      o.frequency.setValueAtTime(from, start);
      o.frequency.exponentialRampToValueAtTime(Math.max(20, to), start + dur);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), start + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      o.connect(g).connect(bus);
      o.start(start);
      o.stop(start + dur + 0.02);
    };

    if (surface === "snow") {
      // Settled snow: no heel strike, just a slow compressing crunch with a dry squeak on top.
      noiseBurst(t, 0.21, 0.19 * level, 0.5 + V * 0.2, "bandpass", 1450 + V * 500, 0.9, 0.022);
      noiseBurst(t + 0.03, 0.17, 0.1 * level, 0.85, "highpass", 3300, 0.6, 0.03);
      noiseBurst(t + 0.015, 0.13, 0.11 * level, 0.3, "lowpass", 250, 0.7, 0.015);
      thud(t, 90 + V * 8, 54, 0.1, 0.05 * level);
      const crystals = running ? 6 : 4;
      for (let i = 0; i < crystals; i++) {
        const at = t + 0.02 + Math.random() * 0.14;
        noiseBurst(at, 0.016 + Math.random() * 0.02, 0.03 * level * (0.4 + Math.random() * 0.6), 1.6 + Math.random(), "bandpass", 2600 + Math.random() * 2200, 2.2, 0.002);
      }
      return;
    }

    if (surface === "stairs") {
      // Hollow teak tread under a hard sole: bright heel tick, low body knock and an occasional creak.
      noiseBurst(t, 0.06, 0.07 * level, 1.5, "bandpass", 1250 + V * 220, 0.9, 0.003);
      thud(t, 128 + V * 16, 76, 0.13, 0.075 * level, "triangle");
      thud(t, 196 + V * 24, 122, 0.21, 0.028 * level);
      noiseBurst(t + 0.05 + V * 0.02, 0.1, 0.04 * level, 1.08, "bandpass", 760 + V * 140, 0.85, 0.006);
      if (V < (running ? 0.55 : 0.38)) {
        const o = ac.createOscillator();
        const bp = ac.createBiquadFilter();
        const g = ac.createGain();
        const a0 = 150 + Math.random() * 70;
        const at = t + 0.045;
        o.type = "sawtooth";
        o.frequency.setValueAtTime(a0, at);
        o.frequency.linearRampToValueAtTime(a0 * 1.36, at + 0.07);
        o.frequency.linearRampToValueAtTime(a0 * 0.9, at + 0.22);
        bp.type = "bandpass";
        bp.frequency.value = 900 + Math.random() * 320;
        bp.Q.value = 8;
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(0.032 * level, at + 0.045);
        g.gain.exponentialRampToValueAtTime(0.0001, at + 0.25);
        o.connect(bp).connect(g).connect(bus);
        o.start(at);
        o.stop(at + 0.28);
      }
      return;
    }

    if (surface === "sand") {
      // Dry grains slide rather than click; wet sand adds a short soft suction.
      noiseBurst(t, 0.14, 0.075 * level, 0.62 + V * 0.2, "lowpass", 780 + V * 280, 0.65, 0.012);
      noiseBurst(t + 0.025, 0.11, 0.038 * level, 1.1, "bandpass", 1650 + V * 600, 0.8, 0.015);
      for (let i = 0; i < 4; i++) noiseBurst(t + Math.random() * 0.09, 0.025, 0.018 * level, 1.4 + Math.random(), "bandpass", 2100 + Math.random() * 1700, 1.4, 0.003);
      return;
    }

    if (surface === "outdoor") {
      // Stone / gravel / lawn: a crisp sole scuff, grit grains and a short low thud.
      noiseBurst(t, 0.085, 0.07 * level, 0.96 + V * 0.2, "bandpass", 1220 + V * 380, 0.7);
      thud(t, 86 + V * 14, 52, 0.1, 0.055 * level);
      noiseBurst(t + 0.045 + V * 0.03, 0.13, 0.045 * level, 1.12, "highpass", 950, 0.5, 0.008);
      const grains = running ? 5 : 3;
      for (let i = 0; i < grains; i++) {
        const at = t + Math.random() * 0.06 + 0.008;
        noiseBurst(at, 0.018 + Math.random() * 0.02, 0.028 * level * (0.45 + Math.random() * 0.6), 1.7 + Math.random() * 1.4, "bandpass", 1700 + Math.random() * 1700, 1.8, 0.002);
      }
      if (running) noiseBurst(t, 0.22, 0.022 * level, 1.0, "bandpass", 520, 0.6, 0.03);
      return;
    }

    // Interior hard floor / timber: compact heel strike, short low body, quiet toe roll.
    noiseBurst(t, 0.055, 0.058 * level, 1.5 + V * 0.25, "bandpass", 2050 + V * 700, 1.25, 0.003);
    thud(t, 74 + V * 10, 48, 0.11, 0.052 * level);
    noiseBurst(t + 0.045 + V * 0.025, 0.095, 0.04 * level, 1.05, "bandpass", 820 + V * 180, 0.85, 0.006);
    if (running) {
      thud(t, 96, 46, 0.16, 0.08 * level);
      noiseBurst(t + 0.01, 0.2, 0.02 * level, 1.05, "bandpass", 560, 0.6, 0.03);
    }
    if (V > 0.6) noiseBurst(t + 0.018, 0.018, 0.016 * level, 1.9, "highpass", 3100, 0.7, 0.002);
  }

  /** Snow play: the whoosh of a thrown snowball, its soft powdery burst, and packing a snowman. */
  snow(kind: "throw" | "hit" | "pack", volume = 1) {
    const ac = this.ac;
    if (!ac || !this.master || !this.noise || this.muted) return;
    const v = Math.max(0.05, Math.min(1, volume));
    const t = ac.currentTime;
    const burst = (start: number, dur: number, gain: number, rate: number, type: BiquadFilterType, from: number, to: number, q: number, attack: number) => {
      const src = ac.createBufferSource();
      src.buffer = this.noise!;
      src.loop = true;
      src.playbackRate.value = rate;
      const f = ac.createBiquadFilter();
      f.type = type;
      f.Q.value = q;
      f.frequency.setValueAtTime(from, start);
      f.frequency.exponentialRampToValueAtTime(to, start + dur);
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain * v), start + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      src.connect(f).connect(g).connect(this.master!);
      src.start(start, Math.random() * 1.5);
      src.stop(start + dur + 0.03);
    };
    if (kind === "throw") {
      burst(t, 0.1, 0.1, 0.5, "bandpass", 1500, 1900, 0.9, 0.02); // the scoop
      burst(t + 0.07, 0.24, 0.085, 1, "bandpass", 480, 1700, 1.4, 0.07); // the whoosh
    } else if (kind === "hit") {
      burst(t, 0.16, 0.3, 0.7, "lowpass", 900, 220, 0.7, 0.004);
      burst(t + 0.01, 0.2, 0.12, 1.1, "highpass", 2600, 3600, 0.5, 0.01);
      const o = ac.createOscillator();
      const og = ac.createGain();
      o.frequency.setValueAtTime(120, t);
      o.frequency.exponentialRampToValueAtTime(50, t + 0.1);
      og.gain.setValueAtTime(0.0001, t);
      og.gain.exponentialRampToValueAtTime(0.16 * v, t + 0.005);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
      o.connect(og).connect(this.master);
      o.start(t);
      o.stop(t + 0.15);
    } else {
      for (let i = 0; i < 6; i++) burst(t + i * 0.26 + Math.random() * 0.05, 0.22, 0.17, 0.5 + Math.random() * 0.2, "bandpass", 1300 + Math.random() * 500, 1700, 0.9, 0.03);
    }
  }

  /** Dull thud + brief rattle when dashing or bumping into a wall/object. */
  bump(strength = 0.6) {
    const ac = this.ac;
    if (!ac || !this.master || !this.noise || this.muted) return;
    const now = performance.now();
    if (now - this.lastBump < 280) return;
    this.lastBump = now;
    const s = Math.max(0.2, Math.min(1, strength));
    const t = ac.currentTime;

    const o = ac.createOscillator();
    const og = ac.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(110 + s * 45, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(0.24 * s, t + 0.006);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(og).connect(this.master);
    o.start(t);
    o.stop(t + 0.18);

    const ns = ac.createBufferSource();
    ns.buffer = this.noise;
    const lp = ac.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 320 + s * 380;
    const ng = ac.createGain();
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.exponentialRampToValueAtTime(0.14 * s, t + 0.008);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    ns.connect(lp).connect(ng).connect(this.master);
    ns.start(t, Math.random());
    ns.stop(t + 0.12);
  }

  /** Door / gate / sliding glass open & close sounds. */
  door(opening: boolean, kind: DoorSfxKind, distance = 1) {
    const ac = this.ac;
    if (!ac || !this.master || !this.noise || this.muted) return;
    const atten = Math.max(0, Math.min(1, 1 - distance / 14));
    if (atten < 0.06) return;
    const t = ac.currentTime;

    if (kind === "slide") {
      // Smooth horizontal track glide for glass balcony shutters
      const src = ac.createBufferSource();
      src.buffer = this.noise;
      const bp = ac.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(opening ? 900 : 1250, t);
      bp.frequency.exponentialRampToValueAtTime(opening ? 1450 : 780, t + 0.28);
      bp.Q.value = 2.4;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.085 * atten, t + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
      src.connect(bp).connect(g).connect(this.master);
      src.start(t, Math.random());
      src.stop(t + 0.36);
      return;
    }

    if (kind === "gate") {
      // Deep motor/hinge sweep for heavy automatic gates + gentle clank on shut
      const o = ac.createOscillator();
      const og = ac.createGain();
      o.type = "triangle";
      o.frequency.setValueAtTime(opening ? 92 : 118, t);
      o.frequency.exponentialRampToValueAtTime(opening ? 132 : 70, t + 0.32);
      og.gain.setValueAtTime(0.0001, t);
      og.gain.exponentialRampToValueAtTime(0.06 * atten, t + 0.06);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
      o.connect(og).connect(this.master);
      o.start(t);
      o.stop(t + 0.42);
      if (!opening) {
        const cl = ac.createOscillator();
        const cg = ac.createGain();
        cl.type = "sine";
        cl.frequency.setValueAtTime(160, t + 0.22);
        cl.frequency.exponentialRampToValueAtTime(58, t + 0.34);
        cg.gain.setValueAtTime(0.0001, t + 0.22);
        cg.gain.exponentialRampToValueAtTime(0.14 * atten, t + 0.228);
        cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
        cl.connect(cg).connect(this.master);
        cl.start(t + 0.22);
        cl.stop(t + 0.38);
      }
      return;
    }

    // Wooden interior/exterior door: soft latch click + quiet swing swoosh (open) / thud (close)
    const latch = ac.createOscillator();
    const lg = ac.createGain();
    latch.type = "square";
    latch.frequency.setValueAtTime(opening ? 640 : 420, t);
    latch.frequency.exponentialRampToValueAtTime(opening ? 320 : 180, t + 0.035);
    const lp = ac.createBiquadFilter();
    lp.type = "bandpass";
    lp.frequency.value = opening ? 1100 : 620;
    lp.Q.value = 1.6;
    lg.gain.setValueAtTime(0.0001, t);
    lg.gain.exponentialRampToValueAtTime((opening ? 0.06 : 0.085) * atten, t + 0.004);
    lg.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    latch.connect(lp).connect(lg).connect(this.master);
    latch.start(t);
    latch.stop(t + 0.06);

    const swoosh = ac.createBufferSource();
    swoosh.buffer = this.noise;
    const f = ac.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.setValueAtTime(opening ? 380 : 280, t + 0.02);
    f.Q.value = 1.4;
    const sg = ac.createGain();
    sg.gain.setValueAtTime(0.0001, t + 0.02);
    sg.gain.exponentialRampToValueAtTime(0.045 * atten, t + 0.08);
    sg.gain.exponentialRampToValueAtTime(0.0001, t + (opening ? 0.24 : 0.16));
    swoosh.connect(f).connect(sg).connect(this.master);
    swoosh.start(t + 0.02, Math.random());
    swoosh.stop(t + 0.28);
  }

  /** Gentle brass/wood pendulum creak for both garden and terrace jhulas. */
  swingCreak(volume = 0.5) {
    const ac = this.ac;
    if (!ac || !this.master || this.muted) return;
    const now = performance.now();
    if (now - this.lastCreak < 1100) return;
    this.lastCreak = now;
    const v = Math.max(0.05, Math.min(1, volume));
    const t = ac.currentTime;
    const o = ac.createOscillator();
    const bp = ac.createBiquadFilter();
    const g = ac.createGain();
    o.type = "sawtooth";
    const f0 = 360 + Math.random() * 140;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.linearRampToValueAtTime(f0 * 1.18, t + 0.12);
    o.frequency.linearRampToValueAtTime(f0 * 0.96, t + 0.28);
    bp.type = "bandpass";
    bp.frequency.value = 920;
    bp.Q.value = 7;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.026 * v, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(bp).connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.32);
  }

  /** a warm two-note chime when the time of day changes */
  chime(mode: DayMode) {
    const ac = this.ac;
    if (!ac || !this.master || this.muted) return;
    const t = ac.currentTime;
    const notes = mode === "night" ? [392, 262] : mode === "day" ? [523, 784] : [440, 659];
    notes.forEach((f, i) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = "triangle";
      o.frequency.value = f;
      const at = t + i * 0.13;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.055, at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.7);
      o.connect(g).connect(this.master!);
      o.start(at);
      o.stop(at + 0.75);
    });
  }

  setMode(mode: DayMode) {
    this.mode = mode;
    this.applyMode();
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ac && this.master) {
      this.master.gain.linearRampToValueAtTime(m ? 0 : 0.55, this.ac.currentTime + 0.25);
      this.setBeachProximity(this.beachProximity);
    }
  }

  dispose() {
    window.clearInterval(this.timer);
    this.running = false;
    try {
      this.ac?.close();
    } catch {
      /* already closed */
    }
    this.ac = null;
  }
}
