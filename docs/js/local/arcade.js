import { Mini, COLORS, INK, MUTED, LINE, rand, randi, pick, clamp, dist, sfx, buzz } from "./engine.js";

/* ---------------- Tug of War ---------------- */
class TugOfWar extends Mini {
  static labels = ["PULL"];
  init() { this.k = { x: this.e.cx, y: this.e.cy, vx: 0, vy: 0 }; this.left = 25; }
  dirTo(s) { const e = this.e, st = e.seat[s]; const d = Math.hypot(st.hx - e.cx, st.hy - e.cy); return [(st.hx - e.cx) / d, (st.hy - e.cy) / d]; }
  press(s) {
    const [dx, dy] = this.dirTo(s), f = this.e.ar * 0.11;
    this.k.vx += dx * f; this.k.vy += dy * f; sfx("blip");
  }
  leader() {
    const e = this.e, a = Math.atan2(this.k.y - e.cy, this.k.x - e.cx);
    let best = 0, bd = 9;
    this.seats.forEach((s) => { let d = Math.abs(Math.atan2(Math.sin(a - e.seat[s].angle), Math.cos(a - e.seat[s].angle))); if (d < bd) { bd = d; best = s; } });
    return best;
  }
  update(dt) {
    const e = this.e, k = this.k;
    k.x += k.vx * dt; k.y += k.vy * dt;
    k.vx *= Math.exp(-3 * dt); k.vy *= Math.exp(-3 * dt);
    this.left -= dt;
    const d = dist(k.x, k.y, e.cx, e.cy);
    if (d > e.ar * 0.9) return this.end([this.leader()]);
    if (this.left <= 0) return d < e.ar * 0.05 ? this.end([]) : this.end([this.leader()], "Time’s up");
  }
  draw(g) {
    const e = this.e, k = this.k;
    g.beginPath(); g.arc(e.cx, e.cy, e.ar * 0.9, 0, Math.PI * 2); g.strokeStyle = LINE; g.lineWidth = 2; g.setLineDash([8, 10]); g.stroke(); g.setLineDash([]);
    this.seats.forEach((s) => {
      const st = e.seat[s];
      g.strokeStyle = "#8A5A2B"; g.lineWidth = 8; g.lineCap = "round";
      g.beginPath(); g.moveTo(k.x, k.y); g.lineTo(st.hx, st.hy); g.stroke();
    });
    g.beginPath(); g.arc(k.x, k.y, e.ar * 0.11, 0, Math.PI * 2); g.fillStyle = "#ECECEF"; g.fill();
    g.beginPath(); g.arc(k.x, k.y, e.ar * 0.05, 0, Math.PI * 2); g.fillStyle = COLORS[this.leader()]; g.fill();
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
      const st = e.seat[s];
      const sxRel = e.n === 2 ? 0.35 : st.side === "L" ? 0.18 : 0.62;
      const [x, y] = e.toScreen(s, e.w * sxRel, e.h * 0.74);
      const dy = e.layout[s].rot ? 1 : -1;
      return { x: Math.floor(x / this.c), y: Math.floor(y / this.c), dx: 0, dy, q: [] };
    });
    this.bikes.forEach((b, s) => this.mark(b.x, b.y, s));
    this.step = 0; this.rate = 0.09;
  }
  mark(x, y, s) { this.grid[y * this.cols + x] = s; }
  press(s, b) {
    const k = this.bikes[s];
    if (k.q.length < 2) k.q.push(b);
    sfx("blip");
  }
  update(dt) {
    this.step += dt;
    if (this.step < this.rate) return;
    this.step = 0; this.rate = Math.max(0.055, this.rate - 0.0006);
    const moves = [];
    this.alive().forEach((s) => {
      const k = this.bikes[s];
      const t = k.q.shift();
      if (t === 0) [k.dx, k.dy] = [k.dy, -k.dx];
      else if (t === 1) [k.dx, k.dy] = [-k.dy, k.dx];
      moves.push([s, k.x + k.dx, k.y + k.dy]);
    });
    const dead = new Set();
    moves.forEach(([s, x, y]) => {
      if (x < 0 || y < 0 || x >= this.cols || y >= this.rows || this.grid[y * this.cols + x] !== -1) dead.add(s);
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
      g.fillStyle = COLORS[s]; g.globalAlpha = this.out[s] ? 0.3 : 0.85;
      g.fillRect((i % this.cols) * c, Math.floor(i / this.cols) * c, c - 1, c - 1);
    }
    g.globalAlpha = 1;
    this.bikes.forEach((k, s) => {
      if (this.out[s]) return;
      g.fillStyle = "#FFFFFF"; g.fillRect(k.x * c - 2, k.y * c - 2, c + 3, c + 3);
    });
  }
}

