import { Mini, COLORS, INK, MUTED, LINE, rand, randi, pick, clamp, dist, sfx, buzz } from "./engine.js?v=202611291325";
import { fish, critter, shade } from "./sprites.js?v=202611291325";

const CLR = { RED: "#FF5A4E", BLUE: "#4D8DFF", YELLOW: "#FFC93C", GREEN: "#3DDC84", PINK: "#FF7AC6" };
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;

/* ---------------- Quick Draw ---------------- */
class QuickDraw extends Mini {
  static labels = ["DRAW"];
  init() { this.state = "wait"; this.t = rand(1.8, 4.2); this.fakes = randi(0, 2); this.sign = ""; this.col = INK; }
  update(dt) {
    this.t -= dt;
    if (this.state === "wait" && this.t <= 0) {
      if (this.fakes > 0) {
        this.fakes--; this.state = "fake"; this.t = 0.9;
        this.sign = pick(["GOAT", "GOLF", "NO", "GO", "GO"]);
        this.col = this.sign === "GO" ? CLR.RED : INK;
      } else {
        this.state = "go"; this.sign = "GO"; this.col = CLR.GREEN; this.goAt = this.e.clock; sfx("go");
      }
    } else if (this.state === "fake" && this.t <= 0) {
      this.state = "wait"; this.sign = ""; this.t = rand(0.8, 2.6);
    }
  }
  press(s) {
    if (this.state === "go") this.end([s], Math.round((this.e.clock - this.goAt) * 1000) + " ms");
    else { this.knockOut(s); if (!this.e.result) this.status[s] = "TOO EARLY"; }
  }
  bot(s, dt) {
    const a = this.ai(s);
    if (this.state === "go") { if (a.react == null) a.react = rand(0.26, 0.55); a.react -= dt; if (a.react <= 0) this.tap(s); }
    else if (this.state === "fake" && this.sign === "GO" && a.fooled == null) { a.fooled = Math.random() < 0.12; if (a.fooled) this.tap(s); }
    else if (this.state === "wait") a.fooled = null;
  }
  draw(g) {
    const e = this.e, go = this.state === "go";
    g.beginPath(); g.arc(e.cx, e.cy, e.ar * 0.78, 0, Math.PI * 2);
    g.fillStyle = go ? "#123A24" : "#1C1C21"; g.fill();
    g.lineWidth = 6; g.strokeStyle = go ? CLR.GREEN : LINE; g.stroke();
    // a ring of bullet-hole dots, like a target
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.beginPath(); g.arc(e.cx + Math.cos(a) * e.ar * 0.68, e.cy + Math.sin(a) * e.ar * 0.68, 3, 0, 7); g.fillStyle = go ? "#3DDC84" : "#2E2E36"; g.fill(); }
    e.both(g, () => {
      if (this.sign) e.text(g, this.sign, e.cx, e.cy + e.ar * 0.3, { size: e.ar * 0.42, color: this.col });
      else e.text(g, "WAIT FOR THE GREEN GO", e.cx, e.cy + e.ar * 0.3, { size: 14, color: MUTED, spacing: 2 });
    });
  }
}

/* ---------------- Colour Clash ---------------- */
class ColourClash extends Mini {
  static labels = ["MATCH"];
  init() { this.score = Array(this.n).fill(0); this.word = null; this.t = 0.8; this.left = 35; }
  next() {
    const names = Object.keys(CLR);
    const w = pick(names), match = Math.random() < 0.38;
    const c = match ? w : pick(names.filter((x) => x !== w));
    this.word = { text: w, color: CLR[c], match, claimed: false, tapped: new Set() };
    this.t = Math.max(0.75, 1.3 - this.e.clock * 0.01);
  }
  active(s) { return !!this.word && !this.word.tapped.has(s); }
  update(dt) {
    this.left -= dt; this.t -= dt;
    if (this.left <= 0) return this.endByScore();
    if (this.t <= 0) { if (this.word) { this.word = null; this.t = 0.25; } else this.next(); }
  }
  press(s) {
    const w = this.word;
    if (!w || w.tapped.has(s)) return;
    w.tapped.add(s);
    if (w.match && !w.claimed) { w.claimed = true; this.score[s]++; sfx("blip"); this.status[s] = "+1"; }
    else if (!w.match) { this.score[s]--; sfx("hit"); this.status[s] = "−1"; }
    else this.status[s] = "TOO SLOW";
    if (this.score[s] >= 5) this.end([s]);
  }
  bot(s, dt) {
    const a = this.ai(s), w = this.word;
    if (!w) return;
    if (a.word !== w) { a.word = w; a.go = w.match ? (Math.random() < 0.85 ? rand(0.35, 0.85) : null) : (Math.random() < 0.06 ? rand(0.3, 0.6) : null); }
    if (a.go != null) { a.go -= dt; if (a.go <= 0) { a.go = null; this.tap(s); } }
  }
  draw(g) {
    const e = this.e;
    e.both(g, () => {
      if (this.word) e.text(g, this.word.text, e.cx, e.cy + e.ar * 0.3, { size: Math.min(e.ar * 0.34, e.free.w / 6), color: this.word.color, spacing: 2 });
      e.text(g, "Tap when the word matches its colour · first to 5", e.cx, e.cy + e.ar * 0.62, { size: 12, color: MUTED, weight: 500 });
    });
  }
}

