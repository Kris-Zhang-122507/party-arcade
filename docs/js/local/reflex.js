import { Mini, COLORS, INK, MUTED, LINE, rand, randi, pick, clamp, dist, sfx, buzz } from "./engine.js";

const CLR = { RED: "#FF5A4E", BLUE: "#4D8DFF", YELLOW: "#FFC93C", GREEN: "#3DDC84", PINK: "#FF7AC6" };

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
    if (this.state === "go") {
      this.end([s], Math.round((this.e.clock - this.goAt) * 1000) + " ms");
    } else {
      this.knockOut(s);
      if (!this.e.result) this.status[s] = "TOO EARLY";
    }
  }
  draw(g) {
    const e = this.e;
    g.beginPath(); g.arc(e.cx, e.cy, e.ar * 0.75, 0, Math.PI * 2);
    g.fillStyle = this.state === "go" ? "#123A24" : "#1C1C21"; g.fill();
    g.lineWidth = 4; g.strokeStyle = this.state === "go" ? CLR.GREEN : LINE; g.stroke();
    e.both(g, () => {
      if (this.sign) e.text(g, this.sign, e.cx, e.cy + e.ar * 0.28, { size: e.ar * 0.42, color: this.col });
      else e.text(g, "WAIT FOR GREEN GO", e.cx, e.cy + e.ar * 0.28, { size: 15, color: MUTED });
    });
  }
}