/* ---------------- Sumo ---------------- */
class Sumo extends Mini {
  static labels = ["DASH"];
  init() {
    const e = this.e;
    this.plat = e.ar; this.left = 50;
    this.r = e.ar * 0.11;
    this.b = this.seats.map((s) => {
      const a = e.seat[s].angle;
      return { x: e.cx + Math.cos(a) * e.ar * 0.5, y: e.cy + Math.sin(a) * e.ar * 0.5, vx: 0, vy: 0, aim: rand(0, 6.28), spin: rand(2.6, 3.4) * (Math.random() < 0.5 ? 1 : -1), cool: 0 };
    });
  }
  press(s) {
    const b = this.b[s];
    if (b.cool > 0) return;
    b.vx += Math.cos(b.aim) * this.e.ar * 2.6; b.vy += Math.sin(b.aim) * this.e.ar * 2.6; b.cool = 0.5; sfx("blip");
  }
  update(dt) {
    const e = this.e;
    this.left -= dt;
    this.plat = Math.max(e.ar * 0.42, this.plat - e.ar * 0.016 * dt);
    const al = this.alive();
    al.forEach((s) => {
      const b = this.b[s];
      b.aim += b.spin * dt; b.cool -= dt;
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.vx *= Math.exp(-2.4 * dt); b.vy *= Math.exp(-2.4 * dt);
    });
    for (let i = 0; i < al.length; i++) for (let j = i + 1; j < al.length; j++) {
      const a = this.b[al[i]], c = this.b[al[j]];
      const dx = c.x - a.x, dy = c.y - a.y, d = Math.hypot(dx, dy) || 1;
      if (d < this.r * 2) {
        const nx = dx / d, ny = dy / d, over = this.r * 2 - d;
        a.x -= nx * over / 2; a.y -= ny * over / 2; c.x += nx * over / 2; c.y += ny * over / 2;
        const rel = (a.vx - c.vx) * nx + (a.vy - c.vy) * ny;
        if (rel > 0) { const imp = rel * 1.25; a.vx -= imp * nx; a.vy -= imp * ny; c.vx += imp * nx; c.vy += imp * ny; sfx("hit"); }
      }
    }
    al.forEach((s) => { const b = this.b[s]; if (dist(b.x, b.y, e.cx, e.cy) > this.plat) { this.knockOut(s); this.status[s] = "RING OUT"; } });
    if (this.left <= 0 && !e.result) {
      const al2 = this.alive();
      const best = Math.min(...al2.map((s) => dist(this.b[s].x, this.b[s].y, e.cx, e.cy)));
      this.end(al2.filter((s) => dist(this.b[s].x, this.b[s].y, e.cx, e.cy) === best), "Closest to the middle");
    }
  }
  draw(g) {
    const e = this.e;
    g.beginPath(); g.arc(e.cx, e.cy + 6, this.plat, 0, Math.PI * 2); g.fillStyle = "#000"; g.fill();
    g.beginPath(); g.arc(e.cx, e.cy, this.plat, 0, Math.PI * 2); g.fillStyle = "#2A2A32"; g.fill();
    g.lineWidth = 3; g.strokeStyle = "#FFC93C"; g.stroke();
    this.seats.forEach((s) => {
      if (this.out[s]) return;
      const b = this.b[s];
      g.beginPath(); g.arc(b.x, b.y, this.r, 0, Math.PI * 2); g.fillStyle = COLORS[s]; g.fill();
      g.strokeStyle = "#FFFFFF"; g.lineWidth = 4; g.lineCap = "round";
      g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(b.x + Math.cos(b.aim) * this.r * 1.7, b.y + Math.sin(b.aim) * this.r * 1.7); g.stroke();
    });
  }
}

