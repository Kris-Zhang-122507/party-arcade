import { Mini, COLORS, INK, MUTED, LINE, rand, randi, pick, clamp, dist, sfx, buzz } from "./engine.js?v=202611291228";

// Pool for one phone. Players take turns; on your turn, put your finger down anywhere on the
// table, drag back away from the white ball (like a slingshot) and let go to shoot.
// Everyone has their own coloured balls. Pot all yours, then the black, to win.
// Pot the black too early and you're out.

const BALLS_EACH = { 2: 7, 3: 4, 4: 3 };

class Pool extends Mini {
  static buttons = 0;
  static raw = true;

  init() {
    this.layout();
    this.turn = this.e.ring[0];
    this.balls = [];
    const k = BALLS_EACH[this.n] || 3;
    const owners = [];
    this.seats.forEach((s) => { for (let i = 0; i < k; i++) owners.push(s); });
    for (let i = owners.length - 1; i > 0; i--) { const j = randi(0, i); [owners[i], owners[j]] = [owners[j], owners[i]]; }
    // rack: rows of 1, 2, 3, 4, 5 with the black in the middle of the third row
    const rows = [], total = owners.length + 1;
    let placed = 0;
    for (let r = 0; placed < total; r++) for (let c = 0; c <= r && placed < total; c++, placed++) rows.push([r, c]);
    const blackAt = rows.findIndex(([r, c]) => r === 2 && c === 1);
    const d = this.br * 2.02;
    rows.forEach(([r, c], i) => {
      const u = this.L * 0.72 + r * d * 0.87, v = this.W / 2 + (c - r / 2) * d;
      const owner = i === (blackAt >= 0 ? blackAt : rows.length - 1) ? "black" : owners.pop();
      this.balls.push(this.ball(u, v, owner));
    });
    this.cue = this.ball(this.L * 0.25, this.W / 2, "cue");
    this.balls.push(this.cue);
    this.score = this.seats.map((s) => this.left(s));
    this.shot = null; this.aim = null; this.clock = 30; this.capped = 360;
    this.say();
  }

  layout() {
    const e = this.e, m = Math.min(96, e.h * 0.17);
    const ax = e.free.x + 10, ay = e.free.y + m, aw = e.free.w - 20, ah = e.free.h - 2 * m;
    this.vert = ah >= aw;                         // long side runs up the screen
    const long = this.vert ? ah : aw, short = this.vert ? aw : ah;
    this.L = Math.min(long / 1.14, (short * 2) / 1.28) * 0.98; // room for the frame
    this.W = this.L / 2;
    this.rail = this.W * 0.07;
    this.br = this.W * 0.036; this.pr = this.W * 0.075;
    const tw = this.vert ? this.W : this.L, th = this.vert ? this.L : this.W;
    this.tx = e.cx - tw / 2; this.ty = e.cy - th / 2; this.tw = tw; this.th = th;
  }
  resize() { /* table keeps its size for the rest of the game */ }

  // table coordinates (u along the long side, v across) to screen and back
  ball(u, v, owner) { const [x, y] = this.toXY(u, v); return { x, y, vx: 0, vy: 0, owner, in: false }; }
  toXY(u, v) { return this.vert ? [this.tx + v, this.ty + this.th - u] : [this.tx + u, this.ty + v]; }
  pockets() {
    if (this._pk) return this._pk;
    const o = this.pr * 0.3, L = this.L, W = this.W;
    return (this._pk = [[-o, -o], [-o, W + o], [L + o, -o], [L + o, W + o], [L / 2, -o * 1.6], [L / 2, W + o * 1.6]].map(([u, v]) => this.toXY(u, v)));
  }
  left(s) { return this.balls.filter((b) => b.owner === s && !b.in).length; }
  moving() { return this.balls.some((b) => !b.in && Math.hypot(b.vx, b.vy) > 2); }
  say() { this.seats.forEach((s) => (this.status[s] = this.out[s] ? this.status[s] : s === this.turn ? (this.isBot(s) ? "LINING UP…" : this.left(s) ? "YOUR SHOT · DRAG BACK" : "POT THE BLACK · DRAG BACK") : "")); }

