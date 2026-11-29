import { Mini, COLORS, NAMES, rand, clamp, sfx, buzz } from "./engine.js?v=202611291325";
import { shade } from "./sprites.js?v=202611291325";

// Pool and Snooker for one phone, sharing one table.
// Physics runs in table space: u along the long side (0 at the end you break from),
// v across it. The playing surface is 0..L by 0..W, measured to the cushion noses.
//
// Controls: drag anywhere on the felt to swing the cue (the shot goes towards your finger).
// Then grab the cue (or the white ball), pull back and let go. A ring round the white shows power.

const TAU = Math.PI * 2;
const hyp = Math.hypot;

function closest(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 ? clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1) : 0;
  return [ax + dx * t, ay + dy * t];
}
function segDist(px, py, ax, ay, bx, by) { const [x, y] = closest(px, py, ax, ay, bx, by); return hyp(px - x, py - y); }
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

class Table extends Mini {
  static buttons = 0;
  static raw = true;
  static BALL = 0.034;   // ball radius, as a share of the table's width
  static CORNER = 3.1;   // corner pockets: where the cushion stops, in ball radii from the corner
  static MIDDLE = 2.25;  // middle pockets: half the gap, in ball radii
  static POCKET = 2.05;  // pocket hole radius, in ball radii
  static FELT = "#1B7A4E";
  static CAP = 420;      // the whole game ends after this many seconds
  static CLOCK = 40;     // seconds per shot

  init() {
    this.balls = []; this.pops = []; this.note = null;
    this.turn = this.e.ring[0];
    this.shot = null; this.grab = null; this.inHand = null; this.botPull = 0;
    this.clock = this.constructor.CLOCK; this.capped = this.constructor.CAP;
    this.banner = 1.8; this.time = 0; this.touched = false; this.ang = 0; this.lastClick = 0; this.breakShot = true;
    this.layout();
    this.setup();
    this.aimAtTarget();
    this.say();
  }

  /* ---------- table shape ---------- */
  layout() {
    const e = this.e, C = this.constructor, m = Math.min(96, e.h * 0.17);
    const aw = e.free.w - 20, ah = e.free.h - 2 * m;
    this.vert = ah > aw;
    const long = this.vert ? ah : aw, short = this.vert ? aw : ah;
    this.L = Math.min(long / 1.135, (short * 2) / 1.27) * 0.98;   // the frame adds 0.135 W round every side
    this.W = this.L / 2;
    this.cw = this.W * 0.055; this.rw = this.W * 0.075;
    this.br = this.W * C.BALL;
    const tw = this.vert ? this.W : this.L, th = this.vert ? this.L : this.W;
    this.tx = e.cx - tw / 2; this.ty = e.cy - th / 2; this.tw = tw; this.th = th;
    this.build();
    this.geom();
  }
  geom() {}
  resize() {
    const oL = this.L;
    this.layout();
    const k = this.L / oL;
    for (const b of this.balls) { b.u *= k; b.v *= k; b.vu *= k; b.vv *= k; if (b.sink) { b.sink.u *= k; b.sink.v *= k; } }
  }
  build() {
    const { L, W, br, cw } = this, C = this.constructor;
    const c = C.CORNER * br, h = C.MIDDLE * br, k = br * 0.2;
    this.pr = C.POCKET * br;
    this.pk = [[-k, -k], [L / 2, -br * 1.3], [L + k, -k], [-k, W + k], [L / 2, W + br * 1.3], [L + k, W + k]];
    const jc = cw * 0.95, jm = cw * 0.35;   // how far each cushion's back edge reaches past its nose
    const cush = [];
    for (const [v0, vb] of [[0, -cw], [W, W + cw]]) {
      cush.push([[c - jc, vb], [c, v0], [L / 2 - h, v0], [L / 2 - h - jm, vb]]);
      cush.push([[L / 2 + h + jm, vb], [L / 2 + h, v0], [L - c, v0], [L - c + jc, vb]]);
    }
    for (const [u0, ub] of [[0, -cw], [L, L + cw]]) cush.push([[ub, c - jc], [u0, c], [u0, W - c], [ub, W - c + jc]]);
    this.cush = cush;
    const k0 = cush;
    // the dark openings between cushion ends, one per pocket (same order as this.pk)
    this.throats = [
      [k0[0][1], k0[0][0], k0[4][0], k0[4][1]],
      [k0[0][2], k0[0][3], k0[1][0], k0[1][1]],
      [k0[1][2], k0[1][3], k0[5][0], k0[5][1]],
      [k0[2][1], k0[2][0], k0[4][3], k0[4][2]],
      [k0[2][2], k0[2][3], k0[3][0], k0[3][1]],
      [k0[3][2], k0[3][3], k0[5][3], k0[5][2]],
    ];
    this.segs = cush.flatMap((p) => [[p[0], p[1]], [p[1], p[2]], [p[2], p[3]]]);
  }
  toXY(u, v) { return this.vert ? [this.tx + v, this.ty + this.th - u] : [this.tx + u, this.ty + v]; }
  fromXY(x, y) { return this.vert ? [this.ty + this.th - y, x - this.tx] : [x - this.tx, y - this.ty]; }
  mk(u, v, owner) { return { u, v, vu: 0, vv: 0, owner, in: false, sink: null }; }
  free(u, v, skip) { return !this.balls.some((b) => b !== skip && !b.in && hyp(b.u - u, b.v - v) < this.br * 2.04); }

