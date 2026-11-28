import { Mini, COLORS, INK, MUTED, LINE, rand, randi, pick, clamp, dist, sfx, buzz } from "./engine.js";
import { bomb, balloon, coin, boom } from "./sprites.js";

/* ---------------- Greedy Jar ---------------- */
class GreedyJar extends Mini {
  static labels = ["HOLD"];
  init() { this.score = this.seats.map(() => 0); this.jar = 0; this.newJar(); }
  newJar() {
    this.jar++; this.phase = "gather"; this.t = 2.2; this.v = 0; this.inJar = new Set();
    this.crackAt = rand(2.5, 10); this.seats.forEach((s) => (this.status[s] = "HOLD TO JOIN"));
    this.falling = [];
  }
  release(s) {
    if (this.phase !== "pour" || !this.inJar.has(s)) return;
    const got = Math.floor(this.v);
    this.inJar.delete(s); this.score[s] += got; this.status[s] = "BANKED +" + got; sfx("blip");
  }
  bot(s, dt) {
    const a = this.ai(s);
    if (this.phase === "gather") { if (a.jar !== this.jar) { a.jar = this.jar; a.bank = rand(6, 34); a.in = Math.random() < 0.9; } if (a.in && !this.e.held[s][0]) this.hold(s, 0, true); }
    else if (this.phase === "pour" && this.inJar.has(s) && this.v >= a.bank) this.hold(s, 0, false);
    else if (this.phase === "after" && this.e.held[s][0]) this.hold(s, 0, false);
  }
  update(dt) {
    this.t -= dt;
    if (this.phase === "gather" && this.t <= 0) {
      this.phase = "pour"; this.el = 0;
      this.seats.forEach((s) => { if (this.e.held[s][0]) { this.inJar.add(s); this.status[s] = "HOLDING"; } else this.status[s] = "SITTING OUT"; });
      if (!this.inJar.size) { this.t = 1.5; this.phase = "after"; }
    } else if (this.phase === "pour") {
      this.el += dt; const rate = 2 + this.el * 2.2; this.v += rate * dt;
      if (Math.random() < rate * dt * 1.5) this.falling.push({ x: rand(-0.3, 0.3), y: -0.9, v: 0 });
      if (this.el >= this.crackAt) {
        this.inJar.forEach((s) => (this.status[s] = "CRACKED · 0"));
        this.inJar.clear(); this.phase = "after"; this.t = 1.8; sfx("pop"); buzz(150); this.cracked = true;
      } else if (!this.inJar.size) { this.phase = "after"; this.t = 1.2; this.cracked = false; }
    } else if (this.phase === "after" && this.t <= 0) {
      if (this.jar >= 3) return this.endByScore();
      this.newJar();
    }
    this.falling.forEach((c) => { c.v += dt * 4; c.y += c.v * dt; });
    this.falling = this.falling.filter((c) => c.y < 0.6);
  }
  draw(g) {
    const e = this.e, W = e.ar * 0.9, H = e.ar * 1.05, x = e.cx - W / 2, y = e.cy - H / 2;
    const cracked = this.phase === "after" && this.cracked;
    const shake = this.phase === "pour" && this.el > this.crackAt - 1.2 && Math.random() < 0.5 ? rand(-2, 2) : 0;
    g.save(); g.translate(shake, 0);
    // glass jar
    g.fillStyle = "rgba(127,211,255,0.08)"; g.strokeStyle = cracked ? "#FF5A4E" : "#BFD8E8"; g.lineWidth = 4;
    g.beginPath(); g.moveTo(x + W * 0.15, y); g.lineTo(x + W * 0.85, y); g.quadraticCurveTo(x + W, y + H * 0.08, x + W, y + H * 0.2);
    g.lineTo(x + W, y + H - 12); g.quadraticCurveTo(x + W, y + H, x + W - 12, y + H); g.lineTo(x + 12, y + H); g.quadraticCurveTo(x, y + H, x, y + H - 12);
    g.lineTo(x, y + H * 0.2); g.quadraticCurveTo(x, y + H * 0.08, x + W * 0.15, y); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = "#8A6440"; g.fillRect(x + W * 0.1, y - 14, W * 0.8, 12);
    // coins piled inside
    const fill = this.phase === "pour" || this.phase === "after" ? Math.min(1, this.v / 40) : 0;
    const rows = Math.floor(fill * 12), cr = W * 0.11;
    for (let r = 0; r < rows; r++) for (let i = 0; i < 4; i++) coin(g, x + W * (0.2 + i * 0.2) + (r % 2) * cr * 0.5, y + H - 10 - r * (H * 0.075), cr);
    this.falling.forEach((c) => coin(g, e.cx + c.x * W, e.cy + c.y * H * 0.5, cr * 0.8));
    g.fillStyle = "rgba(255,255,255,0.18)"; g.fillRect(x + W * 0.1, y + H * 0.15, W * 0.06, H * 0.7);
    if (cracked) { g.strokeStyle = "#FF5A4E"; g.lineWidth = 3; g.beginPath(); g.moveTo(x + W * 0.7, y); g.lineTo(x + W * 0.55, y + H * 0.3); g.lineTo(x + W * 0.72, y + H * 0.45); g.lineTo(x + W * 0.5, y + H * 0.75); g.lineTo(x + W * 0.62, y + H); g.stroke(); }
    g.restore();
    e.both(g, () => {
      const txt = this.phase === "gather" ? "EVERYONE HOLD" : this.phase === "pour" ? "+" + Math.floor(this.v) : this.cracked ? "CRACK!" : "JAR " + this.jar + " DONE";
      e.text(g, txt, e.cx, e.cy + H / 2 + 30, { size: 26, color: this.phase === "pour" ? "#FFC93C" : INK, spacing: 1 });
      e.text(g, "JAR " + this.jar + " OF 3 · LET GO TO BANK", e.cx, e.cy + H / 2 + 58, { size: 11, color: MUTED, spacing: 2 });
    });
  }
}