  /* ---------- input ---------- */
  touch(type, x, y) {
    if (this.shot || this.moving() || this.isBot(this.turn) || this.e.phase !== "play") { this.aim = null; return; }
    if (type === "down") this.aim = { x, y };
    else if (type === "move" && this.aim) { this.aim.x = x; this.aim.y = y; }
    else if (type === "up" && this.aim) {
      const a = this.aimVec();
      this.aim = null;
      if (a && a.p > 0.04) this.fire(a.dx, a.dy, a.p);
    }
  }
  aimVec(x = this.aim && this.aim.x, y = this.aim && this.aim.y) {
    if (x == null) return null;
    const c = this.cue, dx = c.x - x, dy = c.y - y, d = Math.hypot(dx, dy);
    if (d < this.br * 1.5) return null;
    return { dx: dx / d, dy: dy / d, p: clamp((d - this.br * 1.5) / (this.L * 0.38), 0, 1) };
  }
  fire(dx, dy, p) {
    const v = this.L * (0.35 + p * 2.4);
    this.cue.vx = dx * v; this.cue.vy = dy * v;
    this.shot = { by: this.turn, potted: [], blackWhileOwnLeft: null };
    this.clock = 30; sfx("hit");
  }

  /* ---------- computer player ---------- */
  bot(s, dt) {
    if (s !== this.turn || this.shot || this.moving()) { this.ai(s).t = null; return; }
    const a = this.ai(s);
    if (a.t == null) a.t = rand(0.9, 1.8);
    a.t -= dt;
    if (a.t > 0) return;
    a.t = null;
    const targets = this.balls.filter((b) => !b.in && (this.left(s) ? b.owner === s : b.owner === "black"));
    const c = this.cue;
    let best = null;
    for (const b of targets) for (const [px, py] of this.pockets()) {
      const tx = px - b.x, ty = py - b.y, td = Math.hypot(tx, ty);
      const gx = b.x - (tx / td) * this.br * 2, gy = b.y - (ty / td) * this.br * 2;
      const ax = gx - c.x, ay = gy - c.y, ad = Math.hypot(ax, ay);
      const cut = (ax * tx + ay * ty) / (ad * td);
      if (cut < 0.35) continue;
      const score = cut * 2 - (ad + td) / this.L;
      if (!best || score > best.score) best = { score, dx: ax / ad, dy: ay / ad, len: ad + td };
    }
    if (!best && targets.length) { const b = pick(targets), ax = b.x - c.x, ay = b.y - c.y, ad = Math.hypot(ax, ay); best = { dx: ax / ad, dy: ay / ad, len: ad * 2 }; }
    if (!best) return this.fire(1, 0, 0.5);
    const err = rand(-0.04, 0.04), cs = Math.cos(err), sn = Math.sin(err);
    this.fire(best.dx * cs - best.dy * sn, best.dx * sn + best.dy * cs, clamp(best.len / this.L * 0.55 + 0.12 + rand(-0.05, 0.08), 0.15, 0.9));
  }

  /* ---------- physics ---------- */
  update(dt) {
    this.capped -= dt;
    if (this.capped <= 0) return this.finishByBalls("Time’s up: fewest balls left");
    if (!this.shot && !this.moving()) {
      this.clock -= dt;
      if (this.clock <= 0) { this.status[this.turn] = "TOO SLOW"; this.nextTurn(); return; }
    }
    const steps = 6, h = dt / steps, decel = this.L * 0.55;
    for (let k = 0; k < steps; k++) {
      for (const b of this.balls) { if (!b.in) { b.x += b.vx * h; b.y += b.vy * h; } }
      const live = this.balls.filter((b) => !b.in);
      for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
        const a = live[i], b = live[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
        if (d > 0 && d < this.br * 2) {
          const nx = dx / d, ny = dy / d, over = this.br * 2 - d;
          a.x -= nx * over / 2; a.y -= ny * over / 2; b.x += nx * over / 2; b.y += ny * over / 2;
          const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
          if (rel > 0) { a.vx -= rel * nx; a.vy -= rel * ny; b.vx += rel * nx; b.vy += rel * ny; if (rel > this.L * 0.2) sfx("tick"); }
        }
      }
      const pk = this.pockets();
      for (const b of live) {
        if (pk.some(([px, py]) => dist(b.x, b.y, px, py) < this.pr * 0.95)) { this.pot(b); continue; }
        const nearPocket = pk.some(([px, py]) => dist(b.x, b.y, px, py) < this.pr * 1.7);
        if (nearPocket) continue;
        const x0 = this.tx + this.br, x1 = this.tx + this.tw - this.br, y0 = this.ty + this.br, y1 = this.ty + this.th - this.br;
        if (b.x < x0 && b.vx < 0) { b.x = x0; b.vx = -b.vx * 0.8; }
        if (b.x > x1 && b.vx > 0) { b.x = x1; b.vx = -b.vx * 0.8; }
        if (b.y < y0 && b.vy < 0) { b.y = y0; b.vy = -b.vy * 0.8; }
        if (b.y > y1 && b.vy > 0) { b.y = y1; b.vy = -b.vy * 0.8; }
      }
    }
    for (const b of this.balls) {
      if (b.in) continue;
      const sp = Math.hypot(b.vx, b.vy), ns = Math.max(0, sp - decel * dt) * (1 - 0.25 * dt);
      if (sp > 0) { b.vx *= ns / sp; b.vy *= ns / sp; }
      if (ns < 2) b.vx = b.vy = 0;
    }
    if (this.shot && !this.moving()) this.settle();
  }

