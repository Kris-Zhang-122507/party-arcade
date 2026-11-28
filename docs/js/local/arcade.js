import { Mini, COLORS, INK, MUTED, LINE, rand, randi, pick, clamp, dist, sfx, buzz } from "./engine.js?v=202611291153";
import { hippo, snack, sumo, cannon, castle, cannonball, boom, penguin, runner, shade } from "./sprites.js?v=202611291153";

const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/* ---------------- Tug of War ---------------- */
class TugOfWar extends Mini {
  static labels = ["PULL"];
  init() { this.k = { x: this.e.cx, y: this.e.cy, vx: 0, vy: 0 }; this.left = 25; this.yank = Array(this.n).fill(0); }
  dirTo(s) { const e = this.e, st = e.seat[s], d = Math.hypot(st.hx - e.cx, st.hy - e.cy); return [(st.hx - e.cx) / d, (st.hy - e.cy) / d]; }
  press(s) {
    const [dx, dy] = this.dirTo(s), f = this.e.ar * 0.11;
    this.k.vx += dx * f; this.k.vy += dy * f; this.yank[s] = 0.12; sfx("blip");
  }
  bot(s, dt) { const a = this.ai(s); a.t -= dt; if (a.t <= 0) { a.t = rand(0.13, 0.22); this.tap(s); } }
  leader() {
    const e = this.e, a = Math.atan2(this.k.y - e.cy, this.k.x - e.cx);
    let best = 0, bd = 9;
    this.seats.forEach((s) => { const d = Math.abs(angDiff(a, Math.atan2(e.seat[s].hy - e.cy, e.seat[s].hx - e.cx))); if (d < bd) { bd = d; best = s; } });
    return best;
  }
  update(dt) {
    const e = this.e, k = this.k;
    k.x += k.vx * dt; k.y += k.vy * dt;
    k.vx *= Math.exp(-3 * dt); k.vy *= Math.exp(-3 * dt);
    this.left -= dt; this.yank = this.yank.map((y) => Math.max(0, y - dt));
    const d = dist(k.x, k.y, e.cx, e.cy);
    if (d > e.ar * 0.9) return this.end([this.leader()]);
    if (this.left <= 0) return d < e.ar * 0.05 ? this.end([]) : this.end([this.leader()], "Time’s up");
  }
  draw(g) {
    const e = this.e, k = this.k;
    g.beginPath(); g.arc(e.cx, e.cy, e.ar * 0.9, 0, Math.PI * 2); g.strokeStyle = LINE; g.lineWidth = 2; g.setLineDash([8, 10]); g.stroke(); g.setLineDash([]);
    this.seats.forEach((s) => {
      const st = e.seat[s], len = Math.hypot(st.hx - k.x, st.hy - k.y), ang = Math.atan2(st.hy - k.y, st.hx - k.x);
      g.save(); g.translate(k.x, k.y); g.rotate(ang);
      g.fillStyle = "#8A5A2B"; g.fillRect(0, -5, len, 10);
      g.strokeStyle = "#6B4321"; g.lineWidth = 2;
      for (let x = 6; x < len; x += 12) { g.beginPath(); g.moveTo(x, -5); g.lineTo(x + 6, 5); g.stroke(); }
      // a little hand marker where each player pulls
      g.fillStyle = COLORS[s]; g.fillRect(len * 0.72 - 7 + (this.yank[s] > 0 ? 6 : 0), -8, 14, 16);
      g.restore();
    });
    g.beginPath(); g.arc(k.x, k.y, e.ar * 0.12, 0, Math.PI * 2); g.fillStyle = "#C79158"; g.fill();
    g.strokeStyle = "#6B4321"; g.lineWidth = 3; g.beginPath(); g.arc(k.x, k.y, e.ar * 0.07, 0, 5); g.stroke();
    // flag on the knot in the leader's colour
    g.fillStyle = COLORS[this.leader()]; g.beginPath(); g.moveTo(k.x, k.y - e.ar * 0.1); g.lineTo(k.x + e.ar * 0.14, k.y - e.ar * 0.18); g.lineTo(k.x, k.y - e.ar * 0.24); g.fill();
    e.both(g, () => e.text(g, Math.ceil(this.left) + "s", e.cx, e.cy + e.ar * 0.5, { size: 16, color: MUTED }));
  }
}