/* ---------------- Hot Potato ---------------- */
class HotPotato extends Mini {
  static buttons = 2;
  static labels = ["◀ PASS", "PASS ▶"];
  init() { this.round(); }
  round() {
    this.holder = pick(this.alive()); this.fuse = rand(4, 9); this.travel = 0.5;
    this.bx = this.e.cx; this.by = this.e.cy; this.from = [this.e.cx, this.e.cy]; this.pause = 0;
  }
  target(s) {
    const e = this.e, st = e.seat[s];
    if (e.n > 4) return [e.cx + Math.cos(st.angle) * e.ar * 0.75, e.cy + Math.sin(st.angle) * e.ar * 0.75];
    return [e.cx + (st.hx - e.cx) * 0.62, e.cy + (st.hy - e.cy) * 0.62];
  }
  // Facing the middle of the table, the player on your left is the next one clockwise.
  neighbour(s, dir) {
    const ring = this.e.ring.filter((x) => !this.out[x]), i = ring.indexOf(s);
    return ring[(i + (dir ? -1 : 1) + ring.length) % ring.length];
  }
  active(s) { return s === this.holder && this.travel <= 0 && this.pause <= 0; }
  press(s, b) {
    if (!this.active(s)) return;
    this.from = [this.bx, this.by]; this.holder = this.neighbour(s, b); this.travel = 0.3; sfx("blip");
  }
  bot(s, dt) {
    const a = this.ai(s);
    if (!this.active(s)) { a.t = null; return; }
    if (a.t == null) a.t = rand(0.25, 1.3);
    a.t -= dt;
    if (a.t <= 0) { a.t = null; this.tap(s, randi(0, 1)); }
  }
  update(dt) {
    if (this.pause > 0) { this.pause -= dt; if (this.pause <= 0) this.round(); return; }
    this.fuse -= dt;
    const [tx, ty] = this.target(this.holder);
    if (this.travel > 0) {
      this.travel = Math.max(0, this.travel - dt);
      const k = 1 - this.travel / 0.3;
      this.bx = this.from[0] + (tx - this.from[0]) * k; this.by = this.from[1] + (ty - this.from[1]) * k;
    } else { this.bx = tx; this.by = ty; }
    if (this.fuse <= 0) {
      const s = this.holder;
      sfx("pop"); buzz(200);
      this.knockOut(s); this.status[s] = "BOOM";
      if (!this.e.result) { this.pause = 1.2; this.boomAt = [this.bx, this.by]; }
    }
  }
  draw(g) {
    const e = this.e;
    if (this.pause > 0) { boom(g, this.boomAt[0], this.boomAt[1], e.ar * 0.45, this.pause / 1.2); return; }
    const r = e.ar * 0.15 * (1 + Math.sin(e.clock * (14 - this.fuse)) * 0.04);
    bomb(g, this.bx, this.by, r, e.clock, COLORS[this.holder]);
  }
}