  /* ---------- turns ---------- */
  myTurn() { return !this.shot && !this.moving() && this.e.phase === "play"; }
  nextOf(s) {
    const r = this.e.ring, i = r.indexOf(s);
    for (let k = 1; k <= r.length; k++) { const x = r[(i + k) % r.length]; if (!this.out[x]) return x; }
    return s;
  }
  startTurn(s, hand) {
    if (s !== this.turn) this.banner = 1.8;
    this.turn = s; this.inHand = hand; this.clock = this.constructor.CLOCK;
    this.touched = false; this.grab = null; this.botPull = 0;
    this.aimAtTarget(); this.say();
  }
  next(hand) { this.startTurn(this.nextOf(this.turn), hand); }
  again() { this.clock = this.constructor.CLOCK; this.aimAtTarget(); this.say(); }
  say() {
    this.seats.forEach((s) => {
      if (s === this.turn) this.status[s] = this.turnText(s);
      else if (!/FOUL|SLOW|OUT|BLACK/.test(this.status[s])) this.status[s] = "";
    });
  }
  slow() { this.status[this.turn] = "TOO SLOW"; this.next(this.slowHand()); }
  slowHand() { return null; }
  aimAtTarget() {
    const c = this.cue;
    if (!c) return;
    const ts = this.balls.filter((b) => !b.in && b !== c && this.legal(b));
    ts.sort((a, b) => hyp(a.u - c.u, a.v - c.v) - hyp(b.u - c.u, b.v - c.v));
    if (ts[0]) this.ang = Math.atan2(ts[0].v - c.v, ts[0].u - c.u);
  }

  /* ---------- input ---------- */
  touch(type, x, y, id) {
    if (type === "down") {
      if (this.grab || !this.myTurn() || this.isBot(this.turn)) return;
      const [u, v] = this.fromXY(x, y), c = this.cue, dc = hyp(u - c.u, v - c.v);
      this.touched = true;
      if (this.inHand && dc < this.br * 3) { this.grab = { id, mode: "move", du: c.u - u, dv: c.v - v }; return; }
      if (dc < this.br * 3 || this.onStick(u, v)) { this.grab = { id, mode: "power", u, v, p: 0 }; return; }
      this.grab = { id, mode: "aim" };
      this.aimAt(u, v);
      return;
    }
    const gr = this.grab;
    if (!gr || gr.id !== id) return;
    const [u, v] = this.fromXY(x, y);
    if (type === "move") {
      if (gr.mode === "aim") this.aimAt(u, v);
      else if (gr.mode === "move") this.placeCue(u + gr.du, v + gr.dv);
      else {
        const p = clamp(-((u - gr.u) * Math.cos(this.ang) + (v - gr.v) * Math.sin(this.ang)) / (this.L * 0.3), 0, 1);
        if (Math.floor(p * 10) !== Math.floor(gr.p * 10)) buzz(5);
        gr.p = p;
      }
    } else {
      this.grab = null;
      if (gr.mode === "power" && gr.p > 0.03 && this.myTurn()) this.fire(gr.p);
    }
  }
  aimAt(u, v) { const c = this.cue; if (hyp(u - c.u, v - c.v) > this.br * 0.6) this.ang = Math.atan2(v - c.v, u - c.u); }
  onStick(u, v) {
    const c = this.cue, du = Math.cos(this.ang), dv = Math.sin(this.ang), a = this.br * 1.5, b = a + this.L * 0.6;
    return segDist(u, v, c.u - du * a, c.v - dv * a, c.u - du * b, c.v - dv * b) < Math.max(this.br * 2.4, 26);
  }
  handClamp(u, v) {
    const br = this.br;
    u = clamp(u, br, this.L - br); v = clamp(v, br, this.W - br);
    if (this.inHand === "kitchen") u = Math.min(u, this.L * 0.25);
    if (this.inHand === "D") {
      const cu = this.Lb, cv = this.W / 2, r = this.rD;
      u = Math.min(u, cu);
      const d = hyp(u - cu, v - cv);
      if (d > r) { u = cu + ((u - cu) * r) / d; v = cv + ((v - cv) * r) / d; }
    }
    return [u, v];
  }
  placeCue(u, v) {
    [u, v] = this.handClamp(u, v);
    if (!this.free(u, v, this.cue)) return false;
    this.cue.u = u; this.cue.v = v;
    return true;
  }
  respot(b, u, v) {
    b.in = false; b.sink = null; b.vu = b.vv = 0;
    for (let k = 0; k < 60; k++) {
      const du = k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * this.br * 2.1;
      if (u + du > this.br && u + du < this.L - this.br && this.free(u + du, v, b)) { b.u = u + du; b.v = v; return; }
    }
    b.u = u; b.v = v;
  }
  power(v) { return Math.pow(clamp((v / this.L - 0.2) / 3.0, 0, 1), 1 / 1.4); }
  fire(p) {
    const speed = this.L * (0.2 + 3.0 * Math.pow(p, 1.4));
    this.cue.vu = Math.cos(this.ang) * speed; this.cue.vv = Math.sin(this.ang) * speed;
    this.shot = { by: this.turn, first: null, potted: [] };
    this.shotStart(this.shot);
    this.inHand = null; this.breakShot = false; this.botPull = 0;
    sfx("hit"); buzz(15);
  }
  shotStart() {}