/* ---------------- Light Cycles ---------------- */
class LightCycles extends Mini {
  static buttons = 2;
  static labels = ["↺", "↻"];
  init() {
    const e = this.e;
    this.c = Math.max(8, Math.round(e.u / 40));
    this.cols = Math.floor(e.w / this.c); this.rows = Math.floor(e.h / this.c);
    this.grid = new Int8Array(this.cols * this.rows).fill(-1);
    this.bikes = this.seats.map((s) => {
      const z = e.seat[s];
      const lx = e.n === 2 ? 0.35 : e.n <= 4 ? (z.align === "R" ? 0.24 : 0.36) : 0.5;
      const [x, y] = e.toScreen(s, z.lw * lx, e.n <= 4 ? z.ld * 0.48 : z.ld * 0.2);
      const [dx, dy] = e.upVec(s);
      return { x: clamp(Math.floor(x / this.c), 1, this.cols - 2), y: clamp(Math.floor(y / this.c), 1, this.rows - 2), dx, dy, q: [] };
    });
    this.bikes.forEach((b, s) => this.mark(b.x, b.y, s));
    this.step = 0; this.rate = 0.09;
  }
  mark(x, y, s) { this.grid[y * this.cols + x] = s; }
  free(x, y) { return x >= 0 && y >= 0 && x < this.cols && y < this.rows && this.grid[y * this.cols + x] === -1; }
  press(s, b) { const k = this.bikes[s]; if (k.q.length < 2) k.q.push(b); sfx("blip"); }
  bot(s) {
    const k = this.bikes[s];
    if (k.q.length || this.step > 0.02) return;
    const run = (dx, dy) => { let n = 0; for (let i = 1; i <= 12; i++) { if (!this.free(k.x + dx * i, k.y + dy * i)) break; n++; } return n; };
    const ahead = run(k.dx, k.dy), left = run(k.dy, -k.dx), right = run(-k.dy, k.dx);
    if (ahead < 3 || (Math.random() < 0.03 && Math.max(left, right) > ahead)) {
      if (left > ahead || right > ahead) k.q.push(left >= right ? 0 : 1);
    }
  }
  update(dt) {
    this.step += dt;
    if (this.step < this.rate) return;
    this.step = 0; this.rate = Math.max(0.055, this.rate - 0.0006);
    const moves = [];
    this.alive().forEach((s) => {
      const k = this.bikes[s], t = k.q.shift();
      if (t === 0) [k.dx, k.dy] = [k.dy, -k.dx];
      else if (t === 1) [k.dx, k.dy] = [-k.dy, k.dx];
      moves.push([s, k.x + k.dx, k.y + k.dy]);
    });
    const dead = new Set();
    moves.forEach(([s, x, y]) => {
      if (!this.free(x, y)) dead.add(s);
      moves.forEach(([s2, x2, y2]) => { if (s2 !== s && x2 === x && y2 === y) dead.add(s); });
    });
    moves.forEach(([s, x, y]) => { if (!dead.has(s)) { this.bikes[s].x = x; this.bikes[s].y = y; this.mark(x, y, s); } });
    if (dead.size && dead.size === this.alive().length) return this.end([], "Everyone crashed");
    dead.forEach((s) => this.knockOut(s));
  }
  draw(g) {
    const c = this.c;
    g.fillStyle = "#15151A";
    for (let y = 0; y < this.rows; y += 4) g.fillRect(0, y * c, this.cols * c, 1);
    for (let x = 0; x < this.cols; x += 4) g.fillRect(x * c, 0, 1, this.rows * c);
    for (let i = 0; i < this.grid.length; i++) {
      const s = this.grid[i];
      if (s < 0) continue;
      g.fillStyle = COLORS[s]; g.globalAlpha = this.out[s] ? 0.25 : 0.8;
      g.fillRect((i % this.cols) * c + 1, Math.floor(i / this.cols) * c + 1, c - 2, c - 2);
    }
    g.globalAlpha = 1;
    this.bikes.forEach((k, s) => {
      if (this.out[s]) return;
      const x = k.x * c + c / 2, y = k.y * c + c / 2;
      g.save(); g.shadowColor = COLORS[s]; g.shadowBlur = 16;
      g.translate(x, y); g.rotate(Math.atan2(k.dy, k.dx));
      g.fillStyle = "#FFFFFF"; g.beginPath(); g.moveTo(c, 0); g.lineTo(-c * 0.6, -c * 0.55); g.lineTo(-c * 0.3, 0); g.lineTo(-c * 0.6, c * 0.55); g.closePath(); g.fill();
      g.restore();
    });
  }
}