/* ---------------- Four-Way Pong ---------------- */
class Pong extends Mini {
  static buttons = 2;
  init() {
    const e = this.e;
    this.S = Math.min(e.w - 28, e.h - 4 * (e.R + e.pad) - 10, 520);
    this.x0 = e.cx - this.S / 2; this.y0 = e.cy - this.S / 2;
    // side each seat defends and which way its A button moves the paddle
    this.side = ["bottom", "top", "left", "right"];
    this.dirA = [-1, 1, 1, -1];
    this.p = this.seats.map(() => 0.5);
    this.lives = this.seats.map(() => 3);
    this.score = this.lives;
    this.len = 0.28; this.left = 120;
    this.serve();
  }
  label(s, b) {
    const side = this.side[s];
    if (side === "bottom" || side === "top") return b ? "▶" : "◀";
    return b ? "▼" : "▲";
  }
  serve() {
    const al = this.alive();
    const target = pick(al);
    const ang = { bottom: Math.PI / 2, top: -Math.PI / 2, left: Math.PI, right: 0 }[this.side[target]] + rand(-0.6, 0.6);
    this.ball = { x: 0.5, y: 0.5, vx: Math.cos(ang) * 0.5, vy: Math.sin(ang) * 0.5, wait: 0.8 };
  }
  isPlayer(side) { const s = this.side.indexOf(side); return s >= 0 && s < this.n && !this.out[s] ? s : -1; }
  update(dt) {
    this.left -= dt;
    if (this.left <= 0) return this.endByScore("Time’s up");
    const sp = 1.1 * dt;
    this.seats.forEach((s) => {
      if (this.out[s]) return;
      const h = this.e.held[s];
      const d = (h[0] ? this.dirA[s] : 0) + (h[1] ? -this.dirA[s] : 0);
      this.p[s] = clamp(this.p[s] + d * sp, this.len / 2, 1 - this.len / 2);
    });
    const b = this.ball;
    if (b.wait > 0) { b.wait -= dt; return; }
    b.x += b.vx * dt; b.y += b.vy * dt;
    const r = 0.022;
    const hitSide = (side, pos) => {
      const s = this.isPlayer(side);
      if (s < 0) return "wall";
      return Math.abs(pos - this.p[s]) <= this.len / 2 + r ? "paddle" : "miss";
    };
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
        const s = this.isPlayer(side), off = (pos - this.p[s]) / (this.len / 2);
        const spd = Math.hypot(b.vx, b.vy) * 1.06;
        if (axis === "y") { b.vx += off * 0.25; } else { b.vy += off * 0.25; }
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
    const edge = { bottom: [x0, y0 + S, x0 + S, y0 + S], top: [x0, y0, x0 + S, y0], left: [x0, y0, x0, y0 + S], right: [x0 + S, y0, x0 + S, y0 + S] };
    for (const side of Object.keys(edge)) {
      const s = this.isPlayer(side);
      const [a, b, c, d] = edge[side];
      g.strokeStyle = s >= 0 ? COLORS[s] : LINE; g.globalAlpha = s >= 0 ? 0.35 : 1; g.lineWidth = s >= 0 ? 2 : 6;
      g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); g.globalAlpha = 1;
      if (s >= 0) {
        const L = this.len * S, P = this.p[s] * S, t = 10;
        g.fillStyle = COLORS[s];
        if (side === "bottom") g.fillRect(x0 + P - L / 2, y0 + S - t, L, t);
        if (side === "top") g.fillRect(x0 + P - L / 2, y0, L, t);
        if (side === "left") g.fillRect(x0, y0 + P - L / 2, t, L);
        if (side === "right") g.fillRect(x0 + S - t, y0 + P - L / 2, t, L);
      }
    }
    const b = this.ball;
    g.fillStyle = "#FFFFFF"; g.beginPath(); g.arc(x0 + b.x * S, y0 + b.y * S, S * 0.022, 0, Math.PI * 2); g.fill();
  }
}

