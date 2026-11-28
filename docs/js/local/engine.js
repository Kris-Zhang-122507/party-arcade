// One-phone engine: the phone lies flat on the table and each player owns a corner
// (or, with 2 players, the bottom and top halves). Players at the top see their
// corner rotated 180 degrees so their text reads the right way up.
//
// A minigame extends Mini and fills in init / update / draw / press / release.
// Coordinates passed to press() are in the player's own "seat space": the screen as
// that player sees it, with their button near the bottom.

export const COLORS = ["#FF5A4E", "#4D8DFF", "#FFC93C", "#3DDC84"];
export const DARK = ["#3a1a18", "#16243f", "#3d3214", "#123a24"];
export const NAMES = ["Red", "Blue", "Yellow", "Green"];
export const FONT = '"Chakra Petch", "Arial Narrow", system-ui, sans-serif';
export const INK = "#ECECEF", MUTED = "#9A9AA4", LINE = "#2E2E36", BG = "#0D0D10";

const SEATS4 = [
  { side: "L", rot: false }, // bottom-left
  { side: "L", rot: true },  // top-right  (bottom-left, turned 180)
  { side: "R", rot: true },  // top-left   (bottom-right, turned 180)
  { side: "R", rot: false }, // bottom-right
];
const SEATS2 = [{ side: "C", rot: false }, { side: "C", rot: true }];

export const rand = (a, b) => a + Math.random() * (b - a);
export const randi = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

let audio = null;
export function sfx(kind) {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === "suspended") audio.resume();
    const tones = { tick: [520, 0.08, "square"], go: [880, 0.25, "square"], hit: [220, 0.15, "sawtooth"], win: [660, 0.5, "triangle"], pop: [140, 0.3, "sawtooth"], blip: [1200, 0.05, "sine"] };
    const [f, d, type] = tones[kind] || tones.blip;
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.value = f; o.connect(g); g.connect(audio.destination);
    g.gain.setValueAtTime(0.12, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + d);
    o.start(); o.stop(audio.currentTime + d);
  } catch {}
}
export function buzz(ms) { try { navigator.vibrate && navigator.vibrate(ms); } catch {} }

export class Mini {
  static buttons = 1;
  static labels = ["TAP"];
  constructor(e) {
    this.e = e;
    this.n = e.n;
    this.seats = [...Array(e.n).keys()];
    this.out = Array(e.n).fill(false);
    this.status = Array(e.n).fill("");
    this.score = null;
  }
  init() {}
  update() {}
  draw() {}
  press() {}
  release() {}
  label(s, b) { return this.constructor.labels[b] || ""; }
  alive() { return this.seats.filter((s) => !this.out[s]); }
  end(winners, note) { this.e.finish(winners, note); }
  // Highest score wins; ties share the win.
  endByScore(note) {
    const best = Math.max(...this.seats.map((s) => this.score[s]));
    this.end(this.seats.filter((s) => this.score[s] === best), note);
  }
  knockOut(s) {
    if (this.out[s]) return;
    this.out[s] = true; this.status[s] = "OUT"; sfx("hit"); buzz(80);
    const left = this.alive();
    if (left.length <= 1) this.end(left);
  }
}

export class Engine {
  constructor(canvas) {
    this.cv = canvas;
    this.g = canvas.getContext("2d");
    this.pointers = new Map();
    this.onResize = () => this.resize();
    this.onDown = (ev) => this.down(ev);
    this.onUp = (ev) => this.up(ev);
  }