/* ---------------- Sumo ---------------- */
class Sumo extends Mini {
  static labels = ["DASH"];
  init() {
    const e = this.e;
    this.plat = e.ar; this.left = 50;
    this.r = e.ar * 0.11 * Math.max(0.75, e.spread);
    this.b = this.seats.map((s) => {
      const a = e.seat[s].angle;
      return { x: e.cx + Math.cos(a) * e.ar * 0.55, y: e.cy + Math.sin(a) * e.ar * 0.55, vx: 0, vy: 0, aim: rand(0, 6.28), spin: rand(2.6, 3.4) * (Math.random() < 0.5 ? 1 : -1), cool: 0, hurt: 0 };
    });
  }
  active(s) { return this.b[s].cool <= 0; }
  press(s) {
    const b = this.b[s];
    if (b.cool > 0) return;
    b.vx += Math.cos(b.aim) * this.e.ar * 2.6; b.vy += Math.sin(b.aim) * this.e.ar * 2.6; b.cool = 0.5; sfx("blip");
  }
  bot(s) {
    const e = this.e, b = this.b[s];
    if (b.cool > 0) return;
    const fromC = dist(b.x, b.y, e.cx, e.cy), toC = Math.atan2(e.cy - b.y, e.cx - b.x);
    if (fromC > this.plat * 0.65) { if (Math.abs(angDiff(b.aim, toC)) < 0.25) this.tap(s); return; }
    let best = null, bd = 1e9;
    this.alive().forEach((o) => { if (o !== s) { const d = dist(b.x, b.y, this.b[o].x, this.b[o].y); if (d < bd) { bd = d; best = o; } } });
    if (best == null) return;
    const to = Math.atan2(this.b[best].y - b.y, this.b[best].x - b.x);
    if (Math.abs(angDiff(b.aim, to)) < 0.18 && bd < e.ar * 1.1 && Math.random() < 0.5) this.tap(s);
  }
  update(dt) {
    const e = this.e;
    this.left -= dt;
    this.plat = Math.max(e.ar * 0.42, this.plat - e.ar * 0.016 * dt);
    const al = this.alive();
    al.forEach((s) => {
      const b = this.b[s];
      b.aim += b.spin * dt; b.cool -= dt; b.hurt = Math.max(0, b.hurt - dt);
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.vx *= Math.exp(-2.4 * dt); b.vy *= Math.exp(-2.4 * dt);
    });
    for (let i = 0; i < al.length; i++) for (let j = i + 1; j < al.length; j++) {
      const a = this.b[al[i]], c = this.b[al[j]], dx = c.x - a.x, dy = c.y - a.y, d = Math.hypot(dx, dy) || 1;
      if (d < this.r * 2) {
        const nx = dx / d, ny = dy / d, over = this.r * 2 - d;
        a.x -= nx * over / 2; a.y -= ny * over / 2; c.x += nx * over / 2; c.y += ny * over / 2;
        const rel = (a.vx - c.vx) * nx + (a.vy - c.vy) * ny;
        if (rel > 0) { const imp = rel * 1.25; a.vx -= imp * nx; a.vy -= imp * ny; c.vx += imp * nx; c.vy += imp * ny; a.hurt = c.hurt = 0.3; sfx("hit"); }
      }
    }
    al.forEach((s) => { const b = this.b[s]; if (dist(b.x, b.y, e.cx, e.cy) > this.plat) { this.knockOut(s); this.status[s] = "RING OUT"; } });
    if (this.left <= 0 && !e.result) {
      const al2 = this.alive(), best = Math.min(...al2.map((s) => dist(this.b[s].x, this.b[s].y, e.cx, e.cy)));
      this.end(al2.filter((s) => dist(this.b[s].x, this.b[s].y, e.cx, e.cy) === best), "Closest to the middle");
    }
  }
  draw(g) {
    const e = this.e;
    g.beginPath(); g.arc(e.cx, e.cy + 8, this.plat, 0, Math.PI * 2); g.fillStyle = "#000"; g.fill();
    g.beginPath(); g.arc(e.cx, e.cy, this.plat, 0, Math.PI * 2); g.fillStyle = "#D9C49A"; g.fill();
    g.lineWidth = 8; g.strokeStyle = "#B8A070"; g.stroke();
    g.lineWidth = 3; g.strokeStyle = "#ECECEF"; g.beginPath(); g.arc(e.cx, e.cy, this.plat - 10, 0, Math.PI * 2); g.stroke();
    g.fillStyle = "#ECECEF"; g.fillRect(e.cx - this.plat * 0.25, e.cy - this.plat * 0.12 - 2, this.plat * 0.18, 4); g.fillRect(e.cx + this.plat * 0.07, e.cy + this.plat * 0.12 - 2, this.plat * 0.18, 4);
    this.seats.forEach((s) => { if (!this.out[s]) { const b = this.b[s]; sumo(g, b.x, b.y, this.r, COLORS[s], b.aim, e.clock, b.hurt > 0); } });
  }
}