/* ---------------- Colour Clash ---------------- */
class ColourClash extends Mini {
  static labels = ["MATCH"];
  init() { this.score = Array(this.n).fill(0); this.word = null; this.t = 0.8; this.left = 45; }
  next() {
    const names = Object.keys(CLR);
    const w = pick(names);
    const match = Math.random() < 0.38;
    const c = match ? w : pick(names.filter((x) => x !== w));
    this.word = { text: w, color: CLR[c], match, claimed: false, tapped: new Set() };
    this.t = Math.max(0.75, 1.3 - this.e.clock * 0.01);
  }
  update(dt) {
    this.left -= dt; this.t -= dt;
    if (this.left <= 0) return this.endByScore();
    if (this.t <= 0) {
      if (this.word) { this.word = null; this.t = 0.25; } else this.next();
    }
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
  draw(g) {
    const e = this.e;
    e.both(g, () => {
      if (this.word) e.text(g, this.word.text, e.cx, e.cy + e.ar * 0.3, { size: e.ar * 0.34, color: this.word.color });
      e.text(g, "Tap when the word matches its colour · first to 5", e.cx, e.cy + e.ar * 0.62, { size: 12, color: MUTED, weight: 500 });
    });
  }
}

/* ---------------- Stop the Clock ---------------- */
class StopClock extends Mini {
  static labels = ["STOP"];
  init() { this.target = pick([7, 8, 10, 12]); this.time = Array(this.n).fill(null); this.el = 0; }
  update(dt) {
    this.el += dt;
    if (this.el > this.target + 6 || this.time.every((t) => t !== null)) this.finishUp();
  }
  press(s) {
    if (this.time[s] !== null) return;
    this.time[s] = this.el; this.status[s] = "LOCKED"; sfx("blip");
  }
  finishUp() {
    let best = Infinity;
    this.seats.forEach((s) => {
      const t = this.time[s];
      this.status[s] = t === null ? "NO STOP" : t.toFixed(2) + "s";
      if (t !== null) best = Math.min(best, Math.abs(t - this.target));
    });
    const ws = this.seats.filter((s) => this.time[s] !== null && Math.abs(this.time[s] - this.target) === best);
    this.end(ws, "Target was " + this.target.toFixed(2) + "s");
  }
  draw(g) {
    const e = this.e;
    const shown = this.el < 3 ? this.el.toFixed(2) : "?.??";
    e.both(g, () => {
      e.text(g, "STOP AT " + this.target.toFixed(2), e.cx, e.cy + e.ar * 0.1, { size: 18, color: MUTED });
      e.text(g, shown, e.cx, e.cy + e.ar * 0.42, { size: e.ar * 0.42, color: this.el < 3 ? INK : "#FFC93C" });
    });
  }
}

/* ---------------- Odd One Out ---------------- */
const SHAPES = ["circle", "square", "triangle", "diamond"];
function shape(g, kind, x, y, r, color, rot) {
  g.save(); g.translate(x, y); g.rotate(rot || 0); g.fillStyle = color; g.beginPath();
  if (kind === "circle") g.arc(0, 0, r, 0, Math.PI * 2);
  else if (kind === "square") g.rect(-r * 0.85, -r * 0.85, r * 1.7, r * 1.7);
  else if (kind === "triangle") { g.moveTo(0, -r); g.lineTo(r * 0.95, r * 0.75); g.lineTo(-r * 0.95, r * 0.75); g.closePath(); }
  else { g.moveTo(0, -r); g.lineTo(r, 0); g.lineTo(0, r); g.lineTo(-r, 0); g.closePath(); }
  g.fill(); g.restore();
}
class OddOneOut extends Mini {
  static buttons = 0;
  init() { this.score = Array(this.n).fill(0); this.frozen = Array(this.n).fill(0); this.round = 0; this.newRound(); }
  newRound() {
    this.round++;
    const kind = pick(SHAPES), hue = randi(0, 359);
    const diff = Math.max(10, 34 - this.round * 4);
    const oddRot = kind === "triangle" && Math.random() < 0.4;
    this.cells = { kind, base: `hsl(${hue} 75% 58%)`, odd: oddRot ? `hsl(${hue} 75% 58%)` : `hsl(${(hue + diff) % 360} 75% 58%)`, oddRot };
    this.odd = randi(0, 8); this.wait = 0;
  }
  grid(s) {
    const e = this.e, st = e.seat[s];
    const lo = st.side === "R" ? e.w / 2 : 0, hi = st.side === "L" ? e.w / 2 : e.w;
    const top = e.h / 2 + 12, bottom = e.h - e.pad - 2 * e.R - 34;
    const size = Math.min(hi - lo - 24, bottom - top, 260);
    return { x: (lo + hi) / 2 - size / 2, y: top + (bottom - top - size) / 2, size };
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
  draw(g) {
    const e = this.e;
    this.seats.forEach((s) => {
      g.save();
      if (e.layout[s].rot) { g.translate(e.w, e.h); g.rotate(Math.PI); }
      const gr = this.grid(s), c = gr.size / 3;
      g.globalAlpha = this.frozen[s] > 0 ? 0.3 : 1;
      for (let i = 0; i < 9; i++) {
        const x = gr.x + (i % 3) * c + c / 2, y = gr.y + Math.floor(i / 3) * c + c / 2;
        g.fillStyle = "#1C1C21"; g.fillRect(x - c / 2 + 3, y - c / 2 + 3, c - 6, c - 6);
        const isOdd = i === this.odd;
        if (this.wait > 0 && isOdd) { g.strokeStyle = COLORS[this.winner]; g.lineWidth = 4; g.strokeRect(x - c / 2 + 3, y - c / 2 + 3, c - 6, c - 6); }
        shape(g, this.cells.kind, x, y, c * 0.3, isOdd ? this.cells.odd : this.cells.base, isOdd && this.cells.oddRot ? Math.PI : 0);
      }
      g.restore();
    });
    e.both(g, () => e.text(g, "SPOT THE ODD ONE · FIRST TO 3", e.cx, e.cy + 14, { size: 13, color: MUTED }));
  }
}

/* ---------------- Fishing ---------------- */
class Fishing extends Mini {
  static labels = ["REEL"];
  init() { this.score = Array(this.n).fill(0); this.fish = []; this.left = 35; this.cool = Array(this.n).fill(0); this.spawn = 0; }
  hook(s) { const e = this.e, a = e.seat[s].angle; return [e.cx + Math.cos(a) * e.ar * 0.72, e.cy + Math.sin(a) * e.ar * 0.72]; }
  update(dt) {
    this.left -= dt;
    if (this.left <= 0) return this.endByScore();
    this.spawn -= dt;
    if (this.spawn <= 0 && this.fish.length < 5) {
      const r = Math.random();
      const kind = r < 0.15 ? "gold" : r < 0.3 ? "boot" : "fish";
      this.fish.push({ a: rand(0, 6.28), rr: rand(0.45, 0.85), v: rand(0.5, 1.2) * (Math.random() < 0.5 ? -1 : 1) * (kind === "gold" ? 1.6 : 1), kind, life: rand(5, 9) });
      this.spawn = rand(0.6, 1.4);
    }
    this.fish.forEach((f) => { f.a += f.v * dt; f.life -= dt; });
    this.fish = this.fish.filter((f) => f.life > 0);
    this.cool = this.cool.map((c) => Math.max(0, c - dt));
  }
  press(s) {
    if (this.cool[s] > 0) return;
    this.cool[s] = 0.5;
    const e = this.e, [hx, hy] = this.hook(s);
    const i = this.fish.findIndex((f) => dist(e.cx + Math.cos(f.a) * e.ar * f.rr, e.cy + Math.sin(f.a) * e.ar * f.rr, hx, hy) < e.ar * 0.2);
    if (i < 0) { this.status[s] = "MISS"; return; }
    const f = this.fish.splice(i, 1)[0];
    const pts = f.kind === "gold" ? 3 : f.kind === "boot" ? -1 : 1;
    this.score[s] += pts; this.status[s] = (pts > 0 ? "+" : "") + pts; sfx(pts > 0 ? "blip" : "hit");
  }
  draw(g) {
    const e = this.e;
    g.beginPath(); g.arc(e.cx, e.cy, e.ar, 0, Math.PI * 2); g.fillStyle = "#0F2238"; g.fill();
    this.seats.forEach((s) => {
      const [hx, hy] = this.hook(s);
      g.beginPath(); g.arc(hx, hy, e.ar * 0.2, 0, Math.PI * 2); g.strokeStyle = COLORS[s]; g.lineWidth = 3; g.setLineDash([6, 6]); g.stroke(); g.setLineDash([]);
    });
    this.fish.forEach((f) => {
      const x = e.cx + Math.cos(f.a) * e.ar * f.rr, y = e.cy + Math.sin(f.a) * e.ar * f.rr, r = e.ar * 0.07;
      g.save(); g.translate(x, y); g.rotate(f.a + (f.v > 0 ? Math.PI / 2 : -Math.PI / 2));
      if (f.kind === "boot") { g.fillStyle = "#7A5A3A"; g.fillRect(-r, -r * 0.6, r * 1.4, r * 1.2); g.fillRect(0, 0, r * 1.2, r * 0.7); }
      else {
        g.fillStyle = f.kind === "gold" ? "#FFC93C" : "#7FD3FF";
        g.beginPath(); g.ellipse(0, 0, r * 1.4, r * 0.75, 0, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.moveTo(-r * 1.2, 0); g.lineTo(-r * 2, -r * 0.7); g.lineTo(-r * 2, r * 0.7); g.fill();
      }
      g.restore();
    });
    e.both(g, () => e.text(g, Math.ceil(this.left) + "s", e.cx, e.cy + e.ar * 0.18, { size: 22, color: MUTED }));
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
  update(dt) {
    this.t -= dt;
    if (this.t > 0) return;
    if (this.cmd) {
      this.seats.forEach((s) => {
        const k = this.taps[s], need = this.cmd.need;
        let d = 0;
        if (need === 0) d = k > 0 ? -1 : 0;
        else d = k === need ? 1 : k > 0 ? -1 : 0;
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
  draw(g) {
    const e = this.e;
    e.both(g, () => {
      e.text(g, `${Math.max(0, this.i + 1)} / ${this.cmds.length}`, e.cx, e.cy + e.ar * 0.05, { size: 14, color: MUTED });
      if (this.cmd) {
        const simon = this.cmd.text.startsWith("SIMON");
        e.text(g, this.cmd.text, e.cx, e.cy + e.ar * 0.35, { size: Math.min(e.ar * 0.2, (e.w - 30) / (this.cmd.text.length * 0.6)), color: simon ? "#FFC93C" : INK });
      }
    });
  }
}

/* ---------------- Laser Dodge ---------------- */
class LaserDodge extends Mini {
  static labels = ["HOLD"];
  init() { this.beams = []; this.t = 2; this.grace = Array(this.n).fill(1.2); this.speed = 1; }
  begin() { this.seats.forEach((s) => { if (!this.e.held[s][0]) this.status[s] = "HOLD ON!"; }); }
  update(dt) {
    this.speed += dt * 0.03;
    this.t -= dt * this.speed;
    if (this.t <= 0) {
      const alive = this.alive();
      const targets = alive.filter(() => Math.random() < 0.55);
      if (!targets.length) targets.push(pick(alive));
      this.beams.push({ targets, warn: 0.9 / this.speed, fire: 0.45 });
      this.t = rand(1.2, 2.2);
    }
    for (const b of this.beams) {
      if (b.warn > 0) b.warn -= dt;
      else { b.fire -= dt; b.targets.forEach((s) => { if (this.e.held[s][0] && !this.out[s]) { this.knockOut(s); this.status[s] = "ZAPPED"; } }); }
    }
    this.beams = this.beams.filter((b) => b.fire > 0);
    // Must keep holding when not dodging
    this.alive().forEach((s) => {
      const threatened = this.beams.some((b) => b.targets.includes(s));
      if (this.e.held[s][0] || threatened) { this.grace[s] = 0.7; if (this.status[s] === "HOLD ON!") this.status[s] = ""; }
      else { this.grace[s] -= dt; this.status[s] = "HOLD ON!"; if (this.grace[s] <= 0) { this.knockOut(s); this.status[s] = "LET GO"; } }
    });
  }
  draw(g) {
    const e = this.e;
    for (const b of this.beams) {
      b.targets.forEach((s) => {
        const [x, y] = e.toScreen(s, ...e.buttonPos(s, 0).slice(0, 2));
        g.save();
        g.strokeStyle = b.warn > 0 ? "rgba(255,90,78,0.45)" : "#FF5A4E";
        g.lineWidth = b.warn > 0 ? 3 : 14;
        if (b.warn > 0) g.setLineDash([10, 10]);
        g.beginPath(); g.moveTo(0, y); g.lineTo(e.w, y); g.moveTo(x, 0); g.lineTo(x, e.h); g.stroke();
        g.restore();
      });
    }
    e.both(g, () => e.text(g, "KEEP HOLDING · LET GO WHEN A LASER LOCKS ON", e.cx, e.cy + 16, { size: 12, color: MUTED }));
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
      const a = rand(0, 6.28), r = Math.sqrt(Math.random()) * e.ar * 0.88;
      return { x: e.cx + Math.cos(a) * r, y: e.cy + Math.sin(a) * r, c: pick(["#FF7AC6", "#7FD3FF", "#FFC93C", "#3DDC84", "#FF9F43"]), rot: rand(0, 6.28) };
    });
    this.score = this.guess;
  }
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
  draw(g) {
    const e = this.e;
    g.beginPath(); g.arc(e.cx, e.cy, e.ar, 0, Math.PI * 2); g.fillStyle = "#1C1C21"; g.fill();
    if (this.show > 0 || this.e.phase === "done") {
      this.critters.forEach((c) => {
        g.fillStyle = c.c; g.beginPath(); g.arc(c.x, c.y, e.ar * 0.065, 0, Math.PI * 2); g.fill();
        g.fillStyle = "#0D0D10";
        g.beginPath(); g.arc(c.x - e.ar * 0.022, c.y - e.ar * 0.01, e.ar * 0.012, 0, Math.PI * 2); g.arc(c.x + e.ar * 0.022, c.y - e.ar * 0.01, e.ar * 0.012, 0, Math.PI * 2); g.fill();
      });
    } else e.both(g, () => {
      e.text(g, "HOW MANY?", e.cx, e.cy + e.ar * 0.1, { size: 26 });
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
  { id: "oddoneout", title: "Odd One Out", cat: "Reflex", tag: "Find the shape that’s slightly different.", Game: OddOneOut,
    rules: ["Everyone gets the same grid of shapes in their corner.", "Tap the one that’s slightly different. Wrong taps freeze you for a second.", "First to 3 wins."] },
  { id: "fishing", title: "Fishing", cat: "Reflex", tag: "Reel in when a fish swims over your hook.", Game: Fishing,
    rules: ["Fish swim around the pond past everyone’s hook.", "Tap when one is inside your dashed ring.", "Fish +1, golden fish +3, old boot −1. Most points after 35 seconds wins."] },
  { id: "simonsays", title: "Simon Says", cat: "Reflex", tag: "Only do it if Simon says so.", Game: SimonSays,
    rules: ["Ten instructions flash up, one at a time.", "Do exactly what it says, but only if it starts with SIMON SAYS.", "Right +1, wrong −1. Most points wins."] },
  { id: "laserdodge", title: "Laser Dodge", cat: "Reflex", tag: "Keep holding. Let go when a laser locks on you.", Game: LaserDodge,
    rules: ["Keep your finger held on your button the whole time.", "When a dashed laser locks onto your corner, let go before it fires.", "Get zapped or stay off your button too long and you’re out. Last one in wins."] },
  { id: "crowdcount", title: "Crowd Count", cat: "Luck", tag: "A crowd flashes up for 2 seconds. How many?", Game: CrowdCount,
    rules: ["A crowd of little critters shows for about 2 seconds.", "Use − and + to set your guess.", "Closest guess wins."] },
];