  start(def, n, onDone) {
    this.def = def; this.n = n; this.onDone = onDone;
    this.cv.hidden = false;
    try { navigator.wakeLock && navigator.wakeLock.request("screen").then((l) => (this.wake = l)).catch(() => {}); } catch {}
    this.resize();
    window.addEventListener("resize", this.onResize);
    this.cv.addEventListener("pointerdown", this.onDown);
    window.addEventListener("pointerup", this.onUp);
    window.addEventListener("pointercancel", this.onUp);
    this.held = Array.from({ length: n }, () => [false, false]);
    this.game = new def.Game(this);
    this.game.init();
    this.phase = "count"; this.clock = 0; this.result = null; this.paused = false;
    this.lastTick = -1;
    this.last = performance.now();
    this.loop = (t) => this.frame(t);
    this.raf = requestAnimationFrame(this.loop);
  }

  stop() {
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.onResize);
    this.cv.removeEventListener("pointerdown", this.onDown);
    window.removeEventListener("pointerup", this.onUp);
    window.removeEventListener("pointercancel", this.onUp);
    this.pointers.clear();
    this.cv.hidden = true;
    try { this.wake && this.wake.release(); } catch {}
    this.wake = null;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = window.innerWidth; this.h = window.innerHeight;
    this.cv.width = Math.round(this.w * dpr); this.cv.height = Math.round(this.h * dpr);
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.cx = this.w / 2; this.cy = this.h / 2;
    this.u = Math.min(this.w, this.h);            // base unit
    this.R = clamp(this.u * 0.12, 40, 78);        // button radius
    this.pad = 14;
    this.ar = Math.min(this.u * 0.4, (this.h - 4 * (this.R + this.pad)) / 2); // arena radius
    this.layout = this.n === 2 ? SEATS2 : SEATS4;
    this.seat = [];
    for (let s = 0; s < this.n; s++) {
      const d = this.layout[s];
      const bx = d.side === "L" ? this.pad + this.R : d.side === "R" ? this.w - this.pad - this.R : this.w / 2;
      const by = this.h - this.pad - this.R;
      const [hx, hy] = this.toScreen(s, bx, by);
      this.seat[s] = { ...d, bx, by, hx, hy, angle: Math.atan2(hy - this.cy, hx - this.cx) };
    }
    if (this.game && this.game.resize) this.game.resize();
  }

  // Seat space <-> screen space (the same flip both ways).
  toScreen(s, x, y) { return this.layout[s].rot ? [this.w - x, this.h - y] : [x, y]; }

  // Button centres in seat space.
  buttonPos(s, b) {
    const st = this.seat[s], two = this.def.Game.buttons === 2;
    if (!two) return [st.bx, st.by, this.R];
    const r = this.R * 0.82, gap = 12;
    if (st.side === "C") return [this.w / 2 + (b ? 1 : -1) * (r + gap / 2), st.by + (this.R - r), r];
    if (st.side === "L") return [this.pad + r + b * (2 * r + gap), st.by + (this.R - r), r];
    return [this.w - this.pad - r - (1 - b) * (2 * r + gap), st.by + (this.R - r), r];
  }

  regionOf(px, py) {
    if (this.n === 2) return py > this.h / 2 ? 0 : 1;
    const left = px < this.w / 2, bottom = py > this.h / 2;
    const s = bottom ? (left ? 0 : 3) : (left ? 2 : 1);
    return s < this.n ? s : -1;
  }

  pauseRect() { return { x: 0, y: this.h / 2 - 26, w: 40, h: 52 }; }

  down(ev) {
    ev.preventDefault();
    const px = ev.clientX, py = ev.clientY, pr = this.pauseRect();
    if (px < pr.x + pr.w && py > pr.y && py < pr.y + pr.h && this.phase !== "done") { this.togglePause(); return; }
    if (this.paused) return;
    if (this.phase === "done" && this.clock > 1.2) { this.close(); return; }
    const s = this.regionOf(px, py);
    if (s < 0) return;
    const [sx, sy] = this.toScreen(s, px, py);
    let b = 0;
    if (this.def.Game.buttons === 2) {
      const st = this.seat[s];
      const lo = st.side === "R" ? this.w / 2 : 0, hi = st.side === "L" ? this.w / 2 : this.w;
      b = sx < (lo + hi) / 2 ? 0 : 1;
    }
    this.pointers.set(ev.pointerId, { s, b });
    this.held[s][b] = true;
    if (this.phase === "play" && !this.game.out[s]) this.game.press(s, b, sx, sy);
  }

  up(ev) {
    const p = this.pointers.get(ev.pointerId);
    if (!p) return;
    this.pointers.delete(ev.pointerId);
    const still = [...this.pointers.values()].some((q) => q.s === p.s && q.b === p.b);
    if (!still) this.held[p.s][p.b] = false;
    if (this.phase === "play" && !this.game.out[p.s] && !still) this.game.release(p.s, p.b);
  }

  togglePause() {
    this.paused = !this.paused;
    if (this.paused && this.onPause) this.onPause();
  }
  resume() { this.paused = false; this.last = performance.now(); }

  finish(winners, note) {
    if (this.phase === "done") return;
    this.phase = "done"; this.clock = 0;
    this.result = { winners: winners || [], note: note || "" };
    sfx("win"); buzz([60, 40, 120]);
  }

  close() {
    const r = this.result;
    this.stop();
    this.onDone(r);
  }

  frame(t) {
    const dt = Math.min(0.05, (t - this.last) / 1000);
    this.last = t;
    if (!this.paused) {
      this.clock += dt;
      if (this.phase === "count") {
        const k = 3 - Math.floor(this.clock / 0.8);
        if (k !== this.lastTick && k > 0) { this.lastTick = k; sfx("tick"); }
        if (this.clock >= 2.4) { this.phase = "play"; this.clock = 0; sfx("go"); if (this.game.begin) this.game.begin(); }
      } else if (this.phase === "play") {
        this.game.update(dt);
      } else if (this.phase === "done" && this.clock > 4) {
        this.close(); return;
      }
    }
    this.render();
    this.raf = requestAnimationFrame(this.loop);
  }

  render() {
    const g = this.g, w = this.w, h = this.h;
    g.fillStyle = BG; g.fillRect(0, 0, w, h);
    // Player zones
    for (let s = 0; s < this.n; s++) {
      g.fillStyle = DARK[s]; g.globalAlpha = this.game.out[s] ? 0.25 : 0.55;
      if (this.n === 2) g.fillRect(0, s === 0 ? h / 2 : 0, w, h / 2);
      else {
        const st = this.seat[s];
        const left = (st.side === "L") !== st.rot;
        g.fillRect(left ? 0 : w / 2, st.rot ? 0 : h / 2, w / 2, h / 2);
      }
    }
    g.globalAlpha = 1;
    g.strokeStyle = BG; g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2);
    if (this.n > 2) { g.moveTo(w / 2, 0); g.lineTo(w / 2, h); }
    g.stroke();

    this.game.draw(g);
    for (let s = 0; s < this.n; s++) this.drawSeat(g, s);

    // Pause tab
    const pr = this.pauseRect();
    g.fillStyle = "#1C1C21"; g.fillRect(pr.x, pr.y, pr.w - 8, pr.h);
    g.fillStyle = MUTED; g.fillRect(10, this.h / 2 - 9, 5, 18); g.fillRect(19, this.h / 2 - 9, 5, 18);

    if (this.phase === "count") {
      const k = Math.max(1, 3 - Math.floor(this.clock / 0.8));
      this.banner(g, String(k), this.def.title.toUpperCase());
    } else if (this.phase === "play" && this.clock < 0.6) {
      this.banner(g, "GO!", "");
    } else if (this.phase === "done") {
      const ws = this.result.winners;
      const head = ws.length === 0 ? "NO WINNER" : ws.length === this.n ? "DRAW" : ws.length === 1 ? NAMES[ws[0]].toUpperCase() + " WINS" : ws.map((s) => NAMES[s]).join(" + ").toUpperCase();
      this.banner(g, head, this.result.note || (this.clock > 1.2 ? "Tap to continue" : ""), ws.length === 1 ? COLORS[ws[0]] : INK);
    }
    if (this.paused) {
      g.fillStyle = "rgba(13,13,16,0.85)"; g.fillRect(0, 0, w, h);
    }
  }

  drawSeat(g, s) {
    const G = this.game, col = COLORS[s];
    g.save();
    if (this.layout[s].rot) { g.translate(this.w, this.h); g.rotate(Math.PI); }
    const nb = this.def.Game.buttons;
    for (let b = 0; b < nb; b++) {
      const [x, y, r] = this.buttonPos(s, b);
      const on = this.held[s][b] && !G.out[s];
      g.beginPath(); g.arc(x, y + 5, r, 0, Math.PI * 2); g.fillStyle = "#000"; g.globalAlpha = 0.5; g.fill(); g.globalAlpha = 1;
      g.beginPath(); g.arc(x, y + (on ? 4 : 0), r, 0, Math.PI * 2);
      g.fillStyle = G.out[s] ? "#24242B" : on ? "#FFFFFF" : col; g.fill();
      const lab = G.out[s] ? "OUT" : G.label(s, b);
      this.text(g, lab, x, y + (on ? 4 : 0), { size: r * (lab.length > 4 ? 0.34 : 0.44), color: G.out[s] ? MUTED : on ? col : "#0D0D10" });
    }
    // Name, score and status above the buttons
    const [x0, y0, r0] = this.buttonPos(s, 0);
    const st = this.seat[s];
    const align = st.side === "L" ? "left" : st.side === "R" ? "right" : "center";
    const tx = st.side === "L" ? this.pad : st.side === "R" ? this.w - this.pad : this.w / 2;
    const ty = y0 - r0 - 16;
    let line = NAMES[s].toUpperCase();
    if (G.score) line += "  " + G.score[s];
    this.text(g, line, tx, ty, { size: 15, color: col, align });
    if (G.status[s]) this.text(g, G.status[s], tx, ty - 22, { size: 18, color: INK, align });
    g.restore();
  }

  // Draws a message twice: once for the bottom players, once rotated for the top players.
  banner(g, big, small, color) {
    for (const rot of [false, true]) {
      g.save();
      if (rot) { g.translate(this.w, this.h); g.rotate(Math.PI); }
      const y = this.cy + this.u * 0.1;
      const size = clamp(this.u / Math.max(4, big.length * 0.62), 26, 96);
      g.fillStyle = "rgba(13,13,16,0.82)";
      g.fillRect(0, y - size * 0.75, this.w, size * 1.1 + (small ? 30 : 0));
      this.text(g, big, this.cx, y, { size, color: color || INK });
      if (small) this.text(g, small, this.cx, y + size * 0.55 + 8, { size: 15, color: MUTED, weight: 500 });
      g.restore();
    }
  }

  // Runs fn twice: once as-is for the bottom players and once turned 180 degrees about
  // the centre for the top players. fn draws as if for the bottom players.
  both(g, fn) {
    for (const rot of [false, true]) {
      g.save();
      if (rot) { g.translate(this.w, this.h); g.rotate(Math.PI); }
      fn(rot);
      g.restore();
    }
  }

  // Draws text centred on (x, y) in the given seat's orientation (screen coords in).
  seatText(g, s, str, x, y, o) {
    g.save();
    if (this.layout[s].rot) { g.translate(x, y); g.rotate(Math.PI); g.translate(-x, -y); }
    this.text(g, str, x, y, o);
    g.restore();
  }

  text(g, str, x, y, o = {}) {
    g.font = `${o.weight || 700} ${Math.round(o.size || 16)}px ${FONT}`;
    g.fillStyle = o.color || INK;
    g.textAlign = o.align || "center";
    g.textBaseline = o.baseline || "middle";
    g.fillText(str, x, y);
  }
}
