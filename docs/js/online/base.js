import { esc } from "../ui.js?v=202611291228";

export const rand = (a, b) => a + Math.random() * (b - a);
export const randi = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const shuffle = (arr) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
// One shared audio context. Phones only allow sound after a tap, so it is resumed on the first touch.
let actx = null;
export function audioCtx() {
  try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); } catch {}
  return actx;
}
export function unlockAudio() { const a = audioCtx(); if (a && a.state === "suspended") a.resume(); }
document.addEventListener("pointerdown", unlockAudio, { passive: true });

export const buzz = (ms) => { try { navigator.vibrate && navigator.vibrate(ms); } catch {} };

// Host side: holds the real game state on the host's phone.
export class HostBase {
  constructor(api) {
    this.api = api;
    this.players = api.players;
    this.pids = api.players.map((p) => p.pid);
    this.alive = this.pids.slice();
  }
  now() { return this.api.now(); }
  name(pid) { const p = this.players.find((x) => x.pid === pid); return p ? p.name : "?"; }
  left(here) {
    this.alive = this.alive.filter((p) => here.has(p));
    if (this.onLeft) this.onLeft(here);
  }
  bestBy(score, high = true) {
    const vals = this.pids.map((p) => score[p] ?? (high ? -Infinity : Infinity));
    const best = high ? Math.max(...vals) : Math.min(...vals);
    return this.pids.filter((p, i) => vals[i] === best && Number.isFinite(best));
  }
}

// Client side: draws the game and turns taps into actions.
export class View {
  constructor(root, ctx) {
    this.root = root; this.ctx = ctx; this.local = {};
    this.down = (e) => {
      const b = e.target.closest("[data-a]");
      if (!b || b.disabled || !this.root.contains(b)) return;
      if (e.type === "click" && e.detail !== 0) return; // pointerdown already handled mouse/touch
      e.preventDefault();
      this.on(b.dataset.a, b.dataset.v, b);
    };
    root.addEventListener("pointerdown", this.down);
    root.addEventListener("click", this.down);
    if (this.init) this.init();
  }
  update(s, p) { const first = !this.s; this.s = s; this.p = p; if (this.changed) this.changed(first); this.paint(); }
  paint() { if (this.s) this.root.innerHTML = this.html(this.s, this.p); }
  on() {}
  loop(fn) { const step = () => { fn(); this.raf = requestAnimationFrame(step); }; cancelAnimationFrame(this.raf); this.raf = requestAnimationFrame(step); }
  destroy() { cancelAnimationFrame(this.raf); this.root.removeEventListener("pointerdown", this.down); this.root.removeEventListener("click", this.down); if (this.cleanup) this.cleanup(); }

  // helpers
  me() { return this.ctx.me; }
  nm(pid) { return esc(this.ctx.name(pid)); }
  col(pid) { return this.ctx.color(pid); }
  chip(pid, extra = "") { return `<span class="chip"><i style="background:${this.col(pid)}"></i>${this.nm(pid)}${extra}</span>`; }
  secsTo(t) { return Math.max(0, Math.ceil((t - this.ctx.now()) / 1000)); }
}
