// One-phone engine: the phone (or a tablet) lies flat on the table and each player owns
// a zone. With 2 players that's the bottom and top halves, with 3–4 the corners, and
// with 5–9 strips around the edges. Every zone is drawn turned to face its player.
//
// A minigame extends Mini and fills in init / update / draw / press / release.
// Coordinates passed to press() are in the player's own "seat space": their zone as
// they see it, with (0, 0) at the far left and their buttons along the bottom.
// Optional hooks: active(s, b) says whether a button does anything right now (dimmed if
// not), and bot(s, dt) plays for a computer player.

export const COLORS = ["#FF5A4E", "#4D8DFF", "#FFC93C", "#3DDC84", "#FF7AC6", "#FF9F43", "#A77BFF", "#2ED3D3", "#B9E86A"];
export const NAMES = ["Red", "Blue", "Yellow", "Green", "Pink", "Orange", "Purple", "Teal", "Lime"];
export const FONT = '"Chakra Petch", "Arial Narrow", system-ui, sans-serif';
export const INK = "#ECECEF", MUTED = "#9A9AA4", LINE = "#2E2E36", BG = "#0D0D10", PANEL = "#17171C";

// A rectangle with the top-left and bottom-right corners cut off (the Console Night shape).
export function notch(g, x, y, w, h, c) {
  c = Math.min(c, w / 3, h / 3);
  g.beginPath();
  g.moveTo(x + c, y); g.lineTo(x + w, y); g.lineTo(x + w, y + h - c);
  g.lineTo(x + w - c, y + h); g.lineTo(x, y + h); g.lineTo(x, y + c); g.closePath();
}

