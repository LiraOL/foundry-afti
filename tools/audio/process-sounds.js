/**
 * Procesado de los sonidos incluidos (Afti Tools).
 *
 * Se ejecuta en la consola del navegador con Foundry abierto como GM (Chrome/Edge: usa WebCodecs para Opus).
 *  1. Descarga los originales:  python -I tools/audio/freesound_get.py <Data>/afti-tmp/raw 639459 637083 ...
 *     (comprueba que la página de cada sonido enlaza la licencia CC0 y guarda meta.json).
 *  2. Pega este archivo en la consola y ejecuta:  await aftiSounds.run()
 *  3. Los .ogg quedan en <Data>/afti-tmp/out; cópialos a packages/<módulo>/sounds/.
 *
 * Cadena: decodificar → recortar → (paso bajo / velocidad) → (nivelado lento) → bucle con fundido de potencia
 * constante → nivel RMS + limitador suave (o pico) → Opus 48 kHz → contenedor Ogg (hecho a mano).
 */
(() => {
  const SR = 48000;

  /* ---------------- Ogg ---------------- */
  const CRC = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let r = i << 24;
    for (let j = 0; j < 8; j++) r = (r & 0x80000000) ? ((r << 1) ^ 0x04c11db7) : (r << 1);
    CRC[i] = r >>> 0;
  }
  const crc = bytes => { let c = 0; for (let i = 0; i < bytes.length; i++) c = ((c << 8) ^ CRC[((c >>> 24) ^ bytes[i]) & 0xff]) >>> 0; return c; };

  function page(type, granule, serial, seq, packets) {
    const lacing = [];
    for (const p of packets) { let n = p.length; while (n >= 255) { lacing.push(255); n -= 255; } lacing.push(n); }
    const size = 27 + lacing.length + packets.reduce((s, p) => s + p.length, 0);
    const out = new Uint8Array(size);
    const dv = new DataView(out.buffer);
    out.set([0x4f, 0x67, 0x67, 0x53], 0);
    out[5] = type;
    dv.setBigInt64(6, BigInt(granule), true);
    dv.setUint32(14, serial, true);
    dv.setUint32(18, seq, true);
    out[26] = lacing.length;
    out.set(lacing, 27);
    let o = 27 + lacing.length;
    for (const p of packets) { out.set(p, o); o += p.length; }
    dv.setUint32(22, crc(out), true);
    return out;
  }

  /* ---------------- Proceso ---------------- */
  const P = {
    async decode(id) {
      const buf = await (await fetch(`/afti-tmp/raw/${id}.ogg`, { cache: "no-store" })).arrayBuffer();
      return new OfflineAudioContext(2, SR, SR).decodeAudioData(buf);
    },
    slice(b, from = 0, to = b.duration, mono = false) {
      const s0 = Math.floor(from * SR), s1 = Math.min(b.length, Math.floor(to * SR));
      let chs = [];
      for (let c = 0; c < b.numberOfChannels; c++) chs.push(b.getChannelData(c).slice(s0, s1));
      if (mono && chs.length > 1) {
        const m = new Float32Array(chs[0].length);
        for (const ch of chs) for (let i = 0; i < m.length; i++) m[i] += ch[i] / chs.length;
        chs = [m];
      }
      return chs;
    },
    /** Bucle sin costura: el final se funde con el principio (potencia constante). */
    loopXfade(chs, sec) {
      const N = chs[0].length, X = Math.floor(sec * SR), M = N - X;
      return chs.map(s => {
        const o = s.slice(0, M);
        for (let i = 0; i < X; i++) { const t = i / X; o[i] = s[i] * Math.sin(t * Math.PI / 2) + s[i + M] * Math.cos(t * Math.PI / 2); }
        return o;
      });
    },
    fade(chs, inSec = 0, outSec = 0) {
      for (const s of chs) {
        const a = Math.floor(inSec * SR), b = Math.floor(outSec * SR), N = s.length;
        for (let i = 0; i < a && i < N; i++) s[i] *= i / a;
        for (let i = 0; i < b && i < N; i++) s[N - 1 - i] *= i / b;
      }
      return chs;
    },
    async render(chs, { lowpass = 0, highpass = 0, rate = 1 } = {}) {
      const N = chs[0].length, C = chs.length, len = Math.ceil(N / rate);
      const ctx = new OfflineAudioContext(C, len, SR);
      const buf = ctx.createBuffer(C, N, SR);
      chs.forEach((s, c) => buf.copyToChannel(s, c));
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = rate;
      let node = src;
      for (const [type, f] of [["lowpass", lowpass], ["highpass", highpass]]) {
        if (!f) continue;
        const q = ctx.createBiquadFilter(); q.type = type; q.frequency.value = f; q.Q.value = 0.7;
        node.connect(q); node = q;
      }
      node.connect(ctx.destination);
      src.start();
      const out = await ctx.startRendering();
      return Array.from({ length: C }, (_, c) => out.getChannelData(c).slice());
    },
    measure(chs) {
      let sum = 0, pk = 0, n = 0;
      for (const s of chs) for (const v of s) { sum += v * v; pk = Math.max(pk, Math.abs(v)); n++; }
      return { rms: 20 * Math.log10(Math.sqrt(sum / n) + 1e-12), peak: 20 * Math.log10(pk + 1e-12) };
    },
    normalizePeak(chs, peak = -1) {
      const k = 10 ** ((peak - P.measure(chs).peak) / 20);
      for (const s of chs) for (let i = 0; i < s.length; i++) s[i] *= k;
    },
    /** Limitador suave (tanh) por encima de kneeDb, sin pasar de ceilDb. */
    limit(chs, ceilDb = -1, kneeDb = -7) {
      const c = 10 ** (ceilDb / 20), k = 10 ** (kneeDb / 20);
      for (const s of chs) for (let i = 0; i < s.length; i++) {
        const a = Math.abs(s[i]);
        if (a > k) s[i] = Math.sign(s[i]) * (k + (c - k) * Math.tanh((a - k) / (c - k)));
      }
    },
    /** Nivelado lento para grabaciones irregulares: ganancia suavizada hacia la mediana, ±maxDb. */
    level(chs, win = 2, maxDb = 9) {
      const w = Math.floor(win * SR), N = chs[0].length, nW = Math.ceil(N / w), e = [];
      for (let j = 0; j < nW; j++) {
        let s = 0, n = 0;
        for (const c of chs) for (let i = j * w; i < Math.min(N, (j + 1) * w); i++) { s += c[i] * c[i]; n++; }
        e.push(10 * Math.log10(s / n + 1e-12));
      }
      const med = [...e].sort((a, b) => a - b)[Math.floor(e.length / 2)];
      const g = e.map(v => Math.max(-maxDb, Math.min(maxDb, med - v)));
      const sm = g.map((_, j) => { let s = 0, n = 0; for (let d = -2; d <= 2; d++) if (g[j + d] !== undefined) { s += g[j + d]; n++; } return s / n; });
      for (const c of chs) for (let i = 0; i < N; i++) {
        const p = i / w - 0.5, j = Math.max(0, Math.min(nW - 1, Math.floor(p))), j2 = Math.min(nW - 1, j + 1), t = Math.max(0, Math.min(1, p - j));
        c[i] *= 10 ** ((sm[j] * (1 - t) + sm[j2] * t) / 20);
      }
    },

    /** Opus (WebCodecs) en Ogg. En bucles, el arranque del codificador se ceba con el final del sonido. */
    async encode(chs, { bitrate = 96000, loop = false, lookahead = 312 } = {}) {
      const C = chs.length, N = chs[0].length, PAD = loop ? 1920 : 0;
      const input = chs.map(s => {
        const o = new Float32Array(N + 2 * PAD + (loop ? 0 : 1920));
        if (loop) { o.set(s.subarray(N - PAD), 0); o.set(s, PAD); o.set(s.subarray(0, PAD), PAD + N); } else o.set(s, 0);
        return o;
      });
      const packets = [];
      let err = null;
      const enc = new AudioEncoder({
        output: chunk => { const d = new Uint8Array(chunk.byteLength); chunk.copyTo(d); packets.push({ d, n: Math.round(chunk.duration * SR / 1e6) }); },
        error: e => { err = e; }
      });
      enc.configure({ codec: "opus", sampleRate: SR, numberOfChannels: C, bitrate, opus: { frameDuration: 20000, complexity: 10 } });
      const L = input[0].length, CH = 4800;
      for (let off = 0; off < L; off += CH) {
        const n = Math.min(CH, L - off), data = new Float32Array(n * C);
        for (let c = 0; c < C; c++) data.set(input[c].subarray(off, off + n), c * n);
        enc.encode(new AudioData({ format: "f32-planar", sampleRate: SR, numberOfFrames: n, numberOfChannels: C, timestamp: Math.round(off / SR * 1e6), data }));
      }
      await enc.flush();
      enc.close();
      if (err) throw err;

      const preSkip = lookahead + PAD, serial = (Math.random() * 2 ** 31) >>> 0;
      const head = new Uint8Array(19), hv = new DataView(head.buffer);
      head.set(new TextEncoder().encode("OpusHead"));
      head[8] = 1; head[9] = C; hv.setUint16(10, preSkip, true); hv.setUint32(12, SR, true);
      const vendor = new TextEncoder().encode("afti-tools");
      const tags = new Uint8Array(16 + vendor.length), tv = new DataView(tags.buffer);
      tags.set(new TextEncoder().encode("OpusTags")); tv.setUint32(8, vendor.length, true); tags.set(vendor, 12);
      const pages = [page(2, 0, serial, 0, [head]), page(0, 0, serial, 1, [tags])];
      const end = preSkip + N;
      let gran = 0, seq = 2, group = [], segs = 0;
      for (const p of packets) {
        const ls = Math.floor(p.d.length / 255) + 1;
        if (segs + ls > 255 || group.length >= 50) { pages.push(page(0, Math.min(gran, end), serial, seq++, group)); group = []; segs = 0; }
        group.push(p.d); segs += ls; gran += p.n;
        if (gran >= end) { pages.push(page(4, end, serial, seq++, group)); group = []; break; }
      }
      if (group.length) pages.push(page(4, Math.min(gran, end), serial, seq++, group));
      const out = new Uint8Array(pages.reduce((s, p) => s + p.length, 0));
      let o = 0;
      for (const p of pages) { out.set(p, o); o += p.length; }
      return out;
    },

    async make(job) {
      const b = await P.decode(job.id);
      let chs = P.slice(b, job.from ?? 0, job.to ?? b.duration, job.mono);
      if (job.lowpass || job.highpass || job.rate) chs = await P.render(chs, job);
      if (job.level) P.level(chs, job.level.win, job.level.max);
      if (job.loop) chs = P.loopXfade(chs, job.loop);
      else P.fade(chs, job.fadeIn ?? 0.01, job.fadeOut ?? 0.05);
      if (job.rms !== undefined) {
        const k = 10 ** ((job.rms - P.measure(chs).rms) / 20);
        for (const s of chs) for (let i = 0; i < s.length; i++) s[i] *= k;
        P.limit(chs, -1);
      } else P.normalizePeak(chs, job.peak ?? -1);
      const bytes = await P.encode(chs, { bitrate: job.bitrate ?? (chs.length > 1 ? 64000 : 48000), loop: !!job.loop });
      const check = await new OfflineAudioContext(2, SR, SR).decodeAudioData(bytes.slice().buffer);
      const FP = foundry.applications.apps.FilePicker.implementation;
      await FP.upload("data", "afti-tmp/out", new File([bytes], job.name, { type: "audio/ogg" }), {}, { notify: false });
      const m = P.measure(chs);
      return `${job.name}: ${(check.length / SR).toFixed(2)} s, ${chs.length} can., RMS ${m.rms.toFixed(1)} dB, pico ${m.peak.toFixed(1)} dB, ${(bytes.length / 1024).toFixed(0)} KB`;
    }
  };

  /* ---------------- Recetas (ids de Freesound, todas CC0; ver CREDITS.md) ---------------- */
  const JOBS = [
    // afti-wweather: exterior
    { name: "ambience.ogg", id: 639459, from: 20, to: 84, loop: 4, rms: -26 },
    { name: "ambience-night.ogg", id: 637083, loop: 3, rms: -28 },
    { name: "wind-soft.ogg", id: 697217, loop: 4, rms: -26 },
    { name: "rain.ogg", id: 177479, loop: 3, rms: -25 },
    { name: "storm.ogg", id: 409392, from: 0, to: 64, loop: 4, rms: -20 },
    { name: "wind.ogg", id: 117136, loop: 4, rms: -23 },
    { name: "thunder.ogg", id: 744723, from: 0, to: 18, fadeIn: 0.02, fadeOut: 4, peak: -1, bitrate: 96000 },
    // afti-wweather: interior
    { name: "ambience-in.ogg", id: 639459, from: 20, to: 84, loop: 4, lowpass: 900, rms: -32 },
    { name: "ambience-night-in.ogg", id: 637083, loop: 3, lowpass: 2500, rms: -34 },
    { name: "wind-soft-in.ogg", id: 815100, from: 60, to: 124, loop: 4, rms: -30 },
    { name: "rain-in.ogg", id: 242889, loop: 1, rms: -27 },
    { name: "storm-in.ogg", id: 409403, from: 1, to: 65, level: { win: 2, max: 9 }, loop: 5, rms: -28 },
    { name: "wind-in.ogg", id: 623604, loop: 3, rms: -27 },
    { name: "thunder-in.ogg", id: 800406, from: 36, to: 56, fadeIn: 0.05, fadeOut: 5, rms: -33, bitrate: 96000 },
    // afti-callgm
    { name: "call.ogg", id: 398281, from: 0, to: 3, fadeIn: 0.003, fadeOut: 1.2, peak: -1, bitrate: 96000 },
    // afti-talkto
    { name: "blip-low.ogg", id: 335769, mono: true, rate: 0.75, fadeIn: 0.002, fadeOut: 0.03, peak: -4, bitrate: 32000 },
    { name: "blip-mid.ogg", id: 335769, mono: true, rate: 1, fadeIn: 0.002, fadeOut: 0.03, peak: -4, bitrate: 32000 },
    { name: "blip-high.ogg", id: 335769, mono: true, rate: 1.35, fadeIn: 0.002, fadeOut: 0.03, peak: -4, bitrate: 32000 }
  ];

  window.aftiSounds = {
    ...P, JOBS,
    async run(names) {
      const out = [];
      for (const job of JOBS) if (!names || names.includes(job.name)) out.push(await P.make(job));
      console.log(out.join("\n"));
      return out;
    }
  };
})();