/* ---------------- Sprint ---------------- */
class Sprint extends Mini {
  static buttons = 2;
  static labels = ["L", "R"];
  init() { this.p = this.seats.map(() => 0); this.last = this.seats.map(() => -1); this.stun = this.seats.map(() => 0); }
  press(s, b) {
    if (this.stun[s] > 0) return;
    if (b === this.last[s]) { this.stun[s] = 0.7; this.status[s] = "TRIPPED"; sfx("hit"); this.last[s] = -1; return; }
    this.last[s] = b; this.p[s] += 0.022; this.status[s] = "";
    if (this.p[s] >= 1) this.end([s]);
  }
  update(dt) { this.stun = this.stun.map((t, s) => { const n = Math.max(0, t - dt); if (t > 0 && n === 0) this.status[s] = ""; return n; }); }
  draw(g) {
    const e = this.e;
    g.beginPath(); g.arc(e.cx, e.cy, e.ar * 0.14, 0, Math.PI * 2); g.fillStyle = "#FFC93C"; g.fill();
    e.both(g, () => e.text(g, "FINISH", e.cx, e.cy + e.ar * 0.24, { size: 13, color: "#FFC93C" }));
    this.seats.forEach((s) => {
      const st = e.seat[s], fx = e.cx + (st.hx - e.cx) * 0.18, fy = e.cy + (st.hy - e.cy) * 0.18;
      const sx = st.hx + (e.cx - st.hx) * 0.18, sy = st.hy + (e.cy - st.hy) * 0.18;
      g.strokeStyle = LINE; g.lineWidth = 14; g.lineCap = "round";
      g.beginPath(); g.moveTo(sx, sy); g.lineTo(fx, fy); g.stroke();
      const p = Math.min(1, this.p[s]);
      g.strokeStyle = COLORS[s]; g.lineWidth = 14;
      g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + (fx - sx) * p, sy + (fy - sy) * p); g.stroke();
      g.beginPath(); g.arc(sx + (fx - sx) * p, sy + (fy - sy) * p, 13, 0, Math.PI * 2); g.fillStyle = this.stun[s] > 0 ? "#555" : "#FFFFFF"; g.fill();
    });
  }
}