/* ---------------- Stop the Clock ---------------- */
class StopClock extends Mini {
  static labels = ["STOP"];
  init() { this.target = pick([7, 8, 10, 12]); this.time = Array(this.n).fill(null); this.el = 0; }
  active(s) { return this.time[s] === null; }
  update(dt) {
    this.el += dt;
    if (this.el > this.target + 6 || this.time.every((t) => t !== null)) this.finishUp();
  }
  press(s) { if (this.time[s] !== null) return; this.time[s] = this.el; this.status[s] = "LOCKED"; sfx("blip"); }
  bot(s) { const a = this.ai(s); if (a.at == null) a.at = this.target + gauss() * 0.45; if (this.el >= a.at) this.tap(s); }
  finishUp() {
    let best = Infinity;
    this.seats.forEach((s) => {
      const t = this.time[s];
      this.status[s] = t === null ? "NO STOP" : t.toFixed(2) + "s";
      if (t !== null) best = Math.min(best, Math.abs(t - this.target));
    });
    this.end(this.seats.filter((s) => this.time[s] !== null && Math.abs(this.time[s] - this.target) === best), "Target was " + this.target.toFixed(2) + "s");
  }
  draw(g) {
    const e = this.e, shown = this.el < 3 ? this.el.toFixed(2) : "?.??";
    // stopwatch
    g.beginPath(); g.arc(e.cx, e.cy, e.ar * 0.82, 0, Math.PI * 2); g.fillStyle = "#1C1C21"; g.fill(); g.lineWidth = 5; g.strokeStyle = LINE; g.stroke();
    if (this.el < 3) { const a = -Math.PI / 2 + (this.el / this.target) * Math.PI * 2; g.strokeStyle = "#FFC93C"; g.lineWidth = 6; g.beginPath(); g.arc(e.cx, e.cy, e.ar * 0.82, -Math.PI / 2, a); g.stroke(); }
    e.both(g, () => {
      e.text(g, "STOP AT " + this.target.toFixed(2), e.cx, e.cy + e.ar * 0.1, { size: 16, color: MUTED, spacing: 2 });
      e.text(g, shown, e.cx, e.cy + e.ar * 0.42, { size: e.ar * 0.36, color: this.el < 3 ? INK : "#FFC93C" });
    });
  }
}