/* ---------------- Four-Way Pong ---------------- */
class Pong extends Mini {
  static buttons = 2;
  init() {
    const e = this.e;
    this.S = Math.min(e.w - 28, e.h - 4 * (e.R + e.pad) - 10, 520);
    this.x0 = e.cx - this.S / 2; this.y0 = e.cy - this.S / 2;
    this.side = ["bottom", "top", "left", "right"];
    this.dirA = [-1, 1, 1, -1];
    this.p = this.seats.map(() => 0.5);
    this.lives = this.seats.map(() => 3);
    this.score = this.lives;
    this.len = 0.28; this.left = 90;
    this.serve();
  }
  label(s, b) { const side = this.side[s]; return side === "bottom" || side === "top" ? (b ? "▶" : "◀") : (b ? "▼" : "▲"); }
  serve() {
    const target = pick(this.alive());
    const ang = { bottom: Math.PI / 2, top: -Math.PI / 2, left: Math.PI, right: 0 }[this.side[target]] + rand(-0.6, 0.6);
    this.ball = { x: 0.5, y: 0.5, vx: Math.cos(ang) * 0.5, vy: Math.sin(ang) * 0.5, wait: 0.8 };
  }
  isPlayer(side) { const s = this.side.indexOf(side); return s >= 0 && s < this.n && !this.out[s] ? s : -1; }
  bot(s) {
    const side = this.side[s], b = this.ball, horiz = side === "bottom" || side === "top", a = this.ai(s);
    // computer players misjudge some shots so rallies end
    const coming = { bottom: b.vy > 0, top: b.vy < 0, left: b.vx < 0, right: b.vx > 0 }[side];
    if (coming && !a.coming) a.err = Math.random() < 0.3 ? rand(-0.3, 0.3) : rand(-0.06, 0.06);
    a.coming = coming;
    const target = (horiz ? b.x : b.y) + (coming ? a.err || 0 : 0);
    const want = target - this.p[s];
    // dirA[s] tells which way button A moves the paddle
    const ha = want * this.dirA[s] > 0.03, bb = want * -this.dirA[s] > 0.03;
    if (ha !== this.e.held[s][0]) this.hold(s, 0, ha);
    if (bb !== this.e.held[s][1]) this.hold(s, 1, bb);
  }
  update(dt) {
    this.left -= dt;
    if (this.left <= 0) return this.endByScore("Time’s up");
    const sp = 1.1 * dt;
    this.seats.forEach((s) => {
      if (this.out[s]) return;
      const h = this.e.held[s], d = (h[0] ? this.dirA[s] : 0) + (h[1] ? -this.dirA[s] : 0);
      this.p[s] = clamp(this.p[s] + d * sp, this.len / 2, 1 - this.len / 2);
    });
    const b = this.ball;
    if (b.wait > 0) { b.wait -= dt; return; }
    b.x += b.vx * dt; b.y += b.vy * dt;
    const r = 0.022;
    const hitSide = (side, pos) => { const s = this.isPlayer(side); if (s < 0) return "wall"; return Math.abs(pos - this.p[s]) <= this.len / 2 + r ? "paddle" : "miss"; };
    const bounce = (axis, side, pos) => {
      const res = hitSide(side, pos);
      if (res === "miss") {
        const s = this.isPlayer(side);
        this.lives[s]--; this.status[s] = this.lives[s] > 0 ? "−1 LIFE" : ""; sfx("hit"); buzz(60);
        if (this.lives[s] <= 0) this.knockOut(s);
        if (!this.e.result) this.serve();
        return true;
      }
      if (axis === "x") b.vx = -b.vx; else b.vy = -b.vy;
      if (res === "paddle") {
        const s = this.isPlayer(side), off = (pos - this.p[s]) / (this.len / 2), spd = Math.hypot(b.vx, b.vy) * 1.06;
        if (axis === "y") b.vx += off * 0.25; else b.vy += off * 0.25;
        const m = Math.hypot(b.vx, b.vy); b.vx *= spd / m; b.vy *= spd / m; sfx("blip");
      }
      return false;
    };
    if (b.y > 1 - r && b.vy > 0) { if (bounce("y", "bottom", b.x)) return; b.y = 1 - r; }
    if (b.y < r && b.vy < 0) { if (bounce("y", "top", b.x)) return; b.y = r; }
    if (b.x < r && b.vx < 0) { if (bounce("x", "left", b.y)) return; b.x = r; }
    if (b.x > 1 - r && b.vx > 0) { if (bounce("x", "right", b.y)) return; b.x = 1 - r; }
  }
  draw(g) {
    const S = this.S, x0 = this.x0, y0 = this.y0;
    g.fillStyle = "#15151A"; g.fillRect(x0, y0, S, S);
    g.strokeStyle = "#24242B"; g.lineWidth = 2; g.setLineDash([6, 8]); g.beginPath(); g.moveTo(x0, y0 + S / 2); g.lineTo(x0 + S, y0 + S / 2); g.stroke(); g.setLineDash([]);
    const edge = { bottom: [x0, y0 + S, x0 + S, y0 + S], top: [x0, y0, x0 + S, y0], left: [x0, y0, x0, y0 + S], right: [x0 + S, y0, x0 + S, y0 + S] };
    for (const side of Object.keys(edge)) {
      const s = this.isPlayer(side), [a, b, c, d] = edge[side];
      g.strokeStyle = s >= 0 ? COLORS[s] : LINE; g.globalAlpha = s >= 0 ? 0.35 : 1; g.lineWidth = s >= 0 ? 2 : 6;
      g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); g.globalAlpha = 1;
      if (s >= 0) {
        const L = this.len * S, P = this.p[s] * S, t = 12;
        g.fillStyle = COLORS[s];
        if (side === "bottom") g.fillRect(x0 + P - L / 2, y0 + S - t, L, t);
        if (side === "top") g.fillRect(x0 + P - L / 2, y0, L, t);
        if (side === "left") g.fillRect(x0, y0 + P - L / 2, t, L);
        if (side === "right") g.fillRect(x0 + S - t, y0 + P - L / 2, t, L);
      }
    }
    const b = this.ball;
    g.save(); g.shadowColor = "#FFFFFF"; g.shadowBlur = 12; g.fillStyle = "#FFFFFF"; g.beginPath(); g.arc(x0 + b.x * S, y0 + b.y * S, S * 0.022, 0, Math.PI * 2); g.fill(); g.restore();
  }
}