/* ---------------- Cannon Duel ---------------- */
class CannonDuel extends Mini {
  static labels = ["FIRE"];
  init() {
    const e = this.e;
    this.c = this.seats.map((s) => { const a = e.seat[s].angle; return { x: e.cx + Math.cos(a) * e.ar * 0.78, y: e.cy + Math.sin(a) * e.ar * 0.78, hp: 3, aim: a + Math.PI + rand(-1, 1), spin: rand(1, 1.4) * (Math.random() < 0.5 ? 1 : -1), charge: -1, reload: 0 }; });
    this.score = this.c.map((c) => c.hp);
    this.shells = []; this.wind = 0; this.windT = 0; this.left = 70;
  }
  press(s) { const c = this.c[s]; if (c.reload <= 0) c.charge = 0; }
  release(s) {
    const c = this.c[s];
    if (c.charge < 0) return;
    const p = 0.25 + c.charge * 0.75, R = this.e.ar * 1.7 * p;
    const tx = c.x + Math.cos(c.aim) * R + this.wind * this.e.ar * 0.45 * p, ty = c.y + Math.sin(c.aim) * R;
    this.shells.push({ s, fx: c.x, fy: c.y, tx, ty, t: 0 });
    c.charge = -1; c.reload = 1.1; sfx("pop");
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
      this.booms = (this.booms || []).concat([{ x: sh.tx, y: sh.ty, t: 0.4 }]);
    });
    this.shells = this.shells.filter((sh) => sh.t < 1);
    this.booms = (this.booms || []).map((b) => ({ ...b, t: b.t - dt })).filter((b) => b.t > 0);
  }
  draw(g) {
    const e = this.e;
    g.beginPath(); g.arc(e.cx, e.cy, e.ar * 1.02, 0, Math.PI * 2); g.fillStyle = "#17171C"; g.fill();
    this.c.forEach((c, s) => {
      if (this.out[s]) return;
      g.fillStyle = COLORS[s];
      g.fillRect(c.x - e.ar * 0.1, c.y - e.ar * 0.1, e.ar * 0.2, e.ar * 0.2);
      g.strokeStyle = "#FFFFFF"; g.lineWidth = 5; g.lineCap = "round";
      const L = e.ar * (0.18 + (c.charge > 0 ? c.charge * 0.25 : 0));
      g.beginPath(); g.moveTo(c.x, c.y); g.lineTo(c.x + Math.cos(c.aim) * L, c.y + Math.sin(c.aim) * L); g.stroke();
    });
    this.shells.forEach((sh) => {
      const x = sh.fx + (sh.tx - sh.fx) * sh.t, y = sh.fy + (sh.ty - sh.fy) * sh.t, r = 5 + Math.sin(sh.t * Math.PI) * 8;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = "#ECECEF"; g.fill();
    });
    (this.booms || []).forEach((b) => { g.beginPath(); g.arc(b.x, b.y, e.ar * 0.2, 0, Math.PI * 2); g.fillStyle = `rgba(255,201,60,${b.t})`; g.fill(); });
    e.both(g, () => e.text(g, "WIND " + (this.wind < -0.1 ? "◀ ".repeat(Math.ceil(-this.wind * 3)) : this.wind > 0.1 ? "▶ ".repeat(Math.ceil(this.wind * 3)) : "–"), e.cx, e.cy + e.ar * 0.12, { size: 14, color: MUTED }));
  }
}

