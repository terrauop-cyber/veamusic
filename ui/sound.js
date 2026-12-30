// Sound processing for one <audio> or <video>: equalizer, width, reverb, speed, karaoke.
// Used twice: inside the YouTube Music page, and by our own page for songs of osu!.
// find: the element that plays now; skip: true while it must be left alone; rate: also tells the site's player the speed.
function veaSound({ find, skip = () => false, rate = null }) {
  // Everything arrives ready to use from the interface; see SOUND there for the meaning.
  const BANDS = [31, 63, 87, 125, 175, 250, 350, 500, 700, 1000, 1400, 2000, 2800, 4000, 5600, 8000, 11200, 16000];
  let sound = { on: false, listen: false, speed: 1, pitch: true };
  let audio = null; // built on first use: a page that never needs it keeps the plain path
  const sources = new WeakMap();
  const linear = (db) => 10 ** (db / 20);
  const num = (v, low, high, otherwise = 0) => (Number.isFinite(+v) ? Math.max(low, Math.min(high, +v)) : otherwise);

  function buildAudio() {
    const ctx = new AudioContext({ latencyHint: 'playback' });
    const gain = (v = 1) => { const g = ctx.createGain(); g.gain.value = v; return g; };
    const filter = (type, f, q) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; if (q) b.Q.value = q; return b; };
    const line = (...nodes) => nodes.reduce((a, b) => (a.connect(b), b));
    const a = { ctx, video: null };

    a.pre = gain();
    a.pre.channelCount = 2; a.pre.channelCountMode = 'explicit'; // a mono track gets two sides too
    a.bands = BANDS.map((f, i) => filter('peaking', f, [1.2, 1.6][i] || 2.1));
    a.bass = filter('lowshelf', 90);
    a.air = filter('highshelf', 7000);
    const toned = line(a.pre, ...a.bands, a.bass, a.air);

    // Stereo width: each side is mixed from both. a.own / a.other hold the two amounts.
    const split = ctx.createChannelSplitter(2), join = ctx.createChannelMerger(2);
    a.own = [gain(1), gain(1)]; a.other = [gain(0), gain(0)];
    toned.connect(split);
    for (const s of [0, 1]) {
      split.connect(a.own[s], s); a.own[s].connect(join, 0, s);
      split.connect(a.other[s], 1 - s); a.other[s].connect(join, 0, s);
    }
    // Karaoke cancels what both sides share, drums' low end included: this brings that back.
    a.lows = gain(0);
    const mono = gain(0.5); mono.channelCount = 1; mono.channelCountMode = 'explicit';
    line(toned, mono, filter('lowpass', 130), a.lows); a.lows.connect(join, 0, 0); a.lows.connect(join, 0, 1);

    // For singing along: the recording itself, as what both sides share and what differs.
    a.tap = gain(); a.tap.channelCount = 2; a.tap.channelCountMode = 'explicit';
    const pair = ctx.createChannelSplitter(2); a.tap.connect(pair);
    const ear = (left, right) => {
      const sum = gain(), l = gain(left), r = gain(right), n = ctx.createAnalyser();
      sum.channelCount = 1; sum.channelCountMode = 'explicit';
      pair.connect(l, 0).connect(sum); pair.connect(r, 1).connect(sum); sum.connect(n);
      n.fftSize = 8192; n.smoothingTimeConstant = 0;
      return n;
    };
    a.middle = ear(0.5, 0.5); a.sides = ear(0.5, -0.5);

    a.pan = ctx.createStereoPanner();
    join.connect(a.pan);

    // Evening out loud and quiet passages, blended with the untouched signal.
    a.even = gain(0); a.plain = gain(1);
    const press = ctx.createDynamicsCompressor();
    press.threshold.value = -32; press.knee.value = 18; press.ratio.value = 4; press.attack.value = 0.01; press.release.value = 0.3;
    const mix = gain();
    line(a.pan, press, a.even, mix); line(a.pan, a.plain, mix);

    a.wet = gain(0); a.mix = mix;
    // Whatever is boosted, peaks are caught here instead of crackling.
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -3; limit.knee.value = 0; limit.ratio.value = 20; limit.attack.value = 0.002; limit.release.value = 0.12;
    // The compressor adds 1.7 dB by itself and lets the first instant of a hit through: take
    // the one back and round off the other, so nothing ever leaves the -1..1 range.
    const trim = gain(linear(-1.7) / 4), soft = ctx.createWaveShaper();
    soft.curve = Float32Array.from({ length: 8193 }, (_, i) => {
      const v = (i / 4096 - 1) * 4, m = Math.abs(v);
      return Math.sign(v) * (m <= 0.85 ? m : 0.85 + 0.15 * Math.tanh((m - 0.85) / 0.15));
    });
    a.end = gain(); a.scope = ctx.createAnalyser();
    a.scope.fftSize = 4096; a.scope.smoothingTimeConstant = 0.72;
    line(mix, a.end); line(a.wet, a.end);
    line(a.end, limit, trim, soft, ctx.destination); soft.connect(a.scope);
    return a;
  }

  // A hall made of fading noise, darker towards its end. Only made once somebody wants it.
  function buildHall(a) {
    const { ctx } = a, rate = ctx.sampleRate, n = Math.round(rate * 2.6), hall = ctx.createBuffer(2, n, rate);
    for (let c = 0; c < 2; c++) {
      const d = hall.getChannelData(c);
      let soft = 0;
      for (let i = 0; i < n; i++) {
        const t = i / n, dark = 0.55 - 0.45 * t;
        soft += ((Math.random() * 2 - 1) - soft) * dark;
        d[i] = soft * (1 - t) ** 3.2;
      }
    }
    a.hall = ctx.createConvolver(); a.hall.buffer = hall;
    const later = ctx.createDelay(0.1); later.delayTime.value = 0.018;
    a.mix.connect(later).connect(a.hall).connect(a.wet);
  }

  function applySound() {
    const video = find();
    if (!video) return;
    applySpeed(video);
    if (!sound.on && !sound.listen && !audio) return;
    audio ||= buildAudio();
    // Rerouting into a stopped context would mute the track, so wait until it runs.
    if (audio.ctx.state !== 'running') return void audio.ctx.resume().then(applySound, () => {});
    let source = sources.get(video);
    if (!source) sources.set(video, (source = audio.ctx.createMediaElementSource(video)));
    if (audio.video !== video || audio.on !== sound.on || audio.listen !== sound.listen) {
      source.disconnect();
      source.connect(sound.on ? audio.pre : audio.ctx.destination);
      if (sound.listen) source.connect(audio.tap);
      audio.video = video; audio.on = sound.on; audio.listen = sound.listen;
    }
    if (!sound.on) return;
    if (sound.reverb > 0 && !audio.hall) buildHall(audio);
    const set = (param, v) => param.setTargetAtTime(v, audio.ctx.currentTime, 0.03);
    set(audio.pre.gain, linear(sound.pre));
    audio.bands.forEach((b, i) => set(b.gain, sound.gains[i]));
    set(audio.bass.gain, sound.bass); set(audio.air.gain, sound.air);
    const own = sound.karaoke ? 0.75 : (1 + sound.width) / 2, other = sound.karaoke ? -0.75 : (1 - sound.width) / 2;
    audio.own.forEach((g) => set(g.gain, own)); audio.other.forEach((g) => set(g.gain, other));
    set(audio.lows.gain, sound.karaoke ? 1.2 : 0);
    set(audio.pan.pan, sound.balance);
    set(audio.even.gain, sound.level ? 1.2 : 0); set(audio.plain.gain, sound.level ? 0.15 : 1);
    set(audio.wet.gain, sound.reverb * 0.9);
  }
  function applySpeed(video) {
    if (skip()) return;
    if (Math.abs(video.playbackRate - sound.speed) > 0.001) {
      rate?.(sound.speed);
      video.playbackRate = sound.speed;
    }
    video.preservesPitch = sound.pitch;
  }
  // Guesses the sung note. Vocals usually stand in the middle, so what the sides carry too is
  // taken away first; then each possible note is rated by how well its overtones are present.
  function melodyFrom(middle, sides, hz) {
    const N = middle.length, voice = new Float32Array(N);
    let total = 0, front = 0, all = 0;
    for (let i = Math.ceil(85 / hz); i < N && i * hz < 5000; i++) {
      const m = 10 ** (middle[i] / 20), s = 10 ** (sides[i] / 20), own = Math.max(0, m - 0.9 * s);
      voice[i] = Math.sqrt(own); total += voice[i];
      // Where voices are strong and basses are not: how much of the sound is in front?
      if (i * hz > 450 && i * hz < 3500) { front += own * own; all += m * m + s * s; }
    }
    if (total < 0.02) return null;
    // Only peaks count: steady noise between them says nothing about the pitch.
    const peak = (f) => {
      const at = f / hz, i = Math.round(at);
      return i > 0 && i < N - 1 ? Math.max(voice[i], voice[i - 1] * 0.8, voice[i + 1] * 0.8) : 0;
    };
    const rate = (note) => {
      const f = 440 * 2 ** ((note - 69) / 12);
      let sum = 0, between = 0;
      for (let h = 1; h <= 9 && f * h < 5000; h++) { sum += peak(f * h) * 0.86 ** (h - 1); between += peak(f * (h - 0.5)) * 0.86 ** (h - 1); }
      return sum - between * 0.75;
    };
    let best = 0, note = 0;
    const rated = [];
    for (let m = 45; m <= 81; m += 0.25) { const r = rate(m); rated.push([m, r]); if (r > best) { best = r; note = m; } }
    if (best <= 0) return null;
    // A second candidate nearly as good, other than an octave or a fifth, means guessing.
    const rival = Math.max(0, ...rated.filter(([m]) => { const d = Math.abs(m - note) % 12; return Math.min(d, 12 - d) > 1 && Math.abs(d - 7) > 0.6 && Math.abs(d - 5) > 0.6; }).map(([, r]) => r));
    const present = Math.min(1, Math.max(0, (front / (all + 1e-20) - 0.12) / 0.3)), clear = Math.min(1, Math.max(0, (1 - rival / best - 0.12) / 0.25));
    // Other notes that are nearly as likely; singing one of those is not counted as a mistake.
    const also = [];
    for (const [m, r] of [...rated].sort((x, y) => y[1] - x[1])) {
      if (r < best * 0.62 || also.length > 2) break;
      if ([note, ...also].every((o) => { const d = Math.abs(m - o) % 12; return Math.min(d, 12 - d) > 1; })) also.push(m);
    }
    return { note, also, sure: Math.round(present * clear * 100) / 100 };
  }
  function melody() {
    if (!audio?.listen || audio.ctx.state !== 'running') return null;
    const { middle, sides, ctx } = audio, a = new Float32Array(middle.frequencyBinCount), b = new Float32Array(a.length);
    middle.getFloatFrequencyData(a); sides.getFloatFrequencyData(b);
    return melodyFrom(a, b, ctx.sampleRate / middle.fftSize);
  }
  // 72 bars from 25 Hz to 18 kHz, evenly spread by ear, as dB rounded to save traffic.
  function spectrum() {
    if (!audio?.on || audio.ctx.state !== 'running') return [];
    const s = audio.scope, bins = new Float32Array(s.frequencyBinCount), hz = audio.ctx.sampleRate / s.fftSize;
    s.getFloatFrequencyData(bins);
    return Array.from({ length: 72 }, (_, i) => {
      const f = (k) => 25 * 720 ** (k / 72), from = Math.floor(f(i) / hz), to = Math.max(from + 1, Math.ceil(f(i + 1) / hz));
      let top = -120;
      for (let b = from; b < to && b < bins.length; b++) top = Math.max(top, bins[b]);
      return Math.round(top);
    });
  }

  return {
    set(v) {
      sound = {
        on: !!v.on, listen: !!v.listen, karaoke: !!v.karaoke, level: !!v.level, pitch: v.pitch !== false,
        pre: num(v.pre, -40, 15), gains: BANDS.map((_, n) => num(v.gains?.[n], -30, 30)),
        bass: num(v.bass, 0, 15), air: num(v.air, 0, 15), width: num(v.width, 0, 2, 1),
        balance: num(v.balance, -1, 1), reverb: num(v.reverb, 0, 1), speed: num(v.speed, 0.5, 2, 1),
      };
      applySound();
    },
    // Something new plays, or the site has changed the speed: bring it in line again.
    check(video) {
      if (video && ((sound.on || sound.listen) && audio?.video !== video || !skip() && (Math.abs(video.playbackRate - sound.speed) > 0.001 || video.preservesPitch !== sound.pitch))) applySound();
    },
    sleep() { audio?.ctx.suspend(); },
    melody, spectrum,
  };
}