/* ---------------- Balloon Pump ---------------- */
class BalloonPump extends Mini {
  static buttons = 2;
  static labels = ["PUMP", "STOP"];
  init() {
    this.size = this.seats.map(() => 0); this.pop = this.seats.map(() => randi(6, 30));
    this.done = this.seats.map(() => false); this.left = 20; this.score = this.size; this.popped = this.seats.map(() => 0);
  }
  active(s) { return !this.done[s]; }
  press(s, b) {
    if (this.done[s]) return;
    if (b === 1) { this.done[s] = true; this.status[s] = "STOPPED"; sfx("blip"); return; }
    this.size[s]++; sfx("tick");
    if (this.size[s] >= this.pop[s]) { this.size[s] = 0; this.done[s] = true; this.status[s] = "POP!"; this.popped[s] = 1; sfx("pop"); buzz(120); }
  }
  bot(s, dt) {
    const a = this.ai(s);
    if (this.done[s]) return;
    if (a.stop == null) a.stop = randi(7, 17);
    a.t -= dt;
    if (a.t <= 0) { a.t = rand(0.15, 0.3); this.tap(s, this.size[s] >= a.stop ? 1 : 0); }
  }
  update(dt) {
    this.left -= dt;
    this.popped = this.popped.map((p) => Math.max(0, p - dt * 2));
    if (this.left <= 0 || this.done.every((d) => d)) {
      const best = Math.max(...this.size);
      if (best === 0) return this.end([], "Every balloon popped");
      this.end(this.seats.filter((s) => this.size[s] === best), "Biggest balloon: " + best);
    }
  }
  draw(g) {
    const e = this.e;
    this.seats.forEach((s) => {
      const st = e.seat[s];
      const x = e.n > 4 ? e.cx + Math.cos(st.angle) * e.ar * 0.7 : e.cx + (st.hx - e.cx) * 0.42;
      const y = e.n > 4 ? e.cy + Math.sin(st.angle) * e.ar * 0.7 : e.cy + (st.hy - e.cy) * 0.42;
      const r = e.ar * (0.07 + this.size[s] * 0.011) * Math.max(0.6, e.spread);
      if (this.status[s] === "POP!") {
        if (this.popped[s] > 0) boom(g, x, y, e.ar * 0.25 * e.spread, this.popped[s]);
        e.seatText(g, s, "POP", x, y, { size: 22, color: COLORS[s], spacing: 2 });
        return;
      }
      balloon(g, x, y - r * 0.4, r, COLORS[s], e.clock + s);
      e.seatText(g, s, String(this.size[s]), x, y - r * 0.4, { size: Math.max(12, r * 0.55), color: "#0D0D10" });
    });
    e.both(g, () => e.text(g, Math.ceil(this.left) + "s", e.cx, e.cy + 12, { size: 16, color: MUTED }));
  }
}