/* ---------------- Odd One Out ---------------- */
const SHAPES = ["circle", "square", "triangle", "diamond", "star"];
function shape(g, kind, x, y, r, color, rot) {
  g.save(); g.translate(x, y); g.rotate(rot || 0); g.fillStyle = color; g.beginPath();
  if (kind === "circle") g.arc(0, 0, r, 0, Math.PI * 2);
  else if (kind === "square") g.rect(-r * 0.85, -r * 0.85, r * 1.7, r * 1.7);
  else if (kind === "triangle") { g.moveTo(0, -r); g.lineTo(r * 0.95, r * 0.75); g.lineTo(-r * 0.95, r * 0.75); g.closePath(); }
  else if (kind === "star") { for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, d = i % 2 ? r * 0.45 : r; g.lineTo(Math.cos(a) * d, Math.sin(a) * d); } g.closePath(); }
  else { g.moveTo(0, -r); g.lineTo(r, 0); g.lineTo(0, r); g.lineTo(-r, 0); g.closePath(); }
  g.fill();
  g.fillStyle = "rgba(255,255,255,0.22)"; g.beginPath(); g.arc(-r * 0.25, -r * 0.3, r * 0.22, 0, 7); g.fill();
  g.restore();
}
class OddOneOut extends Mini {
  static buttons = 0;
  init() { this.score = Array(this.n).fill(0); this.frozen = Array(this.n).fill(0); this.round = 0; this.newRound(); }
  newRound() {
    this.round++;
    const kind = pick(SHAPES), hue = randi(0, 359), diff = Math.max(10, 34 - this.round * 4);
    const oddRot = (kind === "triangle" || kind === "star") && Math.random() < 0.4;
    this.cells = { kind, base: `hsl(${hue} 75% 58%)`, odd: oddRot ? `hsl(${hue} 75% 58%)` : `hsl(${(hue + diff) % 360} 75% 58%)`, oddRot };
    this.odd = randi(0, 8); this.wait = 0;
  }
  grid(s) {
    const e = this.e, z = e.seat[s];
    const top = 12, bottom = z.ld - e.pad - 70;
    const size = Math.max(60, Math.min(z.lw - 24, bottom - top, 260));
    return { x: (z.lw - size) / 2, y: top + Math.max(0, bottom - top - size) / 2, size };
  }
  update(dt) {
    this.seats.forEach((s) => { if (this.frozen[s] > 0) { this.frozen[s] -= dt; if (this.frozen[s] <= 0) this.status[s] = ""; } });
    if (this.wait > 0) { this.wait -= dt; if (this.wait <= 0) this.newRound(); }
  }
  press(s, b, x, y) {
    if (this.wait > 0 || this.frozen[s] > 0) return;
    const gr = this.grid(s), c = gr.size / 3;
    const col = Math.floor((x - gr.x) / c), row = Math.floor((y - gr.y) / c);
    if (col < 0 || col > 2 || row < 0 || row > 2) return;
    if (row * 3 + col === this.odd) {
      this.score[s]++; sfx("blip"); this.status[s] = "GOT IT";
      if (this.score[s] >= 3) return this.end([s]);
      this.wait = 0.7; this.winner = s;
    } else { this.frozen[s] = 1; this.status[s] = "FROZEN"; sfx("hit"); }
  }
  bot(s, dt) {
    const a = this.ai(s);
    if (this.wait > 0 || this.frozen[s] > 0) { a.t = null; return; }
    if (a.t == null || a.round !== this.round) { a.round = this.round; a.t = rand(1.1, 2.8); }
    a.t -= dt;
    if (a.t <= 0) {
      a.t = null;
      const i = Math.random() < 0.8 ? this.odd : randi(0, 8), gr = this.grid(s), c = gr.size / 3;
      this.press(s, 0, gr.x + (i % 3) * c + c / 2, gr.y + Math.floor(i / 3) * c + c / 2);
    }
  }
  draw(g) {
    const e = this.e;
    this.seats.forEach((s) => {
      g.save(); e.applySeat(g, s);
      const gr = this.grid(s), c = gr.size / 3;
      g.globalAlpha = this.frozen[s] > 0 ? 0.3 : 1;
      for (let i = 0; i < 9; i++) {
        const x = gr.x + (i % 3) * c + c / 2, y = gr.y + Math.floor(i / 3) * c + c / 2, isOdd = i === this.odd;
        g.fillStyle = "#24242B"; g.fillRect(x - c / 2 + 3, y - c / 2 + 3, c - 6, c - 6);
        if (this.wait > 0 && isOdd) { g.strokeStyle = COLORS[this.winner]; g.lineWidth = 4; g.strokeRect(x - c / 2 + 3, y - c / 2 + 3, c - 6, c - 6); }
        shape(g, this.cells.kind, x, y, c * 0.3, isOdd ? this.cells.odd : this.cells.base, isOdd && this.cells.oddRot ? Math.PI : 0);
      }
      g.restore();
    });
    e.both(g, () => e.text(g, "SPOT THE ODD ONE · FIRST TO 3", e.cx, e.cy + 14, { size: 12, color: MUTED, spacing: 2 }));
  }
}

