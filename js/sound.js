// Film sound design, synthesised live with Web Audio. Nothing here has a note, chord, scale or beat:
// every layer is shaped noise, plus one falling sub thump for the explosions.
//   opening  cave rumble, moving air, breathing inside the helmet
//   scroll   rock grinding and debris, streaks tearing past
//   rush     turbulent roar, close pass-bys
//   impact   crack, blast, sub drop, falling rubble
//   white    the air is sucked out, then silence
const rand = (a, b) => a + Math.random() * (b - a);
const step = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

export class Score {
  constructor() { this.on = false; this.last = 0; this.vel = 0; this.breathAt = 0; this.swell = 1; this.swellTo = 1; }

  async toggle(want = !this.on) {
    this.on = want;
    if (want && !this.ctx) this.build();
    if (want) await this.ctx.resume();
    if (this.ctx) this.master.gain.setTargetAtTime(want ? 1 : 0, this.ctx.currentTime, want ? .6 : .15);
    return this.on;
  }

  build(ctx) {
    const c = this.ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    this.master = c.createGain(); this.master.gain.value = 0;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -12; comp.ratio.value = 6; comp.attack.value = .004; comp.release.value = .28;
    const trim = c.createGain(); trim.gain.value = .42; this.master.connect(comp).connect(trim).connect(c.destination);

    // noise sources: white for air and debris, brown for weight. Stereo, and long enough that no loop is heard
    const noise = (sec, brown) => { const b = c.createBuffer(2, sec * c.sampleRate, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let y = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (brown) { y = (y + .02 * w) / 1.02; d[i] = y * 3.4; } else d[i] = w; } const f = 2000; for (let i = 0; i < f; i++) { const k = i / f; d[i] = d[i] * k + d[d.length - f + i] * (1 - k); } } return b; };
    this.white = noise(7); this.brown = noise(11, true);