// How many players sit on each edge for 5–9 players on a wide screen: [bottom, top, left, right].
// On a tall screen the long edges are the sides, so the counts move round.
const EDGES = { 5: [2, 2, 0, 1], 6: [2, 2, 1, 1], 7: [3, 2, 1, 1], 8: [3, 3, 1, 1], 9: [4, 3, 1, 1] };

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
  isBot(s) { return this.e.bots.has(s); }
  // Per-seat scratch space for computer players.
  ai(s) { this._ai = this._ai || {}; return this._ai[s] || (this._ai[s] = { t: 0 }); }
  tap(s, b = 0, x, y) { this.e.botTap(s, b, x, y); }
  hold(s, b = 0, on = true) { on ? this.e.botDown(s, b) : this.e.botUp(s, b); }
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
    this.bots = new Set();
    this.onResize = () => this.resize();
    this.onDown = (ev) => this.down(ev);
    this.onUp = (ev) => this.up(ev);
    this.onMove = (ev) => this.move(ev);
  }

  // bots: seat numbers played by the computer
  start(def, n, onDone, bots = []) {
    this.def = def; this.n = n; this.onDone = onDone;
    this.bots = new Set(bots.filter((s) => s < n));
    this.botTimers = [];
    this.cv.hidden = false;
    try { navigator.wakeLock && navigator.wakeLock.request("screen").then((l) => (this.wake = l)).catch(() => {}); } catch {}
    this.held = Array.from({ length: n }, () => [false, false]);
    this.flash = Array.from({ length: n }, () => [0, 0]);   // brief glow after each press, so every tap shows
    this.resize();
    window.addEventListener("resize", this.onResize);
    this.cv.addEventListener("pointerdown", this.onDown);
    this.cv.addEventListener("pointermove", this.onMove);
    window.addEventListener("pointerup", this.onUp);
    window.addEventListener("pointercancel", this.onUp);
    this.game = new def.Game(this);
    this.game.init();
    if (this.game.botReady) this.bots.forEach((s) => this.game.botReady(s));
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
    this.cv.removeEventListener("pointermove", this.onMove);
    window.removeEventListener("pointerup", this.onUp);
    window.removeEventListener("pointercancel", this.onUp);
    this.pointers.clear();
    this.cv.hidden = true;
    try { this.wake && this.wake.release(); } catch {}
    this.wake = null;
  }

  /* ---------- Layout ---------- */
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = (this.w = window.innerWidth), h = (this.h = window.innerHeight);
    this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr);
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.u = Math.min(w, h);
    this.pad = 14;
    const n = this.n, zones = [];
    let free = { x: 0, y: 0, w, h };
    if (n === 2) {
      zones.push({ x: 0, y: h / 2, w, h: h / 2, rot: 0, align: "C" }, { x: 0, y: 0, w, h: h / 2, rot: 180, align: "C" });
    } else if (n <= 4) {
      zones.push(
        { x: 0, y: h / 2, w: w / 2, h: h / 2, rot: 0, align: "L" },        // bottom-left
        { x: w / 2, y: 0, w: w / 2, h: h / 2, rot: 180, align: "L" },      // top-right
        { x: 0, y: 0, w: w / 2, h: h / 2, rot: 180, align: "R" },          // top-left
        { x: w / 2, y: h / 2, w: w / 2, h: h / 2, rot: 0, align: "R" });   // bottom-right
      zones.length = n;
    } else {
      let [b, t, l, r] = EDGES[n];
      if (h > w) [b, t, l, r] = [l, r, b, t];
      const D = clamp(this.u * 0.27, 96, 180);
      const top = t ? D : 0, bot = b ? D : 0, left = l ? D : 0, right = r ? D : 0;
      for (let i = 0; i < b; i++) zones.push({ x: (w / b) * i, y: h - D, w: w / b, h: D, rot: 0, align: "C" });
      const sideH = h - top - bot;
      for (let i = r - 1; i >= 0; i--) zones.push({ x: w - D, y: top + (sideH / r) * i, w: D, h: sideH / r, rot: 270, align: "C" });
      for (let i = t - 1; i >= 0; i--) zones.push({ x: (w / t) * i, y: 0, w: w / t, h: D, rot: 180, align: "C" });
      for (let i = 0; i < l; i++) zones.push({ x: 0, y: top + (sideH / l) * i, w: D, h: sideH / l, rot: 90, align: "C" });
      free = { x: left, y: top, w: w - left - right, h: h - top - bot };
    }
    this.free = free;
    this.cx = free.x + free.w / 2; this.cy = free.y + free.h / 2;
    this.seat = zones.map((z) => ({ ...z, lw: z.rot % 180 ? z.h : z.w, ld: z.rot % 180 ? z.w : z.h }));
    const minLd = Math.min(...this.seat.map((z) => z.ld)), minLw = Math.min(...this.seat.map((z) => z.lw));
    this.BH = Math.min(clamp(this.u * 0.19, 62, 104), n > 4 ? minLd * 0.42 : 999);
    this.R = this.BH / 2;                         // kept for games that size things off the button
    this.compact = n > 4;
    const labelRoom = this.compact ? 34 : 58;
    this.ar = n <= 4
      ? Math.max(60, Math.min(this.u * 0.4, (h - 2 * (this.BH + this.pad * 2 + labelRoom)) / 2))
      : Math.max(50, Math.min(free.w, free.h) / 2 - 10);
    this.spread = Math.min(1, Math.sqrt(4 / Math.max(4, n)));  // shrink things placed around the arena when it's crowded
    this.seat.forEach((st, s) => {
      const r = this.buttonRect(s, 0, true);
      const [hx, hy] = this.toScreen(s, r.x + r.w / 2, r.y + r.h / 2);
      st.hx = hx; st.hy = hy;
      if (n === 2) st.angle = st.rot ? -Math.PI / 2 : Math.PI / 2;
      else if (n <= 4) st.angle = { "0L": 0.75, "0R": 0.25, "180L": -0.25, "180R": -0.75 }[st.rot + st.align] * Math.PI;
      else { const [zx, zy] = this.toScreen(s, st.lw / 2, st.ld / 2); st.angle = Math.atan2(zy - this.cy, zx - this.cx); }
    });
    // Seats in clockwise order around the table (on screen, clockwise is increasing angle).
    this.ring = [...this.seat.keys()].sort((a, b) => norm(this.seat[a].angle) - norm(this.seat[b].angle));
    if (this.game && this.game.resize) this.game.resize();
  }

  // Seat space (x along the player's edge, y down towards the player) <-> screen space.
  toScreen(s, x, y) {
    const z = this.seat[s];
    switch (z.rot) {
      case 0: return [z.x + x, z.y + y];
      case 180: return [z.x + z.w - x, z.y + z.h - y];
      case 90: return [z.x + z.w - y, z.y + x];
      default: return [z.x + y, z.y + z.h - x];
    }
  }
  toLocal(s, px, py) {
    const z = this.seat[s], dx = px - z.x, dy = py - z.y;
    switch (z.rot) {
      case 0: return [dx, dy];
      case 180: return [z.w - dx, z.h - dy];
      case 90: return [dy, z.w - dx];
      default: return [z.h - dy, dx];
    }
  }
  // Set the canvas up so drawing happens in a seat's own space.
  applySeat(g, s) {
    const z = this.seat[s];
    if (z.rot === 0) g.translate(z.x, z.y);
    else if (z.rot === 180) { g.translate(z.x + z.w, z.y + z.h); g.rotate(Math.PI); }
    else if (z.rot === 90) { g.translate(z.x + z.w, z.y); g.rotate(Math.PI / 2); }
    else { g.translate(z.x, z.y + z.h); g.rotate(-Math.PI / 2); }
  }
  // Screen direction of "up" (away from the player, towards the middle) for a seat.
  upVec(s) { return { 0: [0, -1], 180: [0, 1], 90: [1, 0], 270: [-1, 0] }[this.seat[s].rot]; }

  // Button rectangle in seat space.
  buttonRect(s, b, single) {
    const z = this.seat[s], pad = this.pad, H = this.BH, y = z.ld - pad - H;
    if (single || this.def.Game.buttons !== 2) {
      const W = Math.min(z.lw - 2 * pad, 176);
      const x = z.align === "L" ? pad : z.align === "R" ? z.lw - pad - W : (z.lw - W) / 2;
      return { x, y, w: W, h: H };
    }
    const gap = 10, W = Math.min((z.lw - 2 * pad - gap) / 2, 120);
    const x0 = z.align === "L" ? pad : z.align === "R" ? z.lw - pad - 2 * W - gap : z.lw / 2 - gap / 2 - W;
    return { x: x0 + b * (W + gap), y, w: W, h: H };
  }
  buttonPos(s, b) { const r = this.buttonRect(s, b); return [r.x + r.w / 2, r.y + r.h / 2, r.h / 2]; }

  regionOf(px, py) {
    if (this.n <= 4) {
      if (this.n === 2) return py > this.h / 2 ? 0 : 1;
      const left = px < this.w / 2, bottom = py > this.h / 2;
      const s = bottom ? (left ? 0 : 3) : (left ? 2 : 1);
      return s < this.n ? s : -1;
    }
    let best = -1, bd = 40;
    this.seat.forEach((z, s) => {
      const dx = Math.max(z.x - px, 0, px - (z.x + z.w)), dy = Math.max(z.y - py, 0, py - (z.y + z.h));
      const d = Math.hypot(dx, dy);
      if (d < bd || (d === 0 && bd > 0)) { bd = d; best = s; }
    });
    return best;
  }

  pauseRect() {
    if (this.n <= 4) return { x: 0, y: this.h / 2 - 26, w: 40, h: 52 };
    return { x: this.free.x + 4, y: this.free.y + 4, w: 40, h: 46 };
  }

  /* ---------- Input ---------- */
  down(ev) {
    ev.preventDefault();
    const px = ev.clientX, py = ev.clientY, pr = this.pauseRect();
    if (px >= pr.x && px < pr.x + pr.w && py > pr.y && py < pr.y + pr.h && this.phase !== "done") { this.togglePause(); return; }
    if (this.paused) return;
    if (this.phase === "done" && this.clock > 1.2) { this.close(); return; }
    // Games like Pool take touches anywhere on the screen (screen coordinates).
    if (this.def.Game.raw) {
      this.pointers.set(ev.pointerId, { raw: true });
      if (this.phase === "play") this.game.touch("down", px, py, ev.pointerId);
      return;
    }
    const s = this.regionOf(px, py);
    if (s < 0 || this.bots.has(s)) return;
    const [sx, sy] = this.toLocal(s, px, py);
    // With two buttons, everything left of the gap between them is the first button and
    // everything right of it is the second (the buttons don't always sit in the middle).
    let b = 0;
    if (this.def.Game.buttons === 2) {
      const r0 = this.buttonRect(s, 0), r1 = this.buttonRect(s, 1);
      b = sx >= (r0.x + r0.w + r1.x) / 2 ? 1 : 0;
    }
    this.pointers.set(ev.pointerId, { s, b });
    this.held[s][b] = true; this.flash[s][b] = 1;
    if (this.phase === "play" && !this.game.out[s]) this.game.press(s, b, sx, sy);
  }

  move(ev) {
    const p = this.pointers.get(ev.pointerId);
    if (p && p.raw && this.phase === "play") this.game.touch("move", ev.clientX, ev.clientY, ev.pointerId);
  }

  up(ev) {
    const p = this.pointers.get(ev.pointerId);
    if (!p) return;
    this.pointers.delete(ev.pointerId);
    if (p.raw) { if (this.phase === "play") this.game.touch("up", ev.clientX, ev.clientY, ev.pointerId); return; }
    const still = [...this.pointers.values()].some((q) => q.s === p.s && q.b === p.b);
    if (!still) this.held[p.s][p.b] = false;
    if (this.phase === "play" && !this.game.out[p.s] && !still) this.game.release(p.s, p.b);
  }

  // Computer players use these instead of touches.
  botDown(s, b = 0, x, y) {
    if (this.held[s][b]) return;
    this.held[s][b] = true; this.flash[s][b] = 1;
    if (this.phase === "play" && !this.game.out[s]) this.game.press(s, b, x, y);
  }
  botUp(s, b = 0) {
    if (!this.held[s][b]) return;
    this.held[s][b] = false;
    if (this.phase === "play" && !this.game.out[s]) this.game.release(s, b);
  }
  botTap(s, b = 0, x, y) { this.held[s][b] = false; this.botDown(s, b, x, y); this.botTimers.push({ s, b, t: 0.07 }); }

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
      }
      this.flash.forEach((f) => { f[0] = Math.max(0, f[0] - dt * 5); f[1] = Math.max(0, f[1] - dt * 5); });
      if (this.phase === "play") {
        this.botTimers = this.botTimers.filter((k) => { k.t -= dt; if (k.t <= 0) { this.botUp(k.s, k.b); return false; } return true; });
        if (this.game.bot) this.bots.forEach((s) => { if (!this.game.out[s] && this.phase === "play") this.game.bot(s, dt); });
        if (this.phase === "play") this.game.update(dt);
      } else if (this.phase === "done" && this.clock > 4) {
        this.close(); return;
      }
    }
    this.render();
    this.raf = requestAnimationFrame(this.loop);
  }

  /* ---------- Drawing ---------- */
  render() {
    const g = this.g, w = this.w, h = this.h;
    g.fillStyle = BG; g.fillRect(0, 0, w, h);
    // Player zones, with a stripe in the player's colour on the edge facing the middle
    for (let s = 0; s < this.n; s++) {
      const z = this.seat[s];
      g.save(); this.applySeat(g, s);
      g.fillStyle = PANEL; g.fillRect(1, 1, z.lw - 2, z.ld - 2);
      g.fillStyle = this.game.out[s] ? LINE : COLORS[s]; g.fillRect(1, 1, z.lw - 2, 3);
      g.restore();
    }

    this.game.draw(g);
    for (let s = 0; s < this.n; s++) this.drawSeat(g, s);

    const pr = this.pauseRect();
    notch(g, pr.x, pr.y, pr.w - 6, pr.h, 6); g.fillStyle = "#24242B"; g.fill();
    const my = pr.y + pr.h / 2;
    g.fillStyle = MUTED; g.fillRect(pr.x + 11, my - 9, 4, 18); g.fillRect(pr.x + 19, my - 9, 4, 18);

    if (this.phase === "count") {
      const k = Math.max(1, 3 - Math.floor(this.clock / 0.8));
      this.banner(g, String(k), this.def.title.toUpperCase());
    } else if (this.phase === "play" && this.clock < 0.6) {
      this.banner(g, "GO", "");
    } else if (this.phase === "done") {
      const ws = this.result.winners;
      const head = ws.length === 0 ? "NO WINNER" : ws.length === this.n ? "DRAW" : ws.length === 1 ? NAMES[ws[0]].toUpperCase() + " WINS" : ws.length > 3 ? ws.length + " PLAYERS TIE" : ws.map((s) => NAMES[s]).join(" + ").toUpperCase();
      this.banner(g, head, this.result.note || "", ws.length === 1 ? COLORS[ws[0]] : INK, this.clock > 1.2 ? "TAP TO CONTINUE" : "");
    }
    if (this.paused) { g.fillStyle = "rgba(13,13,16,0.88)"; g.fillRect(0, 0, w, h); }
  }

  drawSeat(g, s) {
    const G = this.game, col = COLORS[s], z = this.seat[s], bot = this.bots.has(s);
    g.save(); this.applySeat(g, s);
    const nb = this.def.Game.buttons;
    for (let b = 0; b < nb; b++) {
      const f = this.flash[s][b], r = this.buttonRect(s, b), on = (this.held[s][b] || f > 0.4) && !G.out[s];
      const live = this.phase !== "play" || !G.active || G.active(s, b);
      notch(g, r.x, r.y, r.w, r.h, 12);
      if (G.out[s]) { g.fillStyle = "#1C1C21"; g.fill(); }
      else if (on) { g.fillStyle = "#0D0D10"; g.fill(); g.lineWidth = 3; g.strokeStyle = col; g.stroke(); }
      else if (!live) { g.fillStyle = "#24242B"; g.fill(); g.lineWidth = 2; g.strokeStyle = col; g.globalAlpha = 0.5; g.stroke(); g.globalAlpha = 1; }
      else { g.fillStyle = col; g.fill(); }
      if (f > 0 && !G.out[s]) { const k = (1 - f) * 10; notch(g, r.x - k, r.y - k, r.w + 2 * k, r.h + 2 * k, 12 + k); g.lineWidth = 3; g.strokeStyle = col; g.globalAlpha = f; g.stroke(); g.globalAlpha = 1; }
      const lab = G.out[s] ? "OUT" : G.label(s, b);
      const size = Math.min(r.h * 0.34, (r.w - 16) / Math.max(2.2, lab.length * 0.72));
      this.text(g, lab, r.x + r.w / 2, r.y + r.h / 2 + (bot ? -5 : 1), { size, color: G.out[s] ? MUTED : on ? col : !live ? MUTED : "#0D0D10", spacing: 2 });
      if (bot && !G.out[s]) this.text(g, "CPU", r.x + r.w / 2, r.y + r.h - 12, { size: 10, color: on || !live ? MUTED : "rgba(13,13,16,0.6)", spacing: 2 });
    }
    // Name, score and status above the buttons
    const r0 = this.buttonRect(s, 0);
    const align = z.align === "L" ? "left" : z.align === "R" ? "right" : "center";
    const tx = z.align === "L" ? this.pad : z.align === "R" ? z.lw - this.pad : z.lw / 2;
    const name = "P" + (s + 1) + " · " + NAMES[s].toUpperCase() + (bot ? " · CPU" : "");
    let y = nb ? r0.y - 12 : r0.y + r0.h - 2;
    if (this.compact) {
      this.text(g, name + (G.score ? "   " + G.score[s] : ""), tx, y - 4, { size: 12, color: G.out[s] ? MUTED : col, align, spacing: 1 });
      if (G.status[s]) this.text(g, G.status[s], tx, y - 22, { size: Math.min(13, (z.lw - this.pad * 2) / (G.status[s].length * 0.6)), color: INK, align });
    } else {
      if (G.score) { this.text(g, String(G.score[s]), tx, y - 14, { size: 30, color: INK, align }); y -= 36; }
      this.text(g, name, tx, y - 6, { size: 12, color: G.out[s] ? MUTED : col, align, spacing: 2 });
      if (G.status[s]) this.text(g, G.status[s], tx, y - 28, { size: Math.min(16, (z.lw - this.pad * 2) / (G.status[s].length * 0.68)), color: INK, align, spacing: 1 });
    }
    g.restore();
  }

  // A centred card, drawn once for the bottom players and once turned round for the top players.
  banner(g, big, small, color, foot) {
    const W = Math.min(this.free.w - 40, 440);
    const size = clamp((W - 40) / Math.max(2, big.length * 0.62), 20, 64);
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
  // the middle for the top players. fn draws as if for the bottom players.
  both(g, fn) {
    for (const rot of [false, true]) {
      g.save();
      if (rot) { g.translate(2 * this.cx, 2 * this.cy); g.rotate(Math.PI); }
      fn(rot);
      g.restore();
    }
  }

  // Draws text centred on (x, y) (screen coords) turned to face seat s.
  seatText(g, s, str, x, y, o) {
    g.save();
    g.translate(x, y); g.rotate({ 0: 0, 180: Math.PI, 90: Math.PI / 2, 270: -Math.PI / 2 }[this.seat[s].rot]); g.translate(-x, -y);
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

function norm(a) { return (a + Math.PI * 4) % (Math.PI * 2); }