  pot(b) {
    b.in = true; b.vx = b.vy = 0; sfx("pop");
    if (!this.shot) return;
    if (b.owner === "black") this.shot.blackWhileOwnLeft = this.left(this.shot.by);
    this.shot.potted.push(b);
    this.score = this.seats.map((s) => this.left(s));
  }

  settle() {
    const sh = this.shot, s = sh.by;
    this.shot = null;
    const cueIn = this.cue.in;
    if (cueIn) {
      this.cue.in = false; this.cue.vx = this.cue.vy = 0;
      let [x, y] = this.toXY(this.L * 0.25, this.W / 2), tries = 0;
      while (this.balls.some((b) => b !== this.cue && !b.in && dist(b.x, b.y, x, y) < this.br * 2.2) && tries++ < 40) { const p = this.toXY(this.L * rand(0.1, 0.4), this.W * rand(0.2, 0.8)); x = p[0]; y = p[1]; }
      this.cue.x = x; this.cue.y = y;
    }
    if (sh.blackWhileOwnLeft !== null) {
      if (sh.blackWhileOwnLeft === 0 && !cueIn) return this.end([s], "Potted the black to finish");
      this.knockOut(s); this.status[s] = "POTTED THE BLACK";
      if (this.e.result) return;
      const black = this.balls.find((b) => b.owner === "black");
      black.in = false; [black.x, black.y] = this.toXY(this.L * 0.72, this.W / 2);
      return this.nextTurn();
    }
    const mine = sh.potted.some((b) => b.owner === s);
    if (cueIn) { this.status[s] = "FOUL · WHITE POTTED"; buzz(80); return this.nextTurn(); }
    if (mine) { this.clock = 30; this.say(); return; }
    this.nextTurn();
  }

  nextTurn() {
    const ring = this.e.ring.filter((s) => !this.out[s]);
    if (ring.length <= 1) return this.end(ring);
    const i = ring.indexOf(this.turn);
    this.turn = ring[(i + 1) % ring.length];
    this.clock = 30;
    const keep = this.seats.map((s) => this.status[s]);
    this.say();
    this.seats.forEach((s) => { if (s !== this.turn && /FOUL|SLOW/.test(keep[s])) this.status[s] = keep[s]; });
  }

  finishByBalls(note) {
    const al = this.alive(), best = Math.min(...al.map((s) => this.left(s)));
    this.end(al.filter((s) => this.left(s) === best), note);
  }