/* ---------------- Curling Penguins ---------------- */
class Curling extends Mini {
  static labels = ["SLIDE"];
  init() {
    this.peng = []; this.left = this.seats.map(() => 2); this.charge = this.seats.map(() => -1); this.t = 0; this.r = this.e.ar * 0.075; this.timer = 30;
    this.score = this.left;
  }
  start(s) { const e = this.e, a = e.seat[s].angle; return [e.cx + Math.cos(a) * e.ar * 1.02, e.cy + Math.sin(a) * e.ar * 1.02, a]; }
  press(s) { if (this.left[s] > 0) this.charge[s] = 0; }
  release(s) {
    if (this.charge[s] < 0) return;
    const pw = 0.5 - 0.5 * Math.cos(this.charge[s] * Math.PI * 2 / 1.4);
    const [x, y, a] = this.start(s), sp = this.e.ar * (0.6 + pw * 2.4), dev = rand(-0.08, 0.08);
    this.peng.push({ s, x, y, vx: -Math.cos(a + dev) * sp, vy: -Math.sin(a + dev) * sp });
    this.left[s]--; this.charge[s] = -1; sfx("blip");
  }
  update(dt) {
    const e = this.e;
    this.timer -= dt;
    this.charge = this.charge.map((c) => (c < 0 ? c : c + dt));
    for (const p of this.peng) {
      p.x += p.vx * dt; p.y += p.vy * dt;
      const sp = Math.hypot(p.vx, p.vy), dec = e.ar * 0.55 * dt;
      if (sp <= dec) { p.vx = p.vy = 0; } else { p.vx -= (p.vx / sp) * dec; p.vy -= (p.vy / sp) * dec; }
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
    this.peng = this.peng.filter((p) => dist(p.x, p.y, e.cx, e.cy) < e.ar * 1.12 || Math.hypot(p.vx, p.vy) > 0 && dist(p.x, p.y, e.cx, e.cy) < e.ar * 1.3);
    const moving = this.peng.some((p) => Math.hypot(p.vx, p.vy) > 1);
    const allThrown = this.left.every((l) => l === 0) && this.charge.every((c) => c < 0);
    if ((allThrown || this.timer <= 0) && !moving) {
      if (!this.peng.length) return this.end([], "Nobody stayed in");
      const best = Math.min(...this.peng.map((p) => dist(p.x, p.y, e.cx, e.cy)));
      const w = this.peng.find((p) => dist(p.x, p.y, e.cx, e.cy) === best).s;
      this.end([w], "Closest to the centre");
    }
  }
  draw(g) {
    const e = this.e;
    [[1, "#1B2A44"], [0.66, "#ECECEF"], [0.36, "#FF5A4E"], [0.12, "#ECECEF"]].forEach(([k, c]) => { g.beginPath(); g.arc(e.cx, e.cy, e.ar * k, 0, Math.PI * 2); g.fillStyle = c; g.fill(); });
    this.peng.forEach((p) => {
      g.beginPath(); g.arc(p.x, p.y, this.r, 0, Math.PI * 2); g.fillStyle = "#0D0D10"; g.fill();
      g.beginPath(); g.arc(p.x, p.y, this.r * 0.62, 0, Math.PI * 2); g.fillStyle = COLORS[p.s]; g.fill();
    });
    this.seats.forEach((s) => {
      if (this.charge[s] < 0) return;
      const pw = 0.5 - 0.5 * Math.cos(this.charge[s] * Math.PI * 2 / 1.4);
      const [x, y, a] = this.start(s);
      g.strokeStyle = COLORS[s]; g.lineWidth = 8; g.lineCap = "round";
      g.beginPath(); g.moveTo(x, y); g.lineTo(x - Math.cos(a) * e.ar * 0.5 * pw, y - Math.sin(a) * e.ar * 0.5 * pw); g.stroke();
    });
  }
}

/* ---------------- Hungry Hippos ---------------- */
class Hippos extends Mini {
  static labels = ["CHOMP"];
  init() { this.score = this.seats.map(() => 0); this.snacks = []; this.chomp = this.seats.map(() => 0); this.cool = this.seats.map(() => 0); this.left = 30; this.spawn = 0; }
  mouth(s) { const e = this.e, a = e.seat[s].angle; return [e.cx + Math.cos(a) * e.ar * 0.8, e.cy + Math.sin(a) * e.ar * 0.8]; }
  press(s) {
    if (this.cool[s] > 0) return;
    this.cool[s] = 0.45; this.chomp[s] = 0.22;
    const [mx, my] = this.mouth(s), R = this.e.ar * 0.24;
    let got = 0;
    this.snacks = this.snacks.filter((k) => { if (dist(k.x, k.y, mx, my) < R) { got += k.chilli ? -2 : 1; return false; } return true; });
    if (got) { this.score[s] += got; this.status[s] = (got > 0 ? "+" : "") + got; sfx(got > 0 ? "blip" : "hit"); }
  }
  update(dt) {
    const e = this.e;
    this.left -= dt;
    if (this.left <= 0) return this.endByScore();
    this.spawn -= dt;
    if (this.spawn <= 0 && this.snacks.length < 9) {
      const a = rand(0, 6.28), sp = e.ar * rand(0.5, 0.9);
      this.snacks.push({ x: e.cx, y: e.cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, chilli: Math.random() < 0.2 });
      this.spawn = rand(0.3, 0.8);
    }
    for (const k of this.snacks) {
      k.x += k.vx * dt; k.y += k.vy * dt;
      const dx = k.x - e.cx, dy = k.y - e.cy, d = Math.hypot(dx, dy);
      if (d > e.ar * 0.95) { const nx = dx / d, ny = dy / d, dot = k.vx * nx + k.vy * ny; k.vx -= 2 * dot * nx; k.vy -= 2 * dot * ny; k.x = e.cx + nx * e.ar * 0.94; k.y = e.cy + ny * e.ar * 0.94; }
    }
    this.chomp = this.chomp.map((c) => Math.max(0, c - dt)); this.cool = this.cool.map((c) => Math.max(0, c - dt));
  }
  draw(g) {
    const e = this.e;
    g.beginPath(); g.arc(e.cx, e.cy, e.ar, 0, Math.PI * 2); g.fillStyle = "#17171C"; g.fill();
    this.seats.forEach((s) => {
      const [mx, my] = this.mouth(s), a = e.seat[s].angle, open = this.chomp[s] > 0 ? 0.15 : 0.9;
      g.beginPath(); g.moveTo(mx, my); g.arc(mx, my, e.ar * 0.24, a + Math.PI + open / 2, a + Math.PI - open / 2 + Math.PI * 2); g.closePath();
      g.fillStyle = COLORS[s]; g.globalAlpha = 0.85; g.fill(); g.globalAlpha = 1;
    });
    this.snacks.forEach((k) => {
      g.beginPath(); g.arc(k.x, k.y, e.ar * 0.045, 0, Math.PI * 2); g.fillStyle = k.chilli ? "#FF3B2F" : "#ECECEF"; g.fill();
      if (k.chilli) { g.fillStyle = "#3DDC84"; g.fillRect(k.x - 2, k.y - e.ar * 0.07, 4, e.ar * 0.03); }
    });
    e.both(g, () => e.text(g, Math.ceil(this.left) + "s · red chillies −2", e.cx, e.cy + 14, { size: 13, color: MUTED }));
  }
}

export const ARCADE = [
  { id: "tug", title: "Tug of War", cat: "Arcade", tag: "Mash to drag the knot into your corner.", Game: TugOfWar,
    rules: ["Every tap pulls the knot towards your corner.", "Drag it over the dashed line on your side to win.", "With 4 players, it’s a four-way rope."] },
  { id: "cycles", title: "Light Cycles", cat: "Arcade", tag: "Turn left and right. Don’t hit a trail.", Game: LightCycles,
    rules: ["Your bike leaves a trail behind it.", "Left button turns anticlockwise, right button turns clockwise.", "Hit a wall or any trail and you’re out. Last one riding wins."] },
  { id: "sumo", title: "Sumo", cat: "Arcade", tag: "Your blob spins. Tap to dash the way it’s facing.", Game: Sumo,
    rules: ["Your blob spins on the spot. The white line shows where it’s facing.", "Tap to dash that way and knock others off.", "The ring keeps shrinking. Last one on wins."] },
  { id: "pong", title: "Four-Way Pong", cat: "Arcade", tag: "Defend your side of the box. Three lives.", Game: Pong,
    rules: ["Each player defends one side of the box with a paddle.", "Hold the arrows to slide your paddle.", "Let the ball past and you lose a life. Lose 3 and your side becomes a wall."] },
  { id: "sprint", title: "Sprint", cat: "Arcade", tag: "Alternate your two buttons to run. Don’t double-tap.", Game: Sprint,
    rules: ["Tap your L and R buttons one after the other to run.", "Tap the same one twice in a row and you trip for a moment.", "First to the middle wins."] },
  { id: "cannon", title: "Cannon Duel", cat: "Arcade", tag: "Hold to charge, let go to fire. Mind the wind.", Game: CannonDuel,
    rules: ["Your cannon swings around on its own.", "Hold to charge, let go to fire where it’s pointing. Longer hold, longer shot.", "Wind pushes your shots sideways. Three hits and your castle’s gone."] },
  { id: "curling", title: "Curling Penguins", cat: "Arcade", tag: "Slide your penguins closest to the centre.", Game: Curling,
    rules: ["You get 2 penguins.", "Hold to charge (the power goes up and down), let go to slide.", "Knock others away if you like. Closest penguin to the centre wins."] },
  { id: "hippos", title: "Hungry Hippos", cat: "Arcade", tag: "Chomp the snacks that roll into your mouth.", Game: Hippos,
    rules: ["Snacks bounce around the middle.", "Tap to chomp when they’re in your mouth.", "Snacks +1, red chillies −2. Most points after 30 seconds wins."] },
];