  /* ---------- computer players ---------- */
  bot(s, dt) {
    if (s !== this.turn || !this.myTurn()) return;
    const a = this.ai(s);
    if (!a.plan) { a.wait = (a.wait || 0) + dt; if (a.wait < 0.5) return; a.wait = 0; a.plan = this.planShot(); a.k = 0; return; }
    a.k += dt;
    const d = Math.atan2(Math.sin(a.plan.ang - this.ang), Math.cos(a.plan.ang - this.ang));
    this.ang += d * Math.min(1, dt * 5);
    if (a.k < 1.0) return;
    this.botPull = Math.min(a.plan.p, ((a.k - 1.0) / 0.5) * a.plan.p);
    if (a.k >= 1.6) { this.ang = a.plan.ang; const p = a.plan.p; a.plan = null; this.fire(p); }
  }
  planShot() {
    const c = this.cue;
    if (this.breakShot) return this.breakPlan();
    let best = this.evalPos(), at = [c.u, c.v];
    if (this.inHand) {
      const ou = c.u, ov = c.v;
      for (let i = 0; i < 18; i++) {
        if (!this.placeCue(rand(0, this.L), rand(0, this.W))) continue;
        const b = this.evalPos();
        if (b && (!best || b.score > best.score)) { best = b; at = [c.u, c.v]; }
        c.u = ou; c.v = ov;
      }
      c.u = at[0]; c.v = at[1];
    }
    if (best) return { ang: best.ang + rand(-1, 1) * 0.02, p: clamp(this.power(best.v) * rand(0.95, 1.08), 0.06, 1) };
    const ts = this.balls.filter((b) => !b.in && b !== c && this.legal(b));
    ts.sort((a, b) => hyp(a.u - c.u, a.v - c.v) - hyp(b.u - c.u, b.v - c.v));
    const t = ts.find((b) => !this.blocked(c.u, c.v, b.u, b.v, [c, b])) || ts[0];
    return { ang: t ? Math.atan2(t.v - c.v, t.u - c.u) + rand(-0.03, 0.03) : rand(0, TAU), p: rand(0.3, 0.5) };
  }
  evalPos() {
    const c = this.cue, br = this.br, a = this.L * 0.42;
    let best = null;
    for (const b of this.balls) {
      if (b.in || b === c || !this.legal(b)) continue;
      this.pk.forEach(([pu, pv], i) => {
        const tu = pu - b.u, tv = pv - b.v, td = hyp(tu, tv), nu = tu / td, nv = tv / td;
        if ((i === 1 || i === 4) && Math.abs(nv) < 0.6) return;   // middle pockets only take straight-ish shots
        const gu = b.u - nu * 2 * br, gv = b.v - nv * 2 * br;
        const au = gu - c.u, av = gv - c.v, ad = hyp(au, av);
        if (ad < br) return;
        const cut = (au * nu + av * nv) / ad;
        if (cut < 0.3) return;
        if (this.blocked(c.u, c.v, gu, gv, [c, b]) || this.blocked(b.u, b.v, pu, pv, [c, b])) return;
        const score = cut * 2 - (ad + td) / this.L + this.worth(b) * 0.15;
        if (best && score <= best.score) return;
        const vObj = Math.sqrt(2 * a * td) * 1.3 + this.L * 0.1;
        best = { score, ang: Math.atan2(av, au), v: Math.sqrt((vObj * vObj) / (cut * cut) + 2 * a * ad) * 1.08 };
      });
    }
    return best;
  }
  blocked(u0, v0, u1, v1, skip) { return this.balls.some((b) => !b.in && !skip.includes(b) && segDist(b.u, b.v, u0, v0, u1, v1) < this.br * 2); }
  worth() { return 0; }

  /* ---------- physics ---------- */
  moving() { return this.balls.some((b) => !b.in && (b.vu || b.vv)); }
  update(dt) {
    this.time += dt; this.banner = Math.max(0, this.banner - dt);
    for (const p of this.pops) p.t -= dt;
    this.pops = this.pops.filter((p) => p.t > 0);
    if (this.note) { this.note.t -= dt; if (this.note.t <= 0) this.note = null; }
    for (const b of this.balls) if (b.sink) { b.sink.t -= dt; if (b.sink.t <= 0) b.sink = null; }
    this.capped -= dt;
    if (this.capped <= 0) return this.timeUp();
    this.physics(dt);
    if (this.shot) { if (!this.moving()) { const sh = this.shot; this.shot = null; this.rules(sh); } return; }
    if (!this.grab) this.clock -= dt;
    if (this.clock <= 0) this.slow();
  }
  physics(dt) {
    const live = this.balls.filter((b) => !b.in);
    let vmax = 0;
    for (const b of live) vmax = Math.max(vmax, hyp(b.vu, b.vv));
    if (!vmax) return;
    const br = this.br, D = br * 2, L = this.L, W = this.W;
    const steps = clamp(Math.ceil((vmax * dt) / (br * 0.4)), 1, 80), h = dt / steps;
    for (let k = 0; k < steps; k++) {
      for (const b of live) if (!b.in) { b.u += b.vu * h; b.v += b.vv * h; }
      for (let i = 0; i < live.length; i++) {
        const a = live[i];
        if (a.in) continue;
        for (let j = i + 1; j < live.length; j++) {
          const b = live[j];
          if (b.in) continue;
          const dx = b.u - a.u, dy = b.v - a.v;
          if (Math.abs(dx) > D || Math.abs(dy) > D) continue;
          const d = hyp(dx, dy);
          if (d >= D || d === 0) continue;
          const nx = dx / d, ny = dy / d, over = (D - d) / 2;
          a.u -= nx * over; a.v -= ny * over; b.u += nx * over; b.v += ny * over;
          const rel = (a.vu - b.vu) * nx + (a.vv - b.vv) * ny;
          if (rel <= 0) continue;
          const imp = rel * 0.975;   // restitution 0.95
          a.vu -= imp * nx; a.vv -= imp * ny; b.vu += imp * nx; b.vv += imp * ny;
          if (this.shot && !this.shot.first) { if (a === this.cue) this.shot.first = b; else if (b === this.cue) this.shot.first = a; }
          if (rel > L * 0.08 && this.time - this.lastClick > 0.05) { this.lastClick = this.time; sfx("tick"); }
        }
      }
      for (const b of live) {
        if (b.in) continue;
        if (b.u > br && b.u < L - br && b.v > br && b.v < W - br) continue;
        for (const [[ax, ay], [bx, by]] of this.segs) {
          const [qx, qy] = closest(b.u, b.v, ax, ay, bx, by), dx = b.u - qx, dy = b.v - qy, d = hyp(dx, dy);
          if (d >= br || d === 0) continue;
          const nx = dx / d, ny = dy / d, vn = b.vu * nx + b.vv * ny;
          b.u = qx + nx * br; b.v = qy + ny * br;
          if (vn < 0) { b.vu -= 1.75 * vn * nx; b.vv -= 1.75 * vn * ny; b.vu *= 0.96; b.vv *= 0.96; }
        }
        const p = this.pocketOf(b);
        if (p >= 0) this.pot(b, p);
      }
    }
    const fr = L * 0.42;   // rolling resistance
    for (const b of live) {
      if (b.in) continue;
      const sp = hyp(b.vu, b.vv);
      if (!sp) continue;
      const ns = Math.max(0, sp - fr * dt) * (1 - 0.1 * dt);
      if (ns < L * 0.005) b.vu = b.vv = 0;
      else { b.vu *= ns / sp; b.vv *= ns / sp; }
    }
  }
  pocketOf(b) {
    const lim = this.pr - this.br * 0.3;
    let near = -1, nd = Infinity;
    for (let i = 0; i < 6; i++) {
      const d = hyp(b.u - this.pk[i][0], b.v - this.pk[i][1]);
      if (d < lim) return i;
      if (d < nd) { nd = d; near = i; }
    }
    const m = this.br * 1.6;
    return b.u < -m || b.v < -m || b.u > this.L + m || b.v > this.W + m ? near : -1;
  }
  pot(b, i) {
    b.in = true; b.pocket = i; b.sink = { t: 0.3, u: b.u, v: b.v };
    b.vu = b.vv = 0;
    sfx("pop");
    if (this.shot) this.shot.potted.push(b);
  }
  popAt(b, text, color) {
    const [pu, pv] = this.pk[b.pocket || 0], k = 0.8;
    this.pops.push({ u: pu * k + (this.L / 2) * (1 - k), v: pv * k + (this.W / 2) * (1 - k), text, color, t: 1.3 });
  }