/* ---------------- Sprint ---------------- */
class Sprint extends Mini {
  static buttons = 2;
  static labels = ["L", "R"];
  init() { this.p = this.seats.map(() => 0); this.last = this.seats.map(() => -1); this.stun = this.seats.map(() => 0); this.steps = this.seats.map(() => 0); }
  active(s) { return this.stun[s] <= 0; }
  press(s, b) {
    if (this.stun[s] > 0) return;
    if (b === this.last[s]) { this.stun[s] = 0.7; this.status[s] = "TRIPPED"; sfx("hit"); this.last[s] = -1; return; }
    this.last[s] = b; this.p[s] += 0.022; this.steps[s]++; this.status[s] = "";
    if (this.p[s] >= 1) this.end([s]);
  }
  bot(s, dt) {
    const a = this.ai(s);
    if (this.stun[s] > 0) return;
    a.t -= dt;
    if (a.t <= 0) { a.t = rand(0.12, 0.17); const wrong = Math.random() < 0.025; this.tap(s, wrong ? Math.max(0, this.last[s]) : 1 - Math.max(0, this.last[s])); }
  }
  update(dt) { this.stun = this.stun.map((t, s) => { const n = Math.max(0, t - dt); if (t > 0 && n === 0) this.status[s] = ""; return n; }); }
  draw(g) {
    const e = this.e;
    // finish line
    g.save(); g.translate(e.cx, e.cy);
    const R = e.ar * 0.16;
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? "#0D0D10" : "#ECECEF"; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, R, (i / 8) * Math.PI * 2, ((i + 1) / 8) * Math.PI * 2); g.fill(); }
    g.restore();
    this.seats.forEach((s) => {
      const st = e.seat[s], fx = e.cx + (st.hx - e.cx) * 0.16, fy = e.cy + (st.hy - e.cy) * 0.16;
      const sx = st.hx + (e.cx - st.hx) * 0.18, sy = st.hy + (e.cy - st.hy) * 0.18;
      g.strokeStyle = "#24242B"; g.lineWidth = 18; g.lineCap = "round";
      g.beginPath(); g.moveTo(sx, sy); g.lineTo(fx, fy); g.stroke();
      const p = Math.min(1, this.p[s]);
      g.strokeStyle = shade(COLORS[s], -0.35); g.lineWidth = 18;
      g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + (fx - sx) * p, sy + (fy - sy) * p); g.stroke();
      runner(g, sx + (fx - sx) * p, sy + (fy - sy) * p, Math.max(11, e.ar * 0.075 * e.spread), COLORS[s], Math.atan2(fy - sy, fx - sx), this.steps[s] * 1.6, this.stun[s] > 0);
    });
  }
}