/* ---------------- Fishing ---------------- */
// Wait for a bite, tap fast to hook it, then reel while the fish rests.
// Reeling while it pulls adds strain; three strains and the line snaps.
const CATCH = {
  minnow: { name: "MINNOW", val: 1, need: 4, pull: [0.3, 0.6], rest: [0.6, 1.0], r: 0.6, kind: "fish" },
  trout: { name: "TROUT", val: 2, need: 7, pull: [0.4, 0.9], rest: [0.55, 0.95], r: 0.85, kind: "fish" },
  salmon: { name: "SALMON", val: 3, need: 9, pull: [0.5, 1.1], rest: [0.5, 0.9], r: 1.0, kind: "fish" },
  golden: { name: "GOLDEN FISH", val: 5, need: 10, pull: [0.4, 1.0], rest: [0.35, 0.65], r: 0.9, kind: "gold" },
  shark: { name: "SHARK", val: 8, need: 14, pull: [0.6, 1.4], rest: [0.45, 0.8], r: 1.5, kind: "shark" },
  boot: { name: "OLD BOOT", val: -1, need: 3, pull: [0, 0], rest: [9, 9], r: 0.8, kind: "boot" },
};
const ODDS = ["minnow", "minnow", "minnow", "trout", "trout", "trout", "salmon", "salmon", "golden", "boot", "shark"];
class Fishing extends Mini {
  static labels = ["REEL"];
  init() {
    this.score = Array(this.n).fill(0); this.left = 45;
    this.f = this.seats.map(() => this.waitState());
    this.swim = Array.from({ length: 6 }, () => ({ a: rand(0, 6.28), rr: rand(0.3, 0.8), v: rand(0.3, 0.7) * (Math.random() < 0.5 ? -1 : 1), t: rand(0, 3) }));
  }
  waitState() { return { phase: "wait", t: rand(1.2, 4.2), nib: Math.random() < 0.45 }; }
  hook(s) { const e = this.e, a = e.seat[s].angle; return [e.cx + Math.cos(a) * e.ar * 0.62, e.cy + Math.sin(a) * e.ar * 0.62]; }
  label(s) {
    const f = this.f[s];
    if (f.phase === "bite") return "HOOK!";
    if (f.phase === "hooked") return f.pulling ? "WAIT" : "REEL";
    return f.phase === "wait" || f.phase === "nibble" ? "WAIT" : "…";
  }
  active(s) { const f = this.f[s]; return f.phase === "bite" || (f.phase === "hooked" && !f.pulling); }
  press(s) {
    const f = this.f[s];
    if (f.phase === "wait" || f.phase === "nibble") { f.phase = "wait"; f.t = rand(1.8, 3.5); this.status[s] = "TOO EARLY, IT SWAM OFF"; sfx("hit"); return; }
    if (f.phase === "bite") {
      const kind = pick(ODDS), c = CATCH[kind];
      Object.assign(f, { phase: "hooked", kind, prog: 0, strain: 0, pulling: false, t: rand(...c.rest), idle: 0 });
      this.status[s] = "HOOKED! REEL WHEN IT RESTS"; sfx("go"); buzz(40); return;
    }
    if (f.phase === "hooked") {
      f.idle = 0;
      if (f.pulling) { f.strain++; sfx("hit"); buzz(30); this.status[s] = "STRAIN " + f.strain + "/3";
        if (f.strain >= 3) { Object.assign(f, { phase: "lost", t: 1.2 }); this.status[s] = "SNAP! IT GOT AWAY"; sfx("pop"); } return; }
      f.prog++; sfx("blip");
      const c = CATCH[f.kind];
      if (f.prog >= c.need) { this.score[s] += c.val; Object.assign(f, { phase: "caught", t: 1.4 }); this.status[s] = c.name + " " + (c.val > 0 ? "+" : "") + c.val; sfx(c.val > 0 ? "win" : "hit"); }
    }
  }
  bot(s, dt) {
    const f = this.f[s], a = this.ai(s);
    if (f.phase === "bite") { if (a.react == null) a.react = Math.random() < 0.85 ? rand(0.22, 0.5) : 0.9; a.react -= dt; if (a.react <= 0) { a.react = null; this.tap(s); } return; }
    a.react = null;
    if (f.phase !== "hooked") return;
    a.t -= dt;
    if (a.t > 0) return;
    a.t = rand(0.12, 0.22);
    if (!f.pulling || Math.random() < 0.08) this.tap(s);
  }
  update(dt) {
    this.left -= dt;
    if (this.left <= 0) return this.endByScore();
    this.swim.forEach((w) => { w.a += w.v * dt; w.t += dt; });
    this.seats.forEach((s) => {
      const f = this.f[s];
      f.t -= dt;
      if (f.phase === "wait" && f.t <= 0) {
        if (f.nib) { f.phase = "nibble"; f.t = 0.4; f.nib = false; }
        else { f.phase = "bite"; f.t = 0.7; sfx("tick"); buzz(25); if (!/SNAP|TOO EARLY/.test(this.status[s])) this.status[s] = ""; }
      } else if (f.phase === "nibble" && f.t <= 0) { f.phase = "wait"; f.t = rand(0.5, 1.5); }
      else if (f.phase === "bite" && f.t <= 0) { Object.assign(f, this.waitState()); this.status[s] = "MISSED THE BITE"; }
      else if (f.phase === "hooked") {
        const c = CATCH[f.kind];
        f.idle += dt;
        if (f.idle > 6) { Object.assign(f, { phase: "lost", t: 1 }); this.status[s] = "IT SLIPPED OFF"; return; }
        if (f.t <= 0) { f.pulling = !f.pulling && c.pull[1] > 0; f.t = f.pulling ? rand(...c.pull) : rand(...c.rest); }
      } else if ((f.phase === "caught" || f.phase === "lost") && f.t <= 0) Object.assign(f, this.waitState());
    });
  }
  draw(g) {
    const e = this.e;
    g.beginPath(); g.arc(e.cx, e.cy, e.ar, 0, Math.PI * 2); g.fillStyle = "#0F2238"; g.fill();
    g.lineWidth = 8; g.strokeStyle = "#5A7A3A"; g.stroke();
    g.strokeStyle = "rgba(127,211,255,0.10)"; g.lineWidth = 2;
    for (let i = 1; i <= 3; i++) { g.beginPath(); g.arc(e.cx, e.cy, (e.clock * 18 + i * e.ar * 0.3) % e.ar, 0, 7); g.stroke(); }
    // lily pads
    [[0.2, 0.75], [2.4, 0.82], [4.1, 0.7]].forEach(([a, k]) => { const x = e.cx + Math.cos(a) * e.ar * k, y = e.cy + Math.sin(a) * e.ar * k; g.fillStyle = "#2F6B3A"; g.beginPath(); g.arc(x, y, e.ar * 0.07, 0.4, Math.PI * 2); g.lineTo(x, y); g.fill(); });
    g.globalAlpha = 0.35;
    this.swim.forEach((w) => fish(g, e.cx + Math.cos(w.a) * e.ar * w.rr, e.cy + Math.sin(w.a) * e.ar * w.rr, w.a + (w.v > 0 ? Math.PI / 2 : -Math.PI / 2), e.ar * 0.05, "fish", w.t));
    g.globalAlpha = 1;
    this.seats.forEach((s) => {
      const f = this.f[s], [hx, hy] = this.hook(s), st = e.seat[s], col = COLORS[s];
      const shakeX = f.phase === "hooked" && f.pulling ? rand(-3, 3) : 0, dip = f.phase === "bite" ? 5 : f.phase === "nibble" ? 2 * Math.sin(e.clock * 40) : Math.sin(e.clock * 3 + s) * 1.5;
      const bx = hx + shakeX, by = hy + dip;
      g.strokeStyle = f.phase === "hooked" && f.pulling ? "#FF5A4E" : "rgba(236,236,239,0.5)"; g.lineWidth = f.phase === "hooked" ? 2 : 1;
      g.beginPath(); g.moveTo(st.hx, st.hy); g.quadraticCurveTo((st.hx + bx) / 2, (st.hy + by) / 2 + (f.phase === "hooked" ? 0 : 20), bx, by); g.stroke();
      if (f.phase === "bite") { g.beginPath(); g.arc(bx, by, 16 + Math.sin(e.clock * 30) * 3, 0, 7); g.strokeStyle = "#FFC93C"; g.lineWidth = 3; g.stroke(); e.seatText(g, s, "!", bx, by - 26, { size: 26, color: "#FFC93C" }); }
      if (f.phase === "hooked" || f.phase === "caught") {
        const c = CATCH[f.kind], fa = e.seat[s].angle + Math.PI + Math.sin(e.clock * (f.pulling ? 20 : 5)) * 0.5;
        fish(g, bx - Math.cos(e.seat[s].angle) * 18, by - Math.sin(e.seat[s].angle) * 18, fa, e.ar * 0.07 * c.r, c.kind === "shark" ? "fish" : c.kind, e.clock * 2);
        if (c.kind === "shark") { g.fillStyle = "#7A8A99"; g.beginPath(); g.moveTo(bx - 4, by - 26); g.lineTo(bx + 8, by - 8); g.lineTo(bx - 12, by - 8); g.fill(); }
      }
      if (f.phase === "hooked") {
        const c = CATCH[f.kind], R = 24;
        g.beginPath(); g.arc(bx, by, R, 0, Math.PI * 2); g.strokeStyle = "#24242B"; g.lineWidth = 6; g.stroke();
        g.beginPath(); g.arc(bx, by, R, -Math.PI / 2, -Math.PI / 2 + (f.prog / c.need) * Math.PI * 2); g.strokeStyle = f.pulling ? "#FF5A4E" : "#3DDC84"; g.stroke();
        for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(bx - 10 + i * 10, by + R + 10, 3.5, 0, 7); g.fillStyle = i < f.strain ? "#FF5A4E" : "#3A3A44"; g.fill(); }
      }
      g.beginPath(); g.arc(bx, by, 7, 0, 7); g.fillStyle = "#FFFFFF"; g.fill();
      g.beginPath(); g.arc(bx, by, 7, Math.PI, 0); g.fillStyle = col; g.fill();
    });
    e.both(g, () => e.text(g, Math.ceil(this.left) + "s", e.cx, e.cy + 12, { size: 20, color: MUTED }));
  }
}

