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
export const INK = "#ECECEF", MUTED = "#9A9AA4", LINE = "#2E2E36", BG = "#0D0D10", PANEL = "#17171C";

// A rectangle with the top-left and bottom-right corners cut off (the Console Night shape).
export function notch(g, x, y, w, h, c) {
  c = Math.min(c, w / 3, h / 3);
  g.beginPath();
  g.moveTo(x + c, y); g.lineTo(x + w, y); g.lineTo(x + w, y + h - c);
  g.lineTo(x + w - c, y + h); g.lineTo(x, y + h); g.lineTo(x, y + c); g.closePath();
}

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
    this.pad = 14;
    this.BH = clamp(this.u * 0.19, 62, 104);      // button height
    this.R = this.BH / 2;                         // kept for games that size things off the button
    this.zoneW = this.n === 2 ? this.w : this.w / 2;
    this.BW = Math.min(this.zoneW - 2 * this.pad, 176);
    this.ar = Math.max(60, Math.min(this.u * 0.4, (this.h - 2 * (this.BH + this.pad * 2 + 58)) / 2)); // arena radius
    this.layout = this.n === 2 ? SEATS2 : SEATS4;
    this.seat = [];
    for (let s = 0; s < this.n; s++) {
      const d = this.layout[s];
      this.seat[s] = d;
      const r = this.buttonRect(s, 0, true);
      const bx = r.x + r.w / 2, by = r.y + r.h / 2;
      const [hx, hy] = this.toScreen(s, bx, by);
      // Direction from the middle towards this player, evenly spread so things placed around the arena don't bunch up.
      const angle = this.n === 2 ? (d.rot ? -Math.PI / 2 : Math.PI / 2)
        : ((d.side === "L") !== d.rot ? (d.rot ? -0.75 : 0.75) : (d.rot ? -0.25 : 0.25)) * Math.PI;
      this.seat[s] = { ...d, bx, by, hx, hy, angle };
    }
    if (this.game && this.game.resize) this.game.resize();
  }

  // Seat space <-> screen space (the same flip both ways).
  toScreen(s, x, y) { return this.layout[s].rot ? [this.w - x, this.h - y] : [x, y]; }

  zoneX(s) { const side = this.layout[s].side; return side === "L" ? [0, this.w / 2] : side === "R" ? [this.w / 2, this.w] : [0, this.w]; }

  // Button rectangle in seat space.
  buttonRect(s, b, single) {
    const side = this.layout[s].side, [lo, hi] = this.zoneX(s), pad = this.pad, H = this.BH, y = this.h - pad - H;
    if (single || this.def.Game.buttons !== 2) {
      const W = this.BW;
      const x = side === "L" ? lo + pad : side === "R" ? hi - pad - W : (this.w - W) / 2;
      return { x, y, w: W, h: H };
    }
    const gap = 10, W = Math.min((this.zoneW - 2 * pad - gap) / 2, 120);
    let x0;
    if (side === "L") x0 = lo + pad;
    else if (side === "R") x0 = hi - pad - 2 * W - gap;
    else x0 = this.w / 2 - gap / 2 - W;
    return { x: x0 + b * (W + gap), y, w: W, h: H };
  }

  // Button centre (and a radius-ish size) in seat space.
  buttonPos(s, b) { const r = this.buttonRect(s, b); return [r.x + r.w / 2, r.y + r.h / 2, r.h / 2]; }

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
    // Player panels, with a stripe in the player's colour on the edge facing the middle
    for (let s = 0; s < this.n; s++) {
      const st = this.layout[s];
      let x, y, W = this.n === 2 ? w : w / 2, H = h / 2;
      if (this.n === 2) { x = 0; y = s === 0 ? h / 2 : 0; }
      else { const left = (st.side === "L") !== st.rot; x = left ? 0 : w / 2; y = st.rot ? 0 : h / 2; }
      g.fillStyle = PANEL; g.fillRect(x + 1, y + 1, W - 2, H - 2);
      g.fillStyle = this.game.out[s] ? LINE : COLORS[s];
      g.fillRect(x + 1, st.rot ? y + H - 4 : y + 1, W - 2, 3);
    }

    this.game.draw(g);
    for (let s = 0; s < this.n; s++) this.drawSeat(g, s);

    // Pause tab
    const pr = this.pauseRect();
    notch(g, pr.x, pr.y, pr.w - 6, pr.h, 6); g.fillStyle = "#24242B"; g.fill();
    g.fillStyle = MUTED; g.fillRect(11, this.h / 2 - 9, 4, 18); g.fillRect(19, this.h / 2 - 9, 4, 18);

    if (this.phase === "count") {
      const k = Math.max(1, 3 - Math.floor(this.clock / 0.8));
      this.banner(g, String(k), this.def.title.toUpperCase());
    } else if (this.phase === "play" && this.clock < 0.6) {
      this.banner(g, "GO", "");
    } else if (this.phase === "done") {
      const ws = this.result.winners;
      const head = ws.length === 0 ? "NO WINNER" : ws.length === this.n ? "DRAW" : ws.length === 1 ? NAMES[ws[0]].toUpperCase() + " WINS" : ws.map((s) => NAMES[s]).join(" + ").toUpperCase();
      this.banner(g, head, this.result.note || "", ws.length === 1 ? COLORS[ws[0]] : INK, this.clock > 1.2 ? "TAP TO CONTINUE" : "");
    }
    if (this.paused) { g.fillStyle = "rgba(13,13,16,0.88)"; g.fillRect(0, 0, w, h); }
  }

  drawSeat(g, s) {
    const G = this.game, col = COLORS[s];
    g.save();
    if (this.layout[s].rot) { g.translate(this.w, this.h); g.rotate(Math.PI); }
    const nb = this.def.Game.buttons;
    for (let b = 0; b < nb; b++) {
      const r = this.buttonRect(s, b), on = this.held[s][b] && !G.out[s];
      notch(g, r.x, r.y, r.w, r.h, 12);
      if (G.out[s]) { g.fillStyle = "#1C1C21"; g.fill(); }
      else if (on) { g.fillStyle = "#0D0D10"; g.fill(); g.lineWidth = 3; g.strokeStyle = col; g.stroke(); }
      else { g.fillStyle = col; g.fill(); }
      const lab = G.out[s] ? "OUT" : G.label(s, b);
      const size = Math.min(r.h * 0.34, (r.w - 16) / Math.max(2.2, lab.length * 0.72));
      this.text(g, lab, r.x + r.w / 2, r.y + r.h / 2 + 1, { size, color: G.out[s] ? MUTED : on ? col : "#0D0D10", spacing: 2 });
    }
    // Name, score and status above the buttons
    const r0 = this.buttonRect(s, 0), side = this.layout[s].side;
    const [lo, hi] = this.zoneX(s);
    const align = side === "L" ? "left" : side === "R" ? "right" : "center";
    const tx = side === "L" ? lo + this.pad : side === "R" ? hi - this.pad : this.w / 2;
    let y = r0.y - 12;
    if (G.score) { this.text(g, String(G.score[s]), tx, y - 14, { size: 30, color: INK, align }); y -= 36; }
    this.text(g, "P" + (s + 1) + " · " + NAMES[s].toUpperCase(), tx, y - 6, { size: 12, color: G.out[s] ? MUTED : col, align, spacing: 2 });
    if (G.status[s]) this.text(g, G.status[s], tx, y - 28, { size: 16, color: INK, align, spacing: 1 });
    g.restore();
  }

  // A centred card, drawn once for the bottom players and once turned round for the top players.
  banner(g, big, small, color, foot) {
    const W = Math.min(this.w - 56, 440);
    const size = clamp((W - 40) / Math.max(2, big.length * 0.62), 22, 64);
    const H = 22 + size + (small ? 26 : 0) + (foot ? 24 : 0) + 14;
    this.both(g, () => {
      const x = this.cx - W / 2, y = this.cy + 10;
      notch(g, x, y, W, H, 14);
      g.fillStyle = "rgba(13,13,16,0.94)"; g.fill(); g.lineWidth = 1; g.strokeStyle = LINE; g.stroke();
      let ty = y + 18 + size / 2;
      this.text(g, big, this.cx, ty, { size, color: color || INK, spacing: 1 });
      ty += size / 2 + 16;
      if (small) { this.text(g, small, this.cx, ty, { size: 14, color: MUTED, weight: 500 }); ty += 24; }
      if (foot) this.text(g, foot, this.cx, ty, { size: 11, color: "#FFC93C", spacing: 3 });
    });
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
    if ("letterSpacing" in g) g.letterSpacing = (o.spacing || 0) + "px";
    g.fillStyle = o.color || INK;
    g.textAlign = o.align || "center";
    g.textBaseline = o.baseline || "middle";
    g.fillText(str, x, y);
  }
}