/* ---------------- Cannon Duel ---------------- */
class CannonDuel extends Mini {
  static labels = ["FIRE"];
  init() {
    const e = this.e;
    this.size = e.ar * 0.17 * Math.max(0.7, e.spread);
    this.c = this.seats.map((s) => { const a = e.seat[s].angle; return { x: e.cx + Math.cos(a) * e.ar * 0.8, y: e.cy + Math.sin(a) * e.ar * 0.8, hp: 3, aim: a + Math.PI + rand(-1, 1), spin: rand(1, 1.4) * (Math.random() < 0.5 ? 1 : -1), charge: -1, reload: 0 }; });
    this.score = this.c.map((c) => c.hp);
    this.shells = []; this.booms = []; this.wind = 0; this.windT = 0; this.left = 70;
  }
  active(s) { return this.c[s].reload <= 0 || this.c[s].charge >= 0; }
  press(s) { const c = this.c[s]; if (c.reload <= 0) c.charge = 0; }
  release(s) {
    const c = this.c[s];
    if (c.charge < 0) return;
    const p = 0.25 + c.charge * 0.75, R = this.e.ar * 1.7 * p;
    const tx = c.x + Math.cos(c.aim) * R + this.wind * this.e.ar * 0.45 * p, ty = c.y + Math.sin(c.aim) * R;
    this.shells.push({ s, fx: c.x + Math.cos(c.aim) * this.size, fy: c.y + Math.sin(c.aim) * this.size, tx, ty, t: 0 });
    c.charge = -1; c.reload = 1.1; sfx("pop");
  }
  bot(s) {
    const c = this.c[s], a = this.ai(s);
    if (c.charge < 0 && c.reload > 0) return;
    if (a.tgt == null || this.out[a.tgt]) { const others = this.alive().filter((o) => o !== s); if (!others.length) return; a.tgt = pick(others); }
    const t = this.c[a.tgt];
    // allow for the wind: aim at a point upwind of the target
    const d0 = dist(c.x, c.y, t.x, t.y), p0 = clamp((d0 / (this.e.ar * 1.7) - 0.25) / 0.75, 0, 1);
    const ax = t.x - this.wind * this.e.ar * 0.45 * (0.25 + 0.75 * p0), ay = t.y;
    const d = dist(c.x, c.y, ax, ay), want = Math.atan2(ay - c.y, ax - c.x);
    if (a.noise == null) a.noise = rand(-0.07, 0.07);
    const p = clamp((d / (this.e.ar * 1.7) - 0.25) / 0.75, 0, 1) + a.noise;
    if (c.charge < 0) {
      // start charging so the barrel swings onto the target just as the charge is right
      let lead = angDiff(want, c.aim) / c.spin;
      if (lead < 0) lead += (Math.PI * 2) / Math.abs(c.spin);
      if (Math.abs(lead - p * 1.1) < 0.08) this.hold(s, 0, true);
    } else if (c.charge >= p || c.charge >= 1) { this.hold(s, 0, false); a.tgt = null; a.noise = null; }
  }
  update(dt) {
    const e = this.e;
    this.left -= dt;
    if (this.left <= 0) { this.score = this.c.map((c) => c.hp); return this.endByScore("Time’s up"); }
    this.windT -= dt;
    if (this.windT <= 0) { this.wind = rand(-1, 1); this.windT = 6; }
    this.c.forEach((c, s) => {
      if (this.out[s]) return;
      c.aim += c.spin * dt; c.reload -= dt;
      if (c.charge >= 0) c.charge = Math.min(1, c.charge + dt / 1.1);
    });
    this.shells.forEach((sh) => { sh.t += dt / 0.7; });
    this.shells.filter((sh) => sh.t >= 1).forEach((sh) => {
      this.c.forEach((c, s) => {
        if (s === sh.s || this.out[s]) return;
        if (dist(c.x, c.y, sh.tx, sh.ty) < e.ar * 0.2) { c.hp--; this.score[s] = c.hp; this.status[s] = "HIT"; sfx("hit"); buzz(60); if (c.hp <= 0) this.knockOut(s); }
      });
      this.booms.push({ x: sh.tx, y: sh.ty, t: 1 });
    });
    this.shells = this.shells.filter((sh) => sh.t < 1);
    this.booms = this.booms.map((b) => ({ ...b, t: b.t - dt / 0.5 })).filter((b) => b.t > 0);
  }
  draw(g) {
    const e = this.e;
    g.beginPath(); g.arc(e.cx, e.cy, e.ar * 1.02, 0, Math.PI * 2); g.fillStyle = "#1E2A1E"; g.fill();
    g.strokeStyle = "#2B3B2B"; g.lineWidth = 2; for (let i = 0; i < 14; i++) { const a = i * 2.4, d = (i * 37) % (e.ar * 0.9); g.beginPath(); g.moveTo(e.cx + Math.cos(a) * d, e.cy + Math.sin(a) * d); g.lineTo(e.cx + Math.cos(a) * d + 4, e.cy + Math.sin(a) * d - 6); g.stroke(); }
    this.c.forEach((c, s) => {
      if (this.out[s]) { boom(g, c.x, c.y, this.size * 0.7, 0.25); return; }
      const back = Math.atan2(c.y - e.cy, c.x - e.cx);
      castle(g, c.x + Math.cos(back) * this.size * 0.95, c.y + Math.sin(back) * this.size * 0.95, this.size * 0.9, COLORS[s], c.hp, 3, e.clock + s);
      cannon(g, c.x, c.y, c.aim, this.size * 0.68, COLORS[s], c.charge);
    });
    this.shells.forEach((sh) => {
      const x = sh.fx + (sh.tx - sh.fx) * sh.t, y = sh.fy + (sh.ty - sh.fy) * sh.t, hgt = Math.sin(sh.t * Math.PI) * 30;
      cannonball(g, x, y - hgt, 5 + Math.sin(sh.t * Math.PI) * 4, hgt);
    });
    this.booms.forEach((b) => boom(g, b.x, b.y, e.ar * 0.2, b.t));
    e.both(g, () => e.text(g, "WIND " + (this.wind < -0.1 ? "◀".repeat(Math.ceil(-this.wind * 3)) : this.wind > 0.1 ? "▶".repeat(Math.ceil(this.wind * 3)) : "–"), e.cx, e.cy + e.ar * 0.12, { size: 13, color: MUTED, spacing: 2 }));
  }
}