    // the size of the cave: a long, dark, diffuse tail
    const len = Math.floor(c.sampleRate * 5.5), ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < len; i++) { const t = i / len; lp += ((Math.random() * 2 - 1) - lp) * (.55 * Math.pow(1 - t, 2) + .03); d[i] = lp * Math.pow(1 - t, 3) * Math.min(1, i / 900); } }
    this.verb = c.createConvolver(); this.verb.buffer = ir; const vg = c.createGain(); vg.gain.value = 1.3; this.verb.connect(vg).connect(this.master);

    // soft clipping, so blasts have grit instead of purity
    this.grit = c.createWaveShaper(); const cv = new Float32Array(1024); for (let i = 0; i < 1024; i++) cv[i] = Math.tanh((i / 511.5 - 1) * 2.6) / Math.tanh(2.6); this.grit.curve = cv; this.grit.connect(this.master); this.grit.connect(this.verb);

    this.rumble = this.layer(this.brown, 'lowpass', 110, .3, .1);
    this.air = this.layer(this.white, 'bandpass', 480, .35, .5);
    this.grind = this.layer(this.brown, 'bandpass', 210, .45, .6);
    this.roar = this.layer(this.white, 'lowpass', 300, .2, .35);
    this.weight = this.layer(this.brown, 'lowpass', 160, .3, .2);

    // turbulence: slow noise shaking the loudness of the roar and the grind, so neither is ever steady
    for (const [to, depth, rate] of [[this.roar.shake.gain, 2.6, .0011], [this.grind.shake.gain, 4.5, .0016], [this.air.shake.gain, 1.6, .00035]]) {
      const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.brown; s.loop = true; s.playbackRate.value = Math.max(.02, rate * 40); f.type = 'lowpass'; f.frequency.value = 16; g.gain.value = depth; s.connect(f).connect(g).connect(to); s.start(0, rand(0, 8));
    }
  }

  // looping noise -> filter -> shaken gain -> level, with a share sent to the cave
  layer(buf, type, freq, q, wet) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), shake = c.createGain(), g = c.createGain(), w = c.createGain();
    s.buffer = buf; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0; w.gain.value = wet;
    s.connect(f).connect(shake).connect(g); g.connect(this.master); g.connect(w).connect(this.verb); s.start(0, rand(0, 5)); return { f, g, shake };
  }

  // one burst of filtered noise: [from, to] Hz, attack, decay
  burst({ buf = this.white, type = 'bandpass', from = 800, to = from, q = .5, at = 0, a = .01, d = .3, vol = .2, pan = 0, panTo = pan, wet = .5, out = this.master }) {
    const c = this.ctx, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(), w = c.createGain();
    s.buffer = buf; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + a + d);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d);
    p.pan.setValueAtTime(pan, t); p.pan.linearRampToValueAtTime(panTo, t + a + d); w.gain.value = wet;
    s.connect(f).connect(g).connect(p); p.connect(out); p.connect(w).connect(this.verb); s.start(t, rand(0, 5)); s.stop(t + a + d + .05);
  }

  // inside the helmet: close, dry, unhurried, and quicker once he starts to fall
  breathe(level, pace) {
    this.burst({ from: 1300, to: 2100, q: .6, a: 1.0 * pace, d: .45 * pace, vol: .085 * level, wet: .05 });
    this.burst({ from: 900, to: 420, q: .5, at: 1.75 * pace, a: .28 * pace, d: 1.25 * pace, vol: .115 * level, wet: .05 });
    this.burst({ from: 3800, to: 2600, q: .4, at: 1.75 * pace, a: .2 * pace, d: .8 * pace, vol: .022 * level, wet: .02 });
  }

  // a stone letting go: a knock, sometimes with grit after it
  stone(level, at = 0) {
    const big = Math.random() < .25, pan = rand(-.8, .8), f = big ? rand(110, 260) : rand(400, 1700);
    this.burst({ buf: big ? this.brown : this.white, from: f, to: f * .55, q: .8, at, a: .003, d: big ? rand(.18, .42) : rand(.03, .11), vol: (big ? .5 : .10) * level, pan, wet: .9 });
    if (big) for (let i = 0; i < 5; i++) this.burst({ type: 'highpass', from: rand(1800, 4200), at: at + rand(.03, .5), a: .002, d: rand(.02, .07), vol: .035 * level, pan: pan + rand(-.2, .2), wet: .7 });
  }

  // a streak igniting: air torn open, passing from one side to the other
  tear(x) {
    const pan = Math.max(-.9, Math.min(.9, x * .35));
    this.burst({ from: 5200, to: 380, q: .45, a: .035, d: rand(.45, .75), vol: .34, pan, panTo: -pan * .6, wet: .7 });
    this.burst({ buf: this.brown, type: 'lowpass', from: 190, to: 45, q: .3, a: .012, d: .55, vol: .75, pan: pan * .4, wet: .5 });
    for (let i = 0; i < 6; i++) this.burst({ type: 'highpass', from: rand(3000, 7000), at: rand(0, .22), a: .001, d: rand(.008, .03), vol: rand(.03, .10), pan, wet: .3 });
  }

  // something huge going past the lens
  passby() {
    const side = Math.random() < .5 ? -1 : 1, d = rand(.28, .6);
    this.burst({ from: rand(500, 900), to: rand(2200, 4200), q: .4, a: d * .55, d: d * .25, vol: rand(.14, .30), pan: side * .2, panTo: side, wet: .3 });
    this.burst({ from: rand(1800, 3000), to: 260, q: .4, at: d * .62, a: .02, d: d * 1.1, vol: rand(.12, .26), pan: side, panTo: side * .7, wet: .5 });
  }

  impact(size = 1) {
    const c = this.ctx, t = c.currentTime, v = size;
    this.burst({ type: 'highpass', from: 2400, a: .001, d: .05, vol: .75 * v, wet: .6 });                                                    // crack
    this.burst({ type: 'lowpass', from: 5200, to: 90, q: .2, a: .004, d: 1.5 * v + .4, vol: .85 * v, wet: .8, out: this.grit });              // blast
    this.burst({ buf: this.brown, type: 'lowpass', from: 420, to: 38, q: .3, a: .006, d: 2.6 * v + .4, vol: 2.1 * v, wet: .7, out: this.grit }); // body
    const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(74, t); o.frequency.exponentialRampToValueAtTime(20, t + .85);  // sub thump, always falling
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(1.15 * v, t + .006); g.gain.exponentialRampToValueAtTime(.0005, t + 1.25); o.connect(g).connect(this.grit); o.start(t); o.stop(t + 1.3);
    for (let i = 0; i < 16 * v; i++) this.stone(rand(.25, .8) * v, rand(.15, 2.4));                                                            // rubble
  }

  update(p, dt, streaks) {
    const v = (p - this.last) / Math.max(dt, .001); this.vel += (Math.min(1, Math.abs(v) * 5) - this.vel) * Math.min(1, dt * 5);
    if (this.on && this.ctx) {
      const T = this.ctx.currentTime, set = (a, x, k = .14) => a.setTargetAtTime(x, T, k), moving = this.vel, rock = step(.01, .08, p) * (1 - step(.42, .6, p)), run = step(.22, .84, p), end = 1 - step(.90, .975, p);
      if (Math.random() < dt * .35) this.swellTo = rand(.55, 1.25); this.swell += (this.swellTo - this.swell) * Math.min(1, dt * .5);   // the cave never holds still
      set(this.rumble.g.gain, (1.15 * this.swell + .55 * rock * moving + .5 * run) * end); set(this.rumble.f.frequency, 105 + 70 * run);
      set(this.air.g.gain, (.115 * this.swell + .05 * moving) * end); set(this.air.f.frequency, 330 + 260 * this.swell + 700 * run);
      set(this.grind.g.gain, rock * (.10 + 1.5 * moving) * end, .08); set(this.grind.f.frequency, 150 + 260 * moving, .2);
      set(this.roar.g.gain, run * (.05 + .10 * run + .26 * moving) * end); set(this.roar.f.frequency, 260 + 6200 * Math.pow(run, 2.4) * (.45 + .55 * moving));
      set(this.weight.g.gain, run * (.18 + .8 * moving) * end); set(this.weight.f.frequency, 90 + 170 * run);

      const calm = 1 - step(.30, .46, p);
      if (calm > .02 && T > this.breathAt) { const pace = 1 - .32 * step(.05, .35, p); this.breathe(calm, pace); this.breathAt = T + 3.33 * pace + rand(0, .15); }   // same rhythm as his chest
      if (Math.random() < dt * (.10 * (1 - run) * end + 13 * rock * moving)) this.stone(.35 + .65 * moving);
      if (p > this.last) {
        streaks.forEach((k, i) => { if (i < 12 && this.last < k.on && p >= k.on) this.tear(k.x); });
        if (p > .4 && p < .9 && Math.random() < dt * 7 * moving) this.passby();
        if (this.last < .5 && p >= .5) this.impact(1);
        if (this.last < .80 && p >= .80) this.burst({ from: 300, to: 7500, q: .3, a: .85, d: .10, vol: .55, wet: .5 });   // the breath before the blast
        if (this.last < .9 && p >= .9) this.impact(.7);
      }
    }
    this.last = p;
  }
}