/* ---------------- Simon Says ---------------- */
const SIMON = [
  { text: "SIMON SAYS TAP", need: 1 }, { text: "TAP", need: 0 }, { text: "SIMON SAYS DON’T TAP", need: 0 },
  { text: "SIMON SAYS TAP TWICE", need: 2 }, { text: "TAP TWICE", need: 0 }, { text: "SIMON SAYS TAP", need: 1 },
  { text: "TAP NOW!", need: 0 }, { text: "SIMON SAYS TAP 3 TIMES", need: 3 },
];
class SimonSays extends Mini {
  static labels = ["TAP"];
  init() { this.score = Array(this.n).fill(0); this.cmds = Array.from({ length: 10 }, () => pick(SIMON)); this.i = -1; this.t = 0.6; this.taps = Array(this.n).fill(0); this.cmd = null; }
  active() { return !!this.cmd; }
  update(dt) {
    this.t -= dt;
    if (this.t > 0) return;
    if (this.cmd) {
      this.seats.forEach((s) => {
        const k = this.taps[s], need = this.cmd.need;
        const d = need === 0 ? (k > 0 ? -1 : 0) : k === need ? 1 : k > 0 ? -1 : 0;
        this.score[s] += d; this.status[s] = d > 0 ? "+1" : d < 0 ? "−1" : "";
      });
      this.cmd = null; this.t = 0.6;
    } else {
      this.i++;
      if (this.i >= this.cmds.length) return this.endByScore();
      this.cmd = this.cmds[this.i]; this.taps.fill(0); this.t = Math.max(1.3, 2 - this.i * 0.06); sfx("tick");
    }
  }
  press(s) { if (this.cmd) { this.taps[s]++; sfx("blip"); } }
  bot(s, dt) {
    const a = this.ai(s);
    if (!this.cmd) return;
    if (a.i !== this.i) {
      a.i = this.i;
      const right = this.cmd.need, n = Math.random() < 0.82 ? right : pick([0, 1, 2]);
      a.plan = Array.from({ length: n }, (_, k) => 0.35 + k * 0.2 + rand(0, 0.1)); a.el = 0;
    }
    a.el += dt;
    while (a.plan.length && a.el >= a.plan[0]) { a.plan.shift(); this.tap(s); }
  }
  draw(g) {
    const e = this.e;
    e.both(g, () => {
      e.text(g, `${Math.max(0, this.i + 1)} / ${this.cmds.length}`, e.cx, e.cy + e.ar * 0.05, { size: 14, color: MUTED, spacing: 2 });
      if (this.cmd) {
        const simon = this.cmd.text.startsWith("SIMON");
        e.text(g, this.cmd.text, e.cx, e.cy + e.ar * 0.35, { size: Math.min(e.ar * 0.2, (e.free.w - 30) / (this.cmd.text.length * 0.6)), color: simon ? "#FFC93C" : INK });
      }
    });
  }
}