/* ---------------- Curling Penguins ---------------- */
class Curling extends Mini {
  static labels = ["SLIDE"];
  init() {
    this.peng = []; this.left = this.seats.map(() => 2); this.charge = this.seats.map(() => -1); this.r = this.e.ar * 0.075 * Math.max(0.75, this.e.spread); this.timer = 30;
    this.score = this.left;
  }
  start(s) { const e = this.e, a = e.seat[s].angle; return [e.cx + Math.cos(a) * e.ar * 1.02, e.cy + Math.sin(a) * e.ar * 1.02, a]; }
  power(s) { return 0.5 - 0.5 * Math.cos((this.charge[s] * Math.PI * 2) / 1.4); }
  active(s) { return this.left[s] > 0; }
  press(s) { if (this.left[s] > 0) this.charge[s] = 0; }
  release(s) {
    if (this.charge[s] < 0) return;
    const pw = this.power(s), [x, y, a] = this.start(s), sp = this.e.ar * (0.6 + pw * 2.4), dev = rand(-0.08, 0.08);
    this.peng.push({ s, x, y, vx: -Math.cos(a + dev) * sp, vy: -Math.sin(a + dev) * sp, face: a + Math.PI });
    this.left[s]--; this.charge[s] = -1; sfx("blip");
  }
  bot(s, dt) {
    const a = this.ai(s);
    if (this.left[s] <= 0) return;
    if (this.charge[s] < 0) { a.t -= dt; if (a.t <= 0 && !this.peng.some((p) => Math.hypot(p.vx, p.vy) > 1 && p.s === s)) { a.want = clamp(0.19 + rand(-0.05, 0.07), 0.05, 0.9); a.rising = true; this.hold(s, 0, true); } return; }
    const pw = this.power(s);
    if (pw >= a.want && this.charge[s] < 0.7) { this.hold(s, 0, false); a.t = rand(1.5, 4); }
    else if (this.charge[s] > 1.4) this.hold(s, 0, false);
  }
  update(dt) {
    const e = this.e;
    this.timer -= dt;
    this.charge = this.charge.map((c) => (c < 0 ? c : c + dt));
    for (const p of this.peng) {
      p.x += p.vx * dt; p.y += p.vy * dt;
      const sp = Math.hypot(p.vx, p.vy), dec = e.ar * 0.55 * dt;
      if (sp <= dec) { p.vx = p.vy = 0; } else { p.vx -= (p.vx / sp) * dec; p.vy -= (p.vy / sp) * dec; p.face = Math.atan2(p.vy, p.vx); }
    }
    for (let i = 0; i < this.peng.length; i++) for (let j = i + 1; j < this.peng.length; j++) {
      const a = this.peng[i], b = this.peng[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
      if (d < this.r * 2) {
        const nx = dx / d, ny = dy / d, over = this.r * 2 - d;
        a.x -= nx * over / 2; a.y -= ny * over / 2; b.x += nx * over / 2; b.y += ny * over / 2;
        const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (rel > 0) { a.vx -= rel * nx; a.vy -= rel * ny; b.vx += rel * nx; b.vy += rel * ny; sfx("hit"); }
      }
    }
    this.peng = this.peng.filter((p) => dist(p.x, p.y, e.cx, e.cy) < e.ar * 1.12 || (Math.hypot(p.vx, p.vy) > 0 && dist(p.x, p.y, e.cx, e.cy) < e.ar * 1.3));
    const moving = this.peng.some((p) => Math.hypot(p.vx, p.vy) > 1);
    const allThrown = this.left.every((l) => l === 0) && this.charge.every((c) => c < 0);
    if ((allThrown || this.timer <= 0) && !moving) {
      if (!this.peng.length) return this.end([], "Nobody stayed in");
      const best = Math.min(...this.peng.map((p) => dist(p.x, p.y, e.cx, e.cy)));
      this.end([this.peng.find((p) => dist(p.x, p.y, e.cx, e.cy) === best).s], "Closest to the centre");
    }
  }
  draw(g) {
    const e = this.e;
    g.beginPath(); g.arc(e.cx, e.cy, e.ar * 1.08, 0, Math.PI * 2); g.fillStyle = "#DCEBF5"; g.fill();
    [[1, "#9CC7E6"], [0.8, "#DCEBF5"], [0.6, "#4D8DFF"], [0.4, "#DCEBF5"], [0.22, "#FF5A4E"], [0.08, "#DCEBF5"]].forEach(([k, c]) => { g.beginPath(); g.arc(e.cx, e.cy, e.ar * k, 0, Math.PI * 2); g.fillStyle = c; g.fill(); });
    this.peng.forEach((p) => penguin(g, p.x, p.y, this.r, COLORS[p.s], p.face, Math.hypot(p.vx, p.vy) > 1));
    this.seats.forEach((s) => {
      const [x, y, a] = this.start(s);
      if (this.left[s] > 0 && this.charge[s] < 0) penguin(g, x - Math.cos(a) * this.r * 0.4, y - Math.sin(a) * this.r * 0.4, this.r * 0.85, COLORS[s], a + Math.PI, false);
      if (this.charge[s] < 0) return;
      const pw = this.power(s);
      g.strokeStyle = COLORS[s]; g.lineWidth = 8; g.lineCap = "round";
      g.beginPath(); g.moveTo(x, y); g.lineTo(x - Math.cos(a) * e.ar * 0.55 * pw, y - Math.sin(a) * e.ar * 0.55 * pw); g.stroke();
    });
  }
}

/* ---------------- Hungry Hippos ---------------- */
const SNACKS = ["donut", "melon", "cherry"];
class Hippos extends Mini {
  static labels = ["CHOMP"];
  init() { this.score = this.seats.map(() => 0); this.snacks = []; this.chomp = this.seats.map(() => 0); this.cool = this.seats.map(() => 0); this.left = 30; this.spawn = 0; this.mr = this.e.ar * 0.24 * this.e.spread; }
  mouth(s) { const e = this.e, a = e.seat[s].angle; return [e.cx + Math.cos(a) * e.ar * 0.8, e.cy + Math.sin(a) * e.ar * 0.8]; }
  active(s) { return this.cool[s] <= 0; }
  inMouth(s) { const [mx, my] = this.mouth(s); return this.snacks.filter((k) => dist(k.x, k.y, mx, my) < this.mr); }
  press(s) {
    if (this.cool[s] > 0) return;
    this.cool[s] = 0.45; this.chomp[s] = 0.25;
    const got = this.inMouth(s);
    if (!got.length) return;
    const pts = got.reduce((t, k) => t + (k.kind === "chilli" ? -2 : 1), 0);
    this.snacks = this.snacks.filter((k) => !got.includes(k));
    this.score[s] += pts; this.status[s] = (pts > 0 ? "+" : "") + pts; sfx(pts > 0 ? "blip" : "hit");
  }
  bot(s) {
    if (this.cool[s] > 0) return;
    const got = this.inMouth(s);
    if (got.length && got.reduce((t, k) => t + (k.kind === "chilli" ? -2 : 1), 0) > 0 && Math.random() < 0.25) this.tap(s);
  }
  update(dt) {
    const e = this.e;
    this.left -= dt;
    if (this.left <= 0) return this.endByScore();
    this.spawn -= dt;
    if (this.spawn <= 0 && this.snacks.length < 7 + this.n) {
      const a = rand(0, 6.28), sp = e.ar * rand(0.5, 0.9);
      this.snacks.push({ x: e.cx, y: e.cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, kind: Math.random() < 0.2 ? "chilli" : pick(SNACKS), spin: rand(0, 6), vs: rand(-3, 3) });
      this.spawn = rand(0.3, 0.8);
    }
    for (const k of this.snacks) {
      k.x += k.vx * dt; k.y += k.vy * dt; k.spin += k.vs * dt;
      const dx = k.x - e.cx, dy = k.y - e.cy, d = Math.hypot(dx, dy);
      if (d > e.ar * 0.95) { const nx = dx / d, ny = dy / d, dot = k.vx * nx + k.vy * ny; k.vx -= 2 * dot * nx; k.vy -= 2 * dot * ny; k.x = e.cx + nx * e.ar * 0.94; k.y = e.cy + ny * e.ar * 0.94; }
    }
    this.chomp = this.chomp.map((c) => Math.max(0, c - dt)); this.cool = this.cool.map((c) => Math.max(0, c - dt));
  }
  draw(g) {
    const e = this.e;
    g.beginPath(); g.arc(e.cx, e.cy, e.ar, 0, Math.PI * 2); g.fillStyle = "#2A3550"; g.fill();
    g.lineWidth = 8; g.strokeStyle = "#3A4A70"; g.stroke();
    this.snacks.forEach((k) => snack(g, k.x, k.y, e.ar * 0.05, k.kind, k.spin));
    this.seats.forEach((s) => {
      const [mx, my] = this.mouth(s), a = e.seat[s].angle, open = this.chomp[s] > 0 ? 0 : 0.6 + Math.sin(e.clock * 5 + s) * 0.15;
      hippo(g, mx + Math.cos(a) * this.mr * 0.9, my + Math.sin(a) * this.mr * 0.9, a + Math.PI, this.mr * 1.05, COLORS[s], open);
    });
    e.both(g, () => e.text(g, Math.ceil(this.left) + "s · red chillies −2", e.cx, e.cy + 14, { size: 12, color: MUTED, spacing: 1 }));
  }
}

export const ARCADE = [
  { id: "tug", title: "Tug of War", cat: "Arcade", tag: "Mash to drag the knot to your side.", Game: TugOfWar,
    rules: ["Every tap pulls the knot towards you.", "Drag it over the dashed line on your side to win.", "With more players, it’s a many-way rope."] },
  { id: "cycles", title: "Light Cycles", cat: "Arcade", tag: "Turn left and right. Don’t hit a trail.", Game: LightCycles,
    rules: ["Your bike leaves a trail behind it.", "Left button turns anticlockwise, right button turns clockwise.", "Hit a wall or any trail and you’re out. Last one riding wins."] },
  { id: "sumo", title: "Sumo", cat: "Arcade", tag: "Your wrestler spins. Tap to charge the way they face.", Game: Sumo,
    rules: ["Your wrestler spins on the spot. Their eyes show where they’re facing.", "Tap to charge that way and knock others off.", "The ring keeps shrinking. Last one in wins."] },
  { id: "pong", title: "Four-Way Pong", cat: "Arcade", tag: "Defend your side of the box. Three lives.", Game: Pong, max: 4,
    rules: ["Each player defends one side of the box with a paddle.", "Hold the arrows to slide your paddle.", "Let the ball past and you lose a life. Lose 3 and your side becomes a wall."] },
  { id: "sprint", title: "Sprint", cat: "Arcade", tag: "Alternate your two buttons to run. Don’t double-tap.", Game: Sprint,
    rules: ["Tap your L and R buttons one after the other to run.", "Tap the same one twice in a row and you trip for a moment.", "First to the middle wins."] },
  { id: "cannon", title: "Cannon Duel", cat: "Arcade", tag: "Hold to charge, let go to fire. Mind the wind.", Game: CannonDuel, max: 6,
    rules: ["Your cannon swings round on its own.", "Hold to charge, let go to fire where it’s pointing. Longer hold, longer shot.", "Wind pushes your shots sideways. Three hits and your castle’s gone."] },
  { id: "curling", title: "Curling Penguins", cat: "Arcade", tag: "Slide your penguins closest to the centre.", Game: Curling, max: 6,
    rules: ["You get 2 penguins.", "Hold to charge (the power goes up and down), let go to slide. Gentle wins.", "Knock others away if you like. Closest penguin to the centre wins."] },
  { id: "hippos", title: "Hungry Hippos", cat: "Arcade", tag: "Chomp the snacks that roll into your mouth.", Game: Hippos,
    rules: ["Snacks bounce around the middle.", "Tap to chomp when they’re in front of your hippo.", "Snacks +1, red chillies −2. Most points after 30 seconds wins."] },
];
