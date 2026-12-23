// ─── Ringer: Zomato / Uber-style alert while Vyasa is open ───────────────────
// A loud, repeating ring with vibration for things that need someone now
// (a patient nearby asking for a doctor, a new booking, a new order).
// Browsers only allow sound after the person has tapped the page once, so the
// speaker is unlocked on the first tap after Vyasa opens (armRinger).

let ctx: AudioContext | null = null;
let armed = false;
// Whether the browser lets Vyasa make sound yet (it needs one tap after the page opens).
let unlocked = false;
const soundListeners = new Set<(on: boolean) => void>();
// Remembered on this device once the person has said yes, so they aren't asked on every visit
// (the browser itself still needs a tap per visit; armRinger takes the first one quietly).
const SOUND_KEY = 'vyasa_ring_ok';
/** Has this person already turned the ring on, on this device? */
export function soundChosen(): boolean { try { return localStorage.getItem(SOUND_KEY) === '1'; } catch { return false; } }
function setUnlocked(on: boolean) {
  if (on) { try { localStorage.setItem(SOUND_KEY, '1'); } catch { /* private mode */ } }
  if (unlocked === on) return; unlocked = on; soundListeners.forEach(fn => fn(on));
}
/** Can Vyasa ring right now? False until the first tap after the page opened. */
export function soundOn(): boolean { return unlocked || (ctx?.state === 'running'); }
/** Told when sound turns on (or off). Returns the unsubscribe. */
export function onSoundChange(fn: (on: boolean) => void): () => void { soundListeners.add(fn); return () => { soundListeners.delete(fn); }; }
const ringing = new Map<string, { stopAt: number }>();
let timer: ReturnType<typeof setInterval> | null = null;
let titleTimer: ReturnType<typeof setInterval> | null = null;
let savedTitle = '';

function audio(): AudioContext | null {
  if (ctx) return ctx;
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  ctx = new Ctx();
  return ctx;
}

/** Call once when the app opens: the first tap or key press unlocks sound. */
export function armRinger() {
  if (armed) return;
  armed = true;
  const unlock = () => {
    const a = audio();
    if (a && a.state === 'suspended') void a.resume().then(() => setUnlocked(a.state === 'running')).catch(() => {});
    else if (a) setUnlocked(a.state === 'running');
    // A silent blip finishes unlocking on iPhone.
    if (a) { const o = a.createOscillator(); const g = a.createGain(); g.gain.value = 0.0001; o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + 0.01); }
  };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock);
}

/** "Turn on sound": unlock (this is a tap) and ring once so the person hears what it sounds like. */
export function testRing() {
  const a = audio();
  if (a && a.state === 'suspended') void a.resume().then(() => { setUnlocked(a.state === 'running'); ringOnce(); }).catch(() => {});
  else { if (a) setUnlocked(a.state === 'running'); ringOnce(); }
}

/** One ring: three bright rising tones, loud enough to hear across a room. */
function ringOnce() {
  const a = audio();
  if (a) {
    if (a.state === 'suspended') void a.resume();
    const t0 = a.currentTime + 0.02;
    [[880, 0], [1175, 0.18], [1568, 0.36], [880, 0.7], [1175, 0.88], [1568, 1.06]].forEach(([f, t]) => {
      const o = a.createOscillator(); const g = a.createGain();
      o.type = 'square'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + t);
      g.gain.exponentialRampToValueAtTime(0.35, t0 + t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + t + 0.16);
      o.connect(g).connect(a.destination); o.start(t0 + t); o.stop(t0 + t + 0.17);
    });
  }
  navigator.vibrate?.([400, 150, 400, 150, 700]);
}

function tick() {
  const now = Date.now();
  for (const [k, r] of ringing) if (r.stopAt <= now) ringing.delete(k);
  if (!ringing.size) { stopAll(); return; }
  ringOnce();
}

function flashTitle(text: string) {
  if (titleTimer) return;
  savedTitle = document.title;
  let on = false;
  titleTimer = setInterval(() => { on = !on; document.title = on ? `🔔 ${text}` : savedTitle; }, 900);
}

function stopAll() {
  if (timer) { clearInterval(timer); timer = null; }
  if (titleTimer) { clearInterval(titleTimer); titleTimer = null; document.title = savedTitle || document.title; }
  navigator.vibrate?.(0);
}

/**
 * Start ringing for `key` (e.g. 'care:42'). Keeps ringing every 2 seconds
 * until stopRinging(key) or `seconds` pass.
 */
export function startRinging(key: string, label: string, seconds = 45) {
  ringing.set(key, { stopAt: Date.now() + seconds * 1000 });
  flashTitle(label);
  if (!timer) { ringOnce(); timer = setInterval(tick, 2000); }
}

export function stopRinging(key?: string) {
  if (key) ringing.delete(key); else ringing.clear();
  if (!ringing.size) stopAll();
}

/** Ring until the person touches the page (or `seconds` pass) — for alerts with no Accept button. */
export function ringUntilSeen(key: string, label: string, seconds = 30) {
  startRinging(key, label, seconds);
  const seen = () => { stopRinging(key); window.removeEventListener('pointerdown', seen); window.removeEventListener('keydown', seen); };
  // Wait a moment so the tap that unlocked sound doesn't silence it at once.
  setTimeout(() => { window.addEventListener('pointerdown', seen, { passive: true }); window.addEventListener('keydown', seen); }, 600);
}