/* ---------------- Jump Rope ---------------- */
// A rope sweeps round the middle. Tap to jump as it reaches you. Three lives.
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
class JumpRope extends Mini {
  static labels = ["JUMP"];
  init() {
    this.th = rand(0, 6.28); this.w = 1.7 * (Math.random() < 0.5 ? 1 : -1); this.flip = rand(5, 9);
    this.air = Array(this.n).fill(0); this.lives = Array(this.n).fill(3); this.score = this.lives; this.hurt = Array(this.n).fill(0);
    this.left = 60; this.warn = 0;
  }
  spot(s) { const e = this.e, a = e.seat[s].angle; return [e.cx + Math.cos(a) * e.ar * 0.72, e.cy + Math.sin(a) * e.ar * 0.72]; }
  active(s) { return this.air[s] <= 0; }
  press(s) { if (this.air[s] > 0) return; this.air[s] = 0.45; sfx("blip"); }
  bot(s, dt) {
    if (this.air[s] > 0) return;
    const a = this.ai(s);
    let d = angDiff(this.e.seat[s].angle, this.th) / this.w;
    if (d < 0) d += (Math.PI * 2) / Math.abs(this.w);
    if (a.lead == null) a.lead = Math.random() < 0.88 ? rand(0.08, 0.26) : rand(0.35, 0.5);
    if (d < a.lead) { a.lead = null; this.tap(s); }
  }
  update(dt) {
    this.left -= dt;
    if (this.left <= 0) return this.endByScore("Time’s up");
    const before = this.th;
    this.w += Math.sign(this.w) * dt * 0.06;
    this.th += this.w * dt;
    this.flip -= dt;
    if (this.flip < 0.8 && this.warn === 0) { this.warn = 1; sfx("tick"); }
    if (this.flip <= 0) { this.w = -this.w; this.flip = rand(4, 8); this.warn = 0; }
    this.air = this.air.map((t) => Math.max(0, t - dt)); this.hurt = this.hurt.map((t) => Math.max(0, t - dt));
    this.alive().forEach((s) => {
      const a = this.e.seat[s].angle;
      const crossed = Math.sign(angDiff(a, before)) !== Math.sign(angDiff(a, this.th)) && Math.abs(angDiff(a, this.th)) < 1;
      if (crossed && this.air[s] <= 0) {
        this.lives[s]--; this.hurt[s] = 0.6; this.status[s] = this.lives[s] > 0 ? "TRIPPED! " + this.lives[s] + " LEFT" : ""; sfx("hit"); buzz(80);
        if (this.lives[s] <= 0) this.knockOut(s);
      }
    });
  }
  draw(g) {
    const e = this.e;
    g.beginPath(); g.arc(e.cx, e.cy, e.ar * 0.98, 0, Math.PI * 2); g.fillStyle = "#1F1F26"; g.fill();
    g.beginPath(); g.arc(e.cx, e.cy, e.ar * 0.72, 0, Math.PI * 2); g.strokeStyle = "#2E2E36"; g.lineWidth = 2; g.setLineDash([4, 8]); g.stroke(); g.setLineDash([]);
    // the rope, with a faint trail behind it
    for (let i = 5; i >= 0; i--) {
      const a = this.th - Math.sign(this.w) * i * 0.05;
      g.strokeStyle = i ? `rgba(255,201,60,${0.12 - i * 0.02})` : "#FFC93C"; g.lineWidth = i ? 10 : 6; g.lineCap = "round";
      g.beginPath(); g.moveTo(e.cx, e.cy); g.quadraticCurveTo(e.cx + Math.cos(a - Math.sign(this.w) * 0.12) * e.ar * 0.5, e.cy + Math.sin(a - Math.sign(this.w) * 0.12) * e.ar * 0.5, e.cx + Math.cos(a) * e.ar * 0.97, e.cy + Math.sin(a) * e.ar * 0.97); g.stroke();
    }
    g.beginPath(); g.arc(e.cx, e.cy, e.ar * 0.08, 0, 7); g.fillStyle = "#8A6440"; g.fill();
    this.seats.forEach((s) => {
      if (this.out[s]) return;
      const [x, y] = this.spot(s), h = this.air[s] > 0 ? Math.sin((1 - this.air[s] / 0.45) * Math.PI) : 0, r = e.ar * 0.085 * Math.max(0.75, e.spread);
      g.beginPath(); g.ellipse(x, y + r * 0.9, r * (1 - h * 0.3), r * 0.35 * (1 - h * 0.3), 0, 0, 7); g.fillStyle = "rgba(0,0,0,0.4)"; g.fill();
      critter(g, x, y - h * r * 1.4, r * (1 + h * 0.25), this.hurt[s] > 0 ? "#6C6C76" : COLORS[s], s % 3, e.clock);
    });
    if (this.warn) e.both(g, () => e.text(g, "SWITCHING DIRECTION…", e.cx, e.cy + e.ar * 0.3, { size: 13, color: "#FFC93C", spacing: 2 }));
  }
}