/* ---------------- Last One Holding ---------------- */
class LastHolding extends Mini {
  static labels = ["HOLD"];
  init() { this.fuse = rand(6, 16); this.el = 0; this.rel = this.seats.map(() => null); this.spark = 0; this.v = 1; }
  botReady(s) { this.e.held[s][0] = true; }
  begin() { this.seats.forEach((s) => { if (!this.e.held[s][0]) { this.rel[s] = -1; this.status[s] = "NOT HOLDING"; } else this.status[s] = "HOLDING"; }); }
  release(s) { if (this.rel[s] !== null) return; this.rel[s] = this.el; this.status[s] = "LET GO " + this.el.toFixed(1) + "s"; sfx("blip"); }
  bot(s) { const a = this.ai(s); if (a.at == null) a.at = rand(3, 13); if (this.el >= a.at && this.rel[s] === null) this.hold(s, 0, false); }
  update(dt) {
    this.el += dt;
    this.v = clamp(this.v + rand(-1.5, 1.5) * dt, 0.4, 1.8);
    this.spark = Math.min(0.97, this.spark + (dt / 12) * this.v);
    if (this.el >= this.fuse) {
      sfx("pop"); buzz(250); this.blew = 1;
      this.seats.forEach((s) => { if (this.rel[s] === null) { this.out[s] = true; this.status[s] = "BOOM"; } });
      const safe = this.seats.filter((s) => this.rel[s] !== null && this.rel[s] >= 0);
      if (!safe.length) return this.end([], "Nobody let go in time");
      const best = Math.max(...safe.map((s) => this.rel[s]));
      this.end(safe.filter((s) => this.rel[s] === best), "Blew up at " + this.fuse.toFixed(1) + "s");
    } else if (this.rel.every((r) => r !== null)) {
      const best = Math.max(...this.rel);
      if (best < 0) return this.end([], "Nobody held on");
      this.end(this.seats.filter((s) => this.rel[s] === best), "It would have blown at " + this.fuse.toFixed(1) + "s");
    }
  }
  draw(g) {
    const e = this.e, R = e.ar * 0.7;
    if (this.blew) { boom(g, e.cx, e.cy, e.ar * 0.6, Math.max(0, 1 - e.clock * 0.6)); }
    bomb(g, e.cx, e.cy, e.ar * 0.24, e.clock);
    g.strokeStyle = "#7A6A50"; g.lineWidth = 6; g.setLineDash([2, 6]);
    g.beginPath(); g.arc(e.cx, e.cy, R, -Math.PI / 2 + this.spark * Math.PI * 2, Math.PI * 1.5); g.stroke(); g.setLineDash([]);
    const a = -Math.PI / 2 + this.spark * Math.PI * 2, sx = e.cx + Math.cos(a) * R, sy = e.cy + Math.sin(a) * R;
    for (let i = 0; i < 8; i++) { const t = i * 0.8 + e.clock * 25; g.strokeStyle = i % 2 ? "#FFC93C" : "#FF5A4E"; g.lineWidth = 2; g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + Math.cos(t) * 10, sy + Math.sin(t) * 10); g.stroke(); }
    e.both(g, () => e.text(g, "LAST TO LET GO WINS", e.cx, e.cy + e.ar * 0.45, { size: 13, color: MUTED, spacing: 2 }));
  }
}