  /* ---------- drawing ---------- */
  draw(g) {
    const C = this.constructor, { L, W, cw, rw, br } = this, fr = cw + rw;
    g.save();
    if (this.vert) g.transform(0, -1, 1, 0, this.tx, this.ty + this.th);
    else g.translate(this.tx, this.ty);
    // wooden rail
    g.fillStyle = "#4A2D19"; g.beginPath(); g.roundRect(-fr, -fr, L + 2 * fr, W + 2 * fr, rw * 0.9); g.fill();
    const wood = g.createLinearGradient(0, -fr, 0, W + fr);
    wood.addColorStop(0, "#6B4326"); wood.addColorStop(0.5, "#5A381F"); wood.addColorStop(1, "#6B4326");
    g.fillStyle = wood; g.beginPath(); g.roundRect(-fr + 2, -fr + 2, L + 2 * fr - 4, W + 2 * fr - 4, rw * 0.8); g.fill();
    // pocket leathers, then the dark band the pockets and cushions sit in
    for (const [pu, pv] of this.pk) { g.beginPath(); g.arc(pu, pv, this.pr + br * 0.4, 0, TAU); g.fillStyle = "#24160C"; g.fill(); }
    g.fillStyle = shade(C.FELT, -0.3); g.fillRect(-cw, -cw, L + 2 * cw, W + 2 * cw);
    const felt = g.createRadialGradient(L / 2, W / 2, W * 0.1, L / 2, W / 2, L * 0.62);
    felt.addColorStop(0, shade(C.FELT, 0.08)); felt.addColorStop(1, shade(C.FELT, -0.2));
    g.fillStyle = felt; g.fillRect(0, 0, L, W);
    // pocket mouths: the opening between the cushion ends, then the hole
    g.fillStyle = "#0B0B0D";
    for (const t of this.throats) { g.beginPath(); g.moveTo(t[0][0], t[0][1]); for (const q of t.slice(1)) g.lineTo(q[0], q[1]); g.closePath(); g.fill(); }
    for (const [pu, pv] of this.pk) { g.beginPath(); g.arc(pu, pv, this.pr, 0, TAU); g.fillStyle = "#050506"; g.fill(); }
    // cushions
    g.fillStyle = shade(C.FELT, -0.3);
    for (const p of this.cush) { g.beginPath(); g.moveTo(p[0][0], p[0][1]); for (const q of p.slice(1)) g.lineTo(q[0], q[1]); g.closePath(); g.fill(); }
    g.strokeStyle = "rgba(255,255,255,0.12)"; g.lineWidth = 1.5;
    for (const p of this.cush) { g.beginPath(); g.moveTo(p[1][0], p[1][1]); g.lineTo(p[2][0], p[2][1]); g.stroke(); }
    // diamonds
    g.fillStyle = "#E8D8B4";
    const dm = cw + rw / 2;
    for (let i = 1; i < 8; i++) { if (i === 4) continue; const u = (L * i) / 8; this.diamond(g, u, -dm); this.diamond(g, u, W + dm); }
    for (let j = 1; j < 4; j++) { const v = (W * j) / 4; this.diamond(g, -dm, v); this.diamond(g, L + dm, v); }
    g.strokeStyle = "rgba(255,255,255,0.28)"; g.fillStyle = "rgba(255,255,255,0.45)"; g.lineWidth = 1;
    this.markings(g);
    g.restore();

    for (const b of this.balls) {
      if (!b.in || !b.sink) continue;
      const k = b.sink.t / 0.3, [pu, pv] = this.pk[b.pocket];
      const [x, y] = this.toXY(pu + (b.sink.u - pu) * k, pv + (b.sink.v - pv) * k);
      g.globalAlpha = 0.4 + 0.6 * k; this.ballAt(g, b, x, y, br * (0.6 + 0.4 * k), false); g.globalAlpha = 1;
    }
    const ready = this.myTurn();
    if (ready) this.drawAim(g);
    for (const b of this.balls) { if (b.in) continue; const [x, y] = this.toXY(b.u, b.v); this.ballAt(g, b, x, y, br, true); }
    if (ready) this.drawCue(g);
    this.drawOverlay(g, ready);
  }
  diamond(g, u, v) { const s = Math.max(2, this.rw * 0.13); g.beginPath(); g.moveTo(u, v - s); g.lineTo(u + s, v); g.lineTo(u, v + s); g.lineTo(u - s, v); g.closePath(); g.fill(); }
  markings() {}
  ballAt(g, b, x, y, r, shadow) {
    if (shadow) { g.beginPath(); g.ellipse(x + r * 0.2, y + r * 0.3, r, r * 0.9, 0, 0, TAU); g.fillStyle = "rgba(0,0,0,0.35)"; g.fill(); }
    const col = this.ballColor(b);
    const gr = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.05, x, y, r * 1.05);
    gr.addColorStop(0, shade(col, 0.5)); gr.addColorStop(0.4, col); gr.addColorStop(1, shade(col, -0.5));
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = gr; g.fill();
    this.ballMark(g, b, x, y, r);
    g.beginPath(); g.arc(x - r * 0.36, y - r * 0.42, r * 0.2, 0, TAU); g.fillStyle = "rgba(255,255,255,0.6)"; g.fill();
  }
  ballMark() {}
  spot(g, x, y, r, label, color = "#111114") {
    g.beginPath(); g.arc(x, y, r * 0.48, 0, TAU); g.fillStyle = "#F4F1E8"; g.fill();
    if (label) this.e.text(g, label, x, y + 0.5, { size: r * 0.62, color });
  }
  // Ray from the white along the aim: the first ball it would touch, or the cushion.
  trace() {
    const c = this.cue, du = Math.cos(this.ang), dv = Math.sin(this.ang), br = this.br, R = br * 2;
    let best = Infinity, hit = null;
    for (const b of this.balls) {
      if (b === c || b.in) continue;
      const ou = b.u - c.u, ov = b.v - c.v, t = ou * du + ov * dv;
      if (t <= 0) continue;
      const perp2 = ou * ou + ov * ov - t * t;
      if (perp2 > R * R) continue;
      const tt = t - Math.sqrt(R * R - perp2);
      if (tt < best) { best = tt; hit = b; }
    }
    const tu = du > 0 ? (this.L - br - c.u) / du : du < 0 ? (br - c.u) / du : Infinity;
    const tv = dv > 0 ? (this.W - br - c.v) / dv : dv < 0 ? (br - c.v) / dv : Infinity;
    const tw = Math.max(0, Math.min(tu, tv));
    if (tw < best) { best = tw; hit = null; }
    return { hit, gu: c.u + du * best, gv: c.v + dv * best, du, dv };
  }
  drawAim(g) {
    const tr = this.trace(), c = this.cue, br = this.br;
    const [cx, cy] = this.toXY(c.u, c.v), [gx, gy] = this.toXY(tr.gu, tr.gv);
    g.save();
    g.strokeStyle = "rgba(255,255,255,0.75)"; g.lineWidth = 1.5; g.setLineDash([5, 5]);
    g.beginPath(); g.moveTo(cx, cy); g.lineTo(gx, gy); g.stroke(); g.setLineDash([]);
    const bad = tr.hit && !this.legal(tr.hit);
    g.beginPath(); g.arc(gx, gy, br, 0, TAU); g.lineWidth = 1.5; g.strokeStyle = bad ? "#FF5A4E" : "rgba(255,255,255,0.9)"; g.stroke();
    if (bad) { const q = br * 0.5; g.beginPath(); g.moveTo(gx - q, gy - q); g.lineTo(gx + q, gy + q); g.moveTo(gx + q, gy - q); g.lineTo(gx - q, gy + q); g.stroke(); }
    if (tr.hit && !bad) {
      const nu = (tr.hit.u - tr.gu) / (2 * br), nv = (tr.hit.v - tr.gv) / (2 * br), cut = Math.max(0, nu * tr.du + nv * tr.dv), len = this.L * 0.25;
      const [hx, hy] = this.toXY(tr.hit.u, tr.hit.v), [ex, ey] = this.toXY(tr.hit.u + nu * len * cut, tr.hit.v + nv * len * cut);
      g.strokeStyle = "rgba(255,255,255,0.85)"; g.lineWidth = 2; g.beginPath(); g.moveTo(hx, hy); g.lineTo(ex, ey); g.stroke();
      let tu = tr.du - cut * nu, tv = tr.dv - cut * nv;
      const tl = hyp(tu, tv);
      if (tl > 0.05) {
        tu /= tl; tv /= tl;
        const [dx, dy] = this.toXY(tr.gu + tu * len * 0.5 * (1 - cut), tr.gv + tv * len * 0.5 * (1 - cut));
        g.strokeStyle = "rgba(255,255,255,0.4)"; g.lineWidth = 1.5; g.setLineDash([3, 4]);
        g.beginPath(); g.moveTo(gx, gy); g.lineTo(dx, dy); g.stroke(); g.setLineDash([]);
      }
    }
    g.restore();
  }
  pull() { return this.grab && this.grab.mode === "power" ? this.grab.p : this.isBot(this.turn) ? this.botPull : 0; }
  drawCue(g) {
    const c = this.cue, du = Math.cos(this.ang), dv = Math.sin(this.ang), br = this.br, p = this.pull();
    const idle = this.touched || this.isBot(this.turn) ? 0 : Math.sin(this.time * 4) * 0.5 + 0.5;
    const back = br * 1.3 + p * this.L * 0.14 + idle * br * 1.4, len = this.L * 0.62;
    const [ax, ay] = this.toXY(c.u - du * back, c.v - dv * back), [bx, by] = this.toXY(c.u - du * (back + len), c.v - dv * (back + len));
    const sx = bx - ax, sy = by - ay, sl = hyp(sx, sy), px = -sy / sl, py = sx / sl;
    const w0 = br * 0.26, w1 = br * 0.58;
    const at = (t) => [ax + sx * t, ay + sy * t, w0 + (w1 - w0) * t];
    const band = (t0, t1, fill, ox = 0, oy = 0) => {
      const [x0, y0, a] = at(t0), [x1, y1, b] = at(t1);
      g.beginPath();
      g.moveTo(x0 + px * a + ox, y0 + py * a + oy); g.lineTo(x1 + px * b + ox, y1 + py * b + oy);
      g.lineTo(x1 - px * b + ox, y1 - py * b + oy); g.lineTo(x0 - px * a + ox, y0 - py * a + oy);
      g.closePath(); g.fillStyle = fill; g.fill();
    };
    band(0, 1, "rgba(0,0,0,0.28)", br * 0.5, br * 0.8);
    band(0, 0.012, "#3D7BD9");
    band(0.012, 0.035, "#F4F1E8");
    band(0.035, 0.66, "#E2C28A");
    band(0.66, 0.7, COLORS[this.turn]);
    band(0.7, 1, "#3A2213");
    g.strokeStyle = "rgba(255,255,255,0.25)"; g.lineWidth = 1;
    g.beginPath(); g.moveTo(ax + px * w0 * 0.4, ay + py * w0 * 0.4); g.lineTo(bx + px * w1 * 0.4, by + py * w1 * 0.4); g.stroke();
    if (p > 0) {
      const [cx, cy] = this.toXY(c.u, c.v), r = br * 2.2;
      g.lineWidth = 5; g.lineCap = "round";
      g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.strokeStyle = "rgba(0,0,0,0.45)"; g.stroke();
      g.beginPath(); g.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + p * TAU);
      g.strokeStyle = p < 0.5 ? "#3DDC84" : p < 0.8 ? "#FFC93C" : "#FF5A4E"; g.stroke(); g.lineCap = "butt";
      this.facing(g, this.turn, cx, cy, () => this.e.text(g, "POWER " + Math.round(p * 100) + "%", 0, r + 18, { size: 13, color: "#ECECEF", spacing: 1 }));
    }
  }
  // Draw something at (x, y) turned to face a player.
  facing(g, s, x, y, fn) { g.save(); g.translate(x, y); g.rotate((this.e.seat[s].rot * Math.PI) / 180); fn(); g.restore(); }
  drawOverlay(g, ready) {
    const e = this.e, s = this.turn, br = this.br;
    // ball in hand: pulsing ring round the white
    if (ready && this.inHand && !this.isBot(s)) {
      const [x, y] = this.toXY(this.cue.u, this.cue.v);
      g.save(); g.setLineDash([4, 4]); g.lineWidth = 2; g.strokeStyle = COLORS[s];
      g.beginPath(); g.arc(x, y, br * (2 + Math.sin(this.time * 5) * 0.3), 0, TAU); g.stroke(); g.restore();
    }
    for (const p of this.pops) {
      const [x, y] = this.toXY(p.u, p.v), k = 1 - p.t / 1.3;
      g.globalAlpha = Math.min(1, p.t * 2);
      this.facing(g, this.turn, x, y, () => e.text(g, p.text, 0, -k * 24, { size: 20, color: p.color, spacing: 1 }));
      g.globalAlpha = 1;
    }
    // where the shooter sits: help text and shot clock near their edge of the table
    const [ux, uy] = e.upVec(s), half = ((uy ? this.th : this.tw) / 2) * 0.45;
    const hx = e.cx - ux * half, hy = e.cy - uy * half;
    if (ready && !this.isBot(s)) {
      const lines = [];
      if (!this.touched) {
        if (this.inHand) lines.push("DRAG THE WHITE TO PLACE IT");
        lines.push("DRAG ON THE TABLE TO AIM", "THEN PULL THE CUE BACK AND LET GO");
      }
      if (this.clock < 10) lines.push(Math.ceil(this.clock) + "s LEFT");
      if (lines.length) this.facing(g, s, hx, hy, () => {
        const w = Math.min(this.tw, this.th) * 0.9, hgt = lines.length * 18 + 12;
        g.fillStyle = "rgba(10,10,12,0.6)"; g.beginPath(); g.roundRect(-w / 2, -hgt, w, hgt, 6); g.fill();
        lines.forEach((t, i) => e.text(g, t, 0, -hgt + 15 + i * 18, { size: 12, color: i === 0 && !this.touched ? COLORS[s] : "#ECECEF", spacing: 1 }));
      });
    }
    if (this.note) {
      g.globalAlpha = Math.min(1, this.note.t * 2);
      e.both(g, () => e.text(g, this.note.text, e.cx, e.cy - Math.min(this.tw, this.th) * 0.18, { size: 15, color: this.note.color || "#ECECEF", spacing: 1 }));
      g.globalAlpha = 1;
    }
    if (this.banner > 0 && !this.shot) {
      g.globalAlpha = Math.min(1, this.banner * 2);
      this.facing(g, s, e.cx, e.cy, () => {
        const t = NAMES[s].toUpperCase() + "’S SHOT", w = t.length * 17 + 40;
        g.fillStyle = "rgba(10,10,12,0.75)"; g.beginPath(); g.roundRect(-w / 2, -26, w, 52, 8); g.fill();
        g.strokeStyle = COLORS[s]; g.lineWidth = 2; g.stroke();
        e.text(g, t, 0, 1, { size: 26, color: COLORS[s], spacing: 2 });
      });
      g.globalAlpha = 1;
    }
  }
}