/* ---------------- Crowd Count ---------------- */
class CrowdCount extends Mini {
  static buttons = 2;
  static labels = ["−", "+"];
  init() {
    this.count = randi(9, 28); this.show = 2.6; this.guess = Array(this.n).fill(15); this.left = 9;
    const e = this.e;
    this.critters = Array.from({ length: this.count }, () => {
      const a = rand(0, 6.28), r = Math.sqrt(Math.random()) * e.ar * 0.85;
      return { x: e.cx + Math.cos(a) * r, y: e.cy + Math.sin(a) * r, c: pick(["#FF7AC6", "#7FD3FF", "#FFC93C", "#3DDC84", "#FF9F43", "#A77BFF"]), k: randi(0, 2) };
    });
    this.score = this.guess;
  }
  active() { return this.show <= 0; }
  update(dt) {
    if (this.show > 0) { this.show -= dt; return; }
    this.left -= dt;
    if (this.left <= 0) {
      const best = Math.min(...this.seats.map((s) => Math.abs(this.guess[s] - this.count)));
      this.show = -99;
      this.end(this.seats.filter((s) => Math.abs(this.guess[s] - this.count) === best), "There were " + this.count);
    }
  }
  press(s, b) { if (this.show > 0) return; this.guess[s] = clamp(this.guess[s] + (b ? 1 : -1), 0, 60); sfx("blip"); }
  bot(s, dt) {
    const a = this.ai(s);
    if (this.show > 0) return;
    if (a.target == null) a.target = Math.max(1, this.count + randi(-4, 4));
    a.t -= dt;
    if (a.t <= 0 && this.guess[s] !== a.target) { a.t = rand(0.1, 0.25); this.tap(s, this.guess[s] < a.target ? 1 : 0); }
  }
  draw(g) {
    const e = this.e;
    g.beginPath(); g.arc(e.cx, e.cy, e.ar, 0, Math.PI * 2); g.fillStyle = "#1C1C21"; g.fill();
    if (this.show > 0 || this.e.phase === "done") this.critters.forEach((c) => critter(g, c.x, c.y, e.ar * 0.065, c.c, c.k, e.clock));
    else e.both(g, () => {
      e.text(g, "HOW MANY?", e.cx, e.cy + e.ar * 0.1, { size: 26, spacing: 2 });
      e.text(g, Math.ceil(this.left) + "s to guess", e.cx, e.cy + e.ar * 0.35, { size: 15, color: MUTED });
    });
  }
}

