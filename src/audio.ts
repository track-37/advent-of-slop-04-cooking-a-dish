// Synthesised kitchen sounds: knife scrape, honey plink, bread thud, selection pop.
// Everything is generated with WebAudio; the context wakes on the first user gesture.

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;

// Scrape voice: looping band-passed noise whose gain follows the knife's speed.
let scrapeGain: GainNode | null = null;
let scrapeSrc: AudioBufferSourceNode | null = null;
let scrapeOn = false;

function makeNoise(c: AudioContext): AudioBuffer {
  const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

/** Call from a user gesture; safe to call repeatedly. */
export function ensureAudio(): void {
  if (ctx === null) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    noiseBuf = makeNoise(ctx);
  }
  if (ctx.state === 'suspended') void ctx.resume();
}

function ready(): boolean {
  return ctx !== null && master !== null && noiseBuf !== null;
}

export function startScrape(): void {
  if (!ready() || ctx === null || master === null || noiseBuf === null || scrapeOn) return;
  scrapeOn = true;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 750;
  bp.Q.value = 0.9;
  const g = ctx.createGain();
  g.gain.value = 0;
  src.connect(bp).connect(g).connect(master);
  src.start();
  scrapeSrc = src;
  scrapeGain = g;
}

/** speed: 0..1, how fast the knife is moving. */
export function updateScrape(speed: number): void {
  if (!ready() || ctx === null || scrapeGain === null) return;
  const t = ctx.currentTime;
  const target = Math.min(0.22, speed * 0.25);
  scrapeGain.gain.setTargetAtTime(target, t, 0.05);
}

export function stopScrape(): void {
  if (!ready() || ctx === null || scrapeGain === null || scrapeSrc === null) return;
  const t = ctx.currentTime;
  scrapeGain.gain.setTargetAtTime(0, t, 0.06);
  const src = scrapeSrc;
  setTimeout(() => {
    try {
      src.stop();
    } catch {
      /* already stopped */
    }
  }, 300);
  scrapeSrc = null;
  scrapeGain = null;
  scrapeOn = false;
}

/** Honey drip landing: a short descending plink. */
export function plink(): void {
  if (!ready() || ctx === null || master === null) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(880 + Math.random() * 240, t);
  o.frequency.exponentialRampToValueAtTime(240, t + 0.09);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.12, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + 0.14);
}

/** Bread slice landing: a soft low thud with a touch of noise. */
export function thud(): void {
  if (!ready() || ctx === null || master === null || noiseBuf === null) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(130, t);
  o.frequency.exponentialRampToValueAtTime(55, t + 0.12);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.3, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + 0.2);

  const n = ctx.createBufferSource();
  n.buffer = noiseBuf;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 500;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0.12, t);
  ng.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
  n.connect(lp).connect(ng).connect(master);
  n.start(t, Math.random());
  n.stop(t + 0.1);
}

/** Picking an item up / putting it down. */
export function pop(up: boolean): void {
  if (!ready() || ctx === null || master === null) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  o.type = 'triangle';
  o.frequency.setValueAtTime(up ? 420 : 620, t);
  o.frequency.exponentialRampToValueAtTime(up ? 680 : 380, t + 0.07);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.1, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + 0.12);
}