/* ---------------- Pool (8-ball style) ---------------- */
class Pool extends Table {
  setup() {
    const per = { 2: 7, 3: 4, 4: 3 }[this.n] || 3, owners = [];
    this.seats.forEach((s) => { for (let i = 0; i < per; i++) owners.push(s); });
    while (owners.length < 14) owners.push("spot");
    shuffle(owners);
    const D = this.br * 2.01, apex = this.L * 0.75;
    let i = 0;
    for (let r = 0; r < 5; r++) for (let c = 0; c <= r; c++) {
      const owner = r === 2 && c === 1 ? "black" : owners[i++];
      this.balls.push(this.mk(apex + r * D * 0.866, this.W / 2 + (c - r / 2) * D, owner));
    }
    this.cue = this.mk(this.L * 0.2, this.W / 2 + rand(-0.15, 0.15) * this.W, "cue");
    this.balls.push(this.cue);
    this.inHand = "kitchen";
    this.score = this.seats.map((s) => this.left(s));
  }
  left(s) { return this.balls.filter((b) => b.owner === s && !b.in).length; }
  legal(b) { const s = this.turn; if (this.breakShot) return b.owner !== "cue"; return b.owner === s || b.owner === "spot" || (b.owner === "black" && this.left(s) === 0); }
  turnText(s) {
    if (this.isBot(s)) return "LINING UP…";
    return (this.inHand ? "BALL IN HAND · " : "") + (this.left(s) ? "POT YOUR COLOUR" : "POT THE BLACK");
  }
  slowHand() { return "any"; }
  shotStart(sh) { sh.before = this.left(sh.by); sh.open = this.breakShot; }
  ballColor(b) { return b.owner === "cue" ? "#F2EEE3" : b.owner === "black" ? "#18181D" : b.owner === "spot" ? "#9AA0B4" : COLORS[b.owner]; }
  ballMark(g, b, x, y, r) {
    if (b.owner === "black") this.spot(g, x, y, r, "8");
    else if (typeof b.owner === "number") this.spot(g, x, y, r, String(b.owner + 1));
    else if (b.owner === "spot") this.spot(g, x, y, r, "");
  }
  markings(g) {
    const { L, W } = this;
    g.beginPath(); g.moveTo(L * 0.25, 0); g.lineTo(L * 0.25, W); g.stroke();
    g.beginPath(); g.arc(L * 0.75, W / 2, 2.5, 0, TAU); g.fill();
  }
  breakPlan() { const apex = this.balls[0]; return { ang: Math.atan2(apex.v - this.cue.v, apex.u - this.cue.u) + rand(-0.01, 0.01), p: rand(0.85, 1) }; }
  rules(sh) {
    const s = sh.by, cueIn = this.cue.in, first = sh.first;
    const pots = sh.potted.filter((b) => b !== this.cue);
    const legalFirst = first && (sh.open || first.owner === s || first.owner === "spot" || (first.owner === "black" && sh.before === 0));
    const foul = cueIn ? "WHITE POTTED" : !first ? "MISSED EVERYTHING" : !legalFirst ? "HIT THE WRONG BALL FIRST" : null;
    if (cueIn) this.respot(this.cue, this.L * 0.2, this.W / 2);
    if (pots.some((b) => b.owner === "black")) {
      if (sh.before === 0 && !foul) { this.score = this.seats.map((x) => this.left(x)); return this.end([s], "Potted the black"); }
      this.knockOut(s);
      for (const b of this.balls) if (b.owner === s) b.owner = "spot";
      this.score = this.seats.map((x) => this.left(x));
      if (this.e.phase !== "play") return;
      this.status[s] = "OUT · BLACK TOO EARLY";
      this.note = { text: NAMES[s].toUpperCase() + " POTTED THE BLACK · OUT", t: 2.2, color: COLORS[s] };
      this.respot(this.balls.find((b) => b.owner === "black"), this.L * 0.75, this.W / 2);
      return this.next(foul ? "any" : null);
    }
    this.score = this.seats.map((x) => this.left(x));
    if (foul) {
      this.status[s] = "FOUL · " + foul; buzz(80);
      this.note = { text: "FOUL · " + foul + " · BALL IN HAND", t: 2, color: "#FF5A4E" };
      return this.next("any");
    }
    if (pots.some((b) => b.owner === s || b.owner === "spot")) { for (const b of pots) this.popAt(b, "NICE", COLORS[s]); return this.again(); }
    this.next(null);
  }
  timeUp() {
    const al = this.alive(), best = Math.min(...al.map((s) => this.left(s)));
    this.end(al.filter((s) => this.left(s) === best), "Time’s up: fewest balls left");
  }
}