export const REFLEX = [
  { id: "quickdraw", title: "Quick Draw", cat: "Reflex", tag: "Tap on the green GO. Not on the fakes.", Game: QuickDraw,
    rules: ["Wait with your finger over your button.", "When a green GO appears, tap. First tap wins.", "Tap on a fake (a red GO, GOAT, GOLF…) and you’re out."] },
  { id: "colourclash", title: "Colour Clash", cat: "Reflex", tag: "Tap only when the word matches its colour.", Game: ColourClash,
    rules: ["Colour words flash up, like RED written in blue.", "Tap when the word and its colour match. First tap gets +1.", "Tap on a mismatch and you lose a point. First to 5 wins."] },
  { id: "stopclock", title: "Stop the Clock", cat: "Reflex", tag: "The timer vanishes after 3 seconds. Stop it on the target.", Game: StopClock,
    rules: ["A timer starts and disappears after 3 seconds.", "Tap once when you think it’s hit the target time.", "Closest wins."] },
  { id: "oddoneout", title: "Odd One Out", cat: "Reflex", tag: "Find the shape that’s slightly different.", Game: OddOneOut, max: 4,
    rules: ["Everyone gets the same grid of shapes in their corner.", "Tap the one that’s slightly different. Wrong taps freeze you for a second.", "First to 3 wins."] },
  { id: "fishing", title: "Fishing", cat: "Reflex", tag: "Hook it when it bites, then reel it in without snapping the line.", Game: Fishing,
    rules: ["Wait for a bite: your float dips and flashes yellow. Tap fast to hook it. Tap too early and it swims off.", "Reel (tap) while the ring is green and the fish is resting. While it pulls (red), stop.", "Reel during a pull three times and your line snaps. Minnows are 1, trout 2, salmon 3, golden fish 5, sharks 8, old boots −1. Most points in 45 seconds wins."] },
  { id: "simonsays", title: "Simon Says", cat: "Reflex", tag: "Only do it if Simon says so.", Game: SimonSays,
    rules: ["Ten instructions flash up, one at a time.", "Do exactly what it says, but only if it starts with SIMON SAYS.", "Right +1, wrong −1. Most points wins."] },
  { id: "jumprope", title: "Jump Rope", cat: "Reflex", tag: "A rope sweeps round. Jump it when it reaches you.", Game: JumpRope,
    rules: ["A rope sweeps round the middle, getting faster.", "Tap JUMP just before it reaches your player.", "Get caught 3 times and you’re out. Watch out, it sometimes switches direction. Last one jumping wins."] },
  { id: "crowdcount", title: "Crowd Count", cat: "Luck", tag: "A crowd flashes up for 2 seconds. How many?", Game: CrowdCount,
    rules: ["A crowd of little critters shows for about 2 seconds.", "Use − and + to set your guess.", "Closest guess wins."] },
];