  /* ---------- drawing ---------- */
  draw(g) {
    const e = this.e, { tx, ty, tw, th, rail } = this;
    // wooden frame and cushions
    g.fillStyle = "#5A3A22"; g.beginPath(); g.roundRect(tx - rail * 2, ty - rail * 2, tw + rail * 4, th + rail * 4, rail); g.fill();
    g.fillStyle = "#0E5236"; g.fillRect(tx - rail, ty - rail, tw + rail * 2, th + rail * 2);
    g.fillStyle = "#17784C"; g.fillRect(tx, ty, tw, th);
    // diamonds on the rails
    g.fillStyle = "#E9D9B8";
    for (let i = 1; i < 8; i++) { if (i === 4) continue; const [x1, y1] = this.toXY((this.L * i) / 8, -rail * 1.5), [x2, y2] = this.toXY((this.L * i) / 8, this.W + rail * 1.5); g.fillRect(x1 - 2, y1 - 2, 4, 4); g.fillRect(x2 - 2, y2 - 2, 4, 4); }
    // head string and foot spot
    g.strokeStyle = "rgba(255,255,255,0.12)"; g.lineWidth = 1;
    const [h1x, h1y] = this.toXY(this.L * 0.25, 0), [h2x, h2y] = this.toXY(this.L * 0.25, this.W);
    g.beginPath(); g.moveTo(h1x, h1y); g.lineTo(h2x, h2y); g.stroke();
    for (const [px, py] of this.pockets()) { g.beginPath(); g.arc(px, py, this.pr, 0, Math.PI * 2); g.fillStyle = "#0D0D10"; g.fill(); g.lineWidth = 2; g.strokeStyle = "#3A2614"; g.stroke(); }
    // aim guide and cue stick
    const a = this.aim && !this.shot && !this.moving() && this.aimVec();
    if (a) {
      const c = this.cue;
      let ex = c.x, ey = c.y;
      for (let t = 0; t < this.L; t += 3) {
        ex = c.x + a.dx * t; ey = c.y + a.dy * t;
        if (ex < tx || ex > tx + tw || ey < ty || ey > ty + th || this.balls.some((b) => b !== c && !b.in && dist(b.x, b.y, ex, ey) < this.br * 2)) break;
      }
      g.strokeStyle = "rgba(255,255,255,0.55)"; g.lineWidth = 2; g.setLineDash([6, 6]);
      g.beginPath(); g.moveTo(c.x, c.y); g.lineTo(ex, ey); g.stroke(); g.setLineDash([]);
      g.beginPath(); g.arc(ex, ey, this.br, 0, Math.PI * 2); g.strokeStyle = "rgba(255,255,255,0.55)"; g.stroke();
      const back = this.br * 1.4 + a.p * this.L * 0.14, len = this.L * 0.5;
      const sx = c.x - a.dx * back, sy = c.y - a.dy * back;
      g.lineCap = "round";
      g.strokeStyle = "#E3C38A"; g.lineWidth = this.br * 0.7; g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx - a.dx * len, sy - a.dy * len); g.stroke();
      g.strokeStyle = "#4A2E18"; g.lineWidth = this.br * 0.85; g.beginPath(); g.moveTo(sx - a.dx * len * 0.65, sy - a.dy * len * 0.65); g.lineTo(sx - a.dx * len, sy - a.dy * len); g.stroke();
      g.strokeStyle = COLORS[this.turn]; g.lineWidth = this.br * 0.7; g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx - a.dx * this.br, sy - a.dy * this.br); g.stroke();
    }
    for (const b of this.balls) if (!b.in) this.drawBall(g, b);
  }

  drawBall(g, b) {
    const r = this.br;
    g.beginPath(); g.arc(b.x + r * 0.2, b.y + r * 0.3, r, 0, Math.PI * 2); g.fillStyle = "rgba(0,0,0,0.35)"; g.fill();
    const fill = b.owner === "cue" ? "#F4F1E8" : b.owner === "black" ? "#111114" : COLORS[b.owner];
    g.beginPath(); g.arc(b.x, b.y, r, 0, Math.PI * 2); g.fillStyle = fill; g.fill();
    if (b.owner === "black") { g.beginPath(); g.arc(b.x, b.y, r * 0.5, 0, Math.PI * 2); g.fillStyle = "#F4F1E8"; g.fill(); this.e.text(g, "8", b.x, b.y + 0.5, { size: r * 0.75, color: "#111114" }); }
    g.beginPath(); g.arc(b.x - r * 0.35, b.y - r * 0.35, r * 0.3, 0, Math.PI * 2); g.fillStyle = "rgba(255,255,255,0.45)"; g.fill();
  }
}


export const POOL = [
  { id: "pool", title: "Pool", cat: "Arcade", tag: "Pot your coloured balls, then the black. Drag back to shoot.", Game: Pool, max: 4,
    rules: ["Take turns. Everyone has their own coloured balls.", "On your turn, put a finger on the table, drag back away from the white ball and let go. Further back means harder.", "Pot one of yours and you go again. Pot the white and your turn ends.", "Pot all yours, then the black, to win. Pot the black before that and you’re out."] },
];