/* ---------------- Blind Auction ---------------- */
class BlindAuction extends Mini {
  static buttons = 2;
  static labels = ["−1", "+1"];
  init() { this.coins = this.seats.map(() => 10); this.gems = this.seats.map(() => 0); this.score = this.gems; this.lot = 0; this.next(); }
  next() {
    this.lot++; this.prize = randi(2, 9); this.bid = this.seats.map(() => 0); this.phase = "bid"; this.t = 7; this.flash = this.seats.map(() => 0);
    this.seats.forEach((s) => (this.status[s] = this.coins[s] + " COINS"));
  }
  active() { return this.phase === "bid"; }
  press(s, b) {
    if (this.phase !== "bid") return;
    this.bid[s] = clamp(this.bid[s] + (b ? 1 : -1), 0, this.coins[s]);
    this.flash[s] = 0.15; sfx("tick");
  }
  bot(s, dt) {
    const a = this.ai(s);
    if (this.phase !== "bid") return;
    if (a.lot !== this.lot) { a.lot = this.lot; a.want = Math.min(this.coins[s], Math.max(0, Math.round(this.prize * rand(0.15, 0.95)))); a.t = rand(0.5, 2); }
    a.t -= dt;
    if (a.t <= 0 && this.bid[s] < a.want) { a.t = rand(0.2, 0.5); this.tap(s, 1); }
  }
  update(dt) {
    this.t -= dt; this.flash = this.flash.map((f) => Math.max(0, f - dt));
    if (this.phase === "bid" && this.t <= 0) {
      const top = Math.max(...this.bid), tops = this.seats.filter((s) => this.bid[s] === top);
      this.seats.forEach((s) => { this.coins[s] -= this.bid[s]; this.status[s] = "BID " + this.bid[s]; });
      // A tie splits the gems between everyone who bid the most.
      this.winners = top > 0 ? tops : [];
      this.winner = this.winners.length === 1 ? this.winners[0] : -1;
      const share = this.winners.length ? Math.max(1, Math.floor(this.prize / this.winners.length)) : 0;
      this.winners.forEach((w) => (this.gems[w] += share));
      this.phase = "reveal"; this.t = 2.6; sfx("win");
    } else if (this.phase === "reveal" && this.t <= 0) {
      if (this.lot >= 3) {
        const best = Math.max(...this.gems);
        let ws = this.seats.filter((s) => this.gems[s] === best);
        if (ws.length > 1) { const c = Math.max(...ws.map((s) => this.coins[s])); ws = ws.filter((s) => this.coins[s] === c); }
        return this.end(best > 0 ? ws : [], "Most gems wins");
      }
      this.next();
    }
  }
  draw(g) {
    const e = this.e, r = e.ar * 0.22;
    // a cut gem
    g.save(); g.translate(e.cx, e.cy - r * 0.2);
    const pts = [[-r, -r * 0.3], [-r * 0.5, -r * 0.8], [r * 0.5, -r * 0.8], [r, -r * 0.3], [0, r]];
    g.fillStyle = "#2ED3D3"; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill();
    g.fillStyle = "#7FF0F0"; g.beginPath(); g.moveTo(-r * 0.5, -r * 0.8); g.lineTo(0, -r * 0.3); g.lineTo(r * 0.5, -r * 0.8); g.closePath(); g.fill();
    g.fillStyle = "#1A9A9A"; g.beginPath(); g.moveTo(-r, -r * 0.3); g.lineTo(0, -r * 0.3); g.lineTo(0, r); g.closePath(); g.fill();
    g.restore();
    e.both(g, () => {
      e.text(g, this.prize + " GEMS", e.cx, e.cy + e.ar * 0.5, { size: 24, spacing: 2 });
      const sub = this.phase === "bid" ? `LOT ${this.lot}/3 · ${Math.ceil(this.t)}s · bids are secret, count your taps`
        : this.winner >= 0 ? (["Red", "Blue", "Yellow", "Green", "Pink", "Orange", "Purple", "Teal", "Lime"][this.winner] + " wins the lot") : this.winners.length ? "Tie, the gems are split" : "Nobody bid";
      e.text(g, sub, e.cx, e.cy + e.ar * 0.7, { size: 12, color: MUTED, weight: 500 });
    });
    this.seats.forEach((s) => {
      if (this.flash[s] <= 0) return;
      const st = e.seat[s];
      g.beginPath(); g.arc(st.hx, st.hy, e.BH, 0, Math.PI * 2); g.strokeStyle = COLORS[s]; g.lineWidth = 3; g.stroke();
    });
  }
}

export const LUCK = [
  { id: "greedyjar", title: "Greedy Jar", cat: "Luck", tag: "Hold while coins pour in. Let go before it cracks.", Game: GreedyJar,
    rules: ["Hold your button to get in on the jar.", "Coins pour in faster and faster. Let go to bank what’s in it.", "If the jar cracks while you’re holding, you get nothing. Three jars, most coins wins."] },
  { id: "hotpotato", title: "Hot Potato", cat: "Luck", tag: "Pass the bomb left or right before it goes off on you.", Game: HotPotato,
    rules: ["The bomb rolls to one player.", "When it’s in front of you, pass it to the player on your left or right. Your buttons light up when you can.", "The fuse is random. If it goes off in front of you, you’re out. Last one left wins."] },
  { id: "balloon", title: "Balloon Pump", cat: "Luck", tag: "Pump it up. Every balloon pops at a different size.", Game: BalloonPump,
    rules: ["Tap PUMP to blow up your balloon.", "Every balloon pops at a secret size. Tap STOP to lock it in.", "Biggest balloon that hasn’t popped wins."] },
  { id: "lastholding", title: "Last One Holding", cat: "Luck", tag: "Hold on. Last to let go before the boom wins.", Game: LastHolding,
    rules: ["Everyone holds their button when the game starts.", "The fuse burns at a random speed.", "Last to let go before it explodes wins. Still holding when it blows? You’re out."] },
  { id: "auction", title: "Blind Auction", cat: "Luck", tag: "Secret bids for gems. Everyone pays what they bid.", Game: BlindAuction,
    rules: ["You start with 10 coins. Three lots of gems come up.", "Tap +1 and −1 to set your bid. Bids are hidden, so count your taps.", "Highest bid wins the gems (a tie splits them), but everyone pays what they bid. Most gems wins."] },
];