/* ---------------- Snooker (six-red) ---------------- */
const SNK = { red: ["#C8231B", 1], yellow: ["#F2C428", 2], green: ["#25A35C", 3], brown: ["#7B4A22", 4], blue: ["#2F62D8", 5], pink: ["#F39BBE", 6], black: ["#141418", 7] };
const ORDER = ["yellow", "green", "brown", "blue", "pink", "black"];

class Snooker extends Table {
  static BALL = 0.03;
  static CORNER = 2.7;
  static MIDDLE = 1.95;
  static POCKET = 1.85;
  static FELT = "#16793D";
  static CAP = 600;
  static CLOCK = 45;

  geom() {
    const { L, W } = this;
    this.Lb = L * 0.2065; this.rD = W * 0.164;
    this.spots = { yellow: [this.Lb, W / 2 + this.rD], green: [this.Lb, W / 2 - this.rD], brown: [this.Lb, W / 2], blue: [L / 2, W / 2], pink: [L * 0.75, W / 2], black: [L * 0.909, W / 2] };
  }
  setup() {
    const { W, br } = this;
    for (const k of ORDER) this.balls.push(this.mk(...this.spots[k], k));
    const D = br * 2.02, apex = this.spots.pink[0] + D * 1.05;
    for (let r = 0; r < 3; r++) for (let c = 0; c <= r; c++) this.balls.push(this.mk(apex + r * D * 0.866, W / 2 + (c - r / 2) * D, "red"));
    this.cue = this.mk(this.Lb - this.rD * 0.4, W / 2 + this.rD * 0.6, "cue");
    this.balls.push(this.cue);
    this.inHand = "D"; this.on = "red"; this.brk = 0;
    this.score = this.seats.map(() => 0);
  }
  val(b) { return SNK[b.owner][1]; }
  worth(b) { return this.val(b); }
  legal(b) { return this.on === "red" ? b.owner === "red" : this.on === "colour" ? b.owner !== "red" && b.owner !== "cue" : b.owner === this.on; }
  turnText() {
    const on = this.on === "colour" ? "ANY COLOUR" : this.on.toUpperCase();
    return "ON: " + on + (this.brk ? " · BREAK " + this.brk : "");
  }
  shotStart(sh) { sh.on = this.on; }
  ballColor(b) { return b.owner === "cue" ? "#F2EEE3" : SNK[b.owner][0]; }
  markings(g) {
    const W = this.W;
    g.beginPath(); g.moveTo(this.Lb, 0); g.lineTo(this.Lb, W); g.stroke();
    g.beginPath(); g.arc(this.Lb, W / 2, this.rD, Math.PI / 2, Math.PI * 1.5); g.stroke();
    for (const k of ORDER) { const [u, v] = this.spots[k]; g.beginPath(); g.arc(u, v, 1.8, 0, TAU); g.fill(); }
  }
  breakPlan() {
    // roll into the side of the pack, like a safe break
    const reds = this.balls.filter((b) => b.owner === "red"), back = reds[reds.length - 1];
    return { ang: Math.atan2(back.v - this.cue.v + this.br * 1.6, back.u - this.cue.u), p: rand(0.42, 0.5) };
  }
  redsLeft() { return this.balls.some((b) => b.owner === "red" && !b.in); }
  respotColour(b) {
    const own = this.spots[b.owner];
    if (this.free(own[0], own[1], b)) return this.respot(b, own[0], own[1]);
    for (const k of [...ORDER].reverse()) { const [u, v] = this.spots[k]; if (this.free(u, v, b)) return this.respot(b, u, v); }
    this.respot(b, own[0], own[1]);
  }
  rules(sh) {
    const s = sh.by, on = sh.on, first = sh.first, cueIn = this.cue.in;
    const pots = sh.potted.filter((b) => b !== this.cue);
    let foul = null;
    if (cueIn) foul = "WHITE POTTED";
    else if (!first) foul = "MISSED EVERYTHING";
    else if (on === "red" && first.owner !== "red") foul = "HIT A COLOUR FIRST";
    else if (on === "colour" && first.owner === "red") foul = "HIT A RED, NEEDED A COLOUR";
    else if (on !== "red" && on !== "colour" && first.owner !== on) foul = "NEEDED THE " + on.toUpperCase();
    if (!foul) {
      const ok = on === "red" ? (b) => b.owner === "red" : on === "colour" ? (b) => b.owner === first.owner : (b) => b.owner === on;
      if (pots.some((b) => !ok(b))) foul = "POTTED THE WRONG BALL";
    }
    if (foul) {
      const onVal = on === "red" ? 1 : on === "colour" ? 0 : SNK[on][1];
      const pen = Math.max(4, onVal, first ? this.val(first) : 0, ...pots.map((b) => this.val(b)));
      const nx = this.nextOf(s);
      this.score[nx] += pen;
      for (const b of pots) if (b.owner !== "red") this.respotColour(b);
      if (cueIn) this.respot(this.cue, this.Lb - this.rD * 0.4, this.W / 2 + this.rD * 0.6);
      this.status[s] = "FOUL · +" + pen + " TO " + NAMES[nx].toUpperCase();
      this.note = { text: "FOUL · " + foul + " · +" + pen + " TO " + NAMES[nx].toUpperCase(), t: 2.2, color: "#FF5A4E" };
      buzz(80);
      if (on === "black") return this.endByScore("Foul on the final black");
      this.on = this.redsLeft() ? "red" : on === "red" || on === "colour" ? "yellow" : on;
      this.brk = 0;
      return this.next(cueIn ? "D" : null);
    }
    if (pots.length) {
      const pts = pots.reduce((t, b) => t + this.val(b), 0);
      this.score[s] += pts; this.brk += pts;
      for (const b of pots) this.popAt(b, "+" + this.val(b), SNK[b.owner][0] === "#141418" ? "#ECECEF" : SNK[b.owner][0]);
      if (on === "red") this.on = "colour";
      else if (on === "colour") { this.respotColour(pots[0]); this.on = this.redsLeft() ? "red" : "yellow"; }
      else { if (on === "black") return this.endByScore("Final black potted · most points wins"); this.on = ORDER[ORDER.indexOf(on) + 1]; }
      return this.again();
    }
    this.on = this.redsLeft() ? "red" : on === "red" || on === "colour" ? "yellow" : on;
    this.brk = 0;
    this.next(null);
  }
  slow() { this.brk = 0; if (this.on === "colour") this.on = this.redsLeft() ? "red" : "yellow"; super.slow(); }
  timeUp() { this.endByScore("Time’s up: most points wins"); }
}

export const POOL = [
  { id: "pool", title: "Pool", cat: "Arcade", tag: "8-ball for up to 4. Pot your colour, then the black.", Game: Pool, max: 4,
    rules: ["Take turns. Your balls are your colour with your number on them. Grey balls are spare: anyone can pot them.",
      "Drag anywhere on the table to aim. Then grab the cue, pull it back and let go. The ring round the white shows your power.",
      "Hit one of yours first. Pot one and you go again. Pot the white or hit the wrong ball first and the next player gets ball in hand.",
      "Clear your colour, then pot the black to win. Pot the black early and you’re out."] },
  { id: "snooker", title: "Snooker", cat: "Arcade", tag: "Six-red snooker. Red, colour, red, colour…", Game: Snooker, max: 4,
    rules: ["Aim and shoot like Pool: drag to aim, pull the cue back, let go.",
      "Pot a red (1), then any colour, then a red again. Colours come back out while reds are left.",
      "Once the reds are gone, pot the colours in order: yellow 2, green 3, brown 4, blue 5, pink 6, black 7.",
      "Fouls give at least 4 points to the next player. Most points when the black goes down wins."] },
];
