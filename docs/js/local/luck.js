import { Mini, COLORS, INK, MUTED, LINE, rand, randi, pick, clamp, dist, sfx, buzz } from "./engine.js";

/* ---------------- Greedy Jar ---------------- */
class GreedyJar extends Mini {
  static labels = ["HOLD"];
  init() { this.score = this.seats.map(() => 0); this.jar = 0; this.newJar(); }
  newJar() {
    this.jar++; this.phase = "gather"; this.t = 2.2; this.v = 0; this.inJar = new Set();
    this.crackAt = rand(2.5, 10); this.seats.forEach((s) => (this.status[s] = "HOLD TO JOIN"));
  }
  release(s) {
    if (this.phase !== "pour" || !this.inJar.has(s)) return;
    const got = Math.floor(this.v);
    this.inJar.delete(s); this.score[s] += got; this.status[s] = "BANKED +" + got; sfx("blip");
  }
  update(dt) {
    this.t -= dt;
    if (this.phase === "gather" && this.t <= 0) {
      this.phase = "pour"; this.el = 0;
      this.seats.forEach((s) => { if (this.e.held[s][0]) { this.inJar.add(s); this.status[s] = "HOLDING"; } else this.status[s] = "SITTING OUT"; });
      if (!this.inJar.size) { this.t = 1.5; this.phase = "after"; }
    } else if (this.phase === "pour") {
      this.el += dt; this.v += (2 + this.el * 2.2) * dt;
      if (this.el >= this.crackAt) {
        this.inJar.forEach((s) => (this.status[s] = "CRACKED · 0"));
        this.inJar.clear(); this.phase = "after"; this.t = 1.8; sfx("pop"); buzz(150); this.cracked = true;
      } else if (!this.inJar.size) { this.phase = "after"; this.t = 1.2; this.cracked = false; }
    } else if (this.phase === "after" && this.t <= 0) {
      if (this.jar >= 3) return this.endByScore();
      this.newJar();
    }
  }
  draw(g) {
    const e = this.e, W = e.ar * 0.9, H = e.ar * 1.1, x = e.cx - W / 2, y = e.cy - H / 2;
    g.strokeStyle = this.phase === "after" && this.cracked ? "#FF5A4E" : INK; g.lineWidth = 4;
    g.strokeRect(x, y, W, H);
    g.fillRect(x + W * 0.25, y - 14, W * 0.5, 10);
    const fill = this.phase === "pour" || this.phase === "after" ? Math.min(1, this.v / 40) : 0;
    g.fillStyle = "#FFC93C"; g.fillRect(x + 4, y + H - 4 - (H - 8) * fill, W - 8, (H - 8) * fill);
    if (this.phase === "after" && this.cracked) {
      g.strokeStyle = "#FF5A4E"; g.lineWidth = 3; g.beginPath(); g.moveTo(x + W * 0.7, y); g.lineTo(x + W * 0.55, y + H * 0.3); g.lineTo(x + W * 0.72, y + H * 0.45); g.lineTo(x + W * 0.5, y + H * 0.75); g.stroke();
    }
    e.both(g, () => {
      const txt = this.phase === "gather" ? "EVERYONE HOLD" : this.phase === "pour" ? "+" + Math.floor(this.v) : this.cracked ? "CRACK!" : "JAR " + this.jar + " DONE";
      e.text(g, txt, e.cx, e.cy + H / 2 + 30, { size: 26, color: this.phase === "pour" ? "#FFC93C" : INK });
      e.text(g, "JAR " + this.jar + " OF 3 · LET GO TO BANK", e.cx, e.cy + H / 2 + 58, { size: 12, color: MUTED });
    });
  }
}

/* ---------------- Hot Potato ---------------- */
// Seats in clockwise order around the table (bottom-left, top-left, top-right, bottom-right).
const RING = [0, 2, 1, 3];
class HotPotato extends Mini {
  static buttons = 2;
  static labels = ["◀ PASS", "PASS ▶"];
  init() { this.round(); }
  round() {
    const al = this.alive();
    this.holder = pick(al); this.prev = -1; this.fuse = rand(4, 9); this.travel = 0.5;
    const st = this.e.seat[this.holder]; this.bx = this.e.cx; this.by = this.e.cy; this.from = [this.e.cx, this.e.cy];
    this.pause = 0;
  }
  target(s) { const e = this.e, st = e.seat[s]; return [e.cx + (st.hx - e.cx) * 0.62, e.cy + (st.hy - e.cy) * 0.62]; }
  // Facing the middle of the table, the player on your left is the next one clockwise.
  neighbour(s, dir) {
    const ring = RING.filter((x) => x < this.n && !this.out[x]);
    const i = ring.indexOf(s);
    return ring[(i + (dir ? -1 : 1) + ring.length) % ring.length];
  }
  press(s, b) {
    if (s !== this.holder || this.travel > 0 || this.pause > 0) return;
    this.prev = s; this.from = [this.bx, this.by]; this.holder = this.neighbour(s, b); this.travel = 0.3; sfx("blip");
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
      if (!this.e.result) this.pause = 1.2;
    }
  }
  draw(g) {
    const e = this.e;
    const r = e.ar * 0.16 * (1 + Math.sin(e.clock * (12 - this.fuse)) * 0.05);
    if (this.pause > 0) {
      g.beginPath(); g.arc(this.bx, this.by, e.ar * 0.5 * (1.2 - this.pause), 0, Math.PI * 2); g.fillStyle = "rgba(255,159,67,0.6)"; g.fill(); return;
    }
    g.beginPath(); g.arc(this.bx, this.by, r, 0, Math.PI * 2); g.fillStyle = "#2A2A32"; g.fill();
    g.lineWidth = 4; g.strokeStyle = COLORS[this.holder]; g.stroke();
    g.strokeStyle = "#ECECEF"; g.lineWidth = 3; g.beginPath(); g.moveTo(this.bx + r * 0.5, this.by - r * 0.8); g.quadraticCurveTo(this.bx + r, this.by - r * 1.4, this.bx + r * 1.2, this.by - r * 1.1); g.stroke();
    g.fillStyle = Math.sin(e.clock * 30) > 0 ? "#FFC93C" : "#FF5A4E"; g.beginPath(); g.arc(this.bx + r * 1.2, this.by - r * 1.1, 5, 0, Math.PI * 2); g.fill();
  }
}

/* ---------------- Balloon Pump ---------------- */
class BalloonPump extends Mini {
  static buttons = 2;
  static labels = ["PUMP", "STOP"];
  init() {
    this.size = this.seats.map(() => 0); this.pop = this.seats.map(() => randi(6, 30));
    this.done = this.seats.map(() => false); this.left = 20; this.score = this.size;
  }
  press(s, b) {
    if (this.done[s]) return;
    if (b === 1) { this.done[s] = true; this.status[s] = "STOPPED"; sfx("blip"); return; }
    this.size[s]++; sfx("tick");
    if (this.size[s] >= this.pop[s]) { this.size[s] = 0; this.done[s] = true; this.status[s] = "POP!"; sfx("pop"); buzz(120); }
  }
  update(dt) {
    this.left -= dt;
    if (this.left <= 0 || this.done.every((d) => d)) {
      const best = Math.max(...this.size);
      if (best === 0) return this.end([], "Every balloon popped");
      this.end(this.seats.filter((s) => this.size[s] === best), "Biggest balloon: " + best);
    }
  }
  draw(g) {
    const e = this.e;
    this.seats.forEach((s) => {
      const st = e.seat[s], x = e.cx + (st.hx - e.cx) * 0.42, y = e.cy + (st.hy - e.cy) * 0.42;
      const r = e.ar * (0.08 + this.size[s] * 0.012);
      if (this.status[s] === "POP!") { e.seatText(g, s, "POP", x, y, { size: 26, color: COLORS[s] }); return; }
      g.beginPath(); g.ellipse(x, y, r * 0.9, r, 0, 0, Math.PI * 2); g.fillStyle = COLORS[s]; g.fill();
      e.seatText(g, s, String(this.size[s]), x, y, { size: Math.max(14, r * 0.6), color: "#0D0D10" });
    });
    e.both(g, () => e.text(g, Math.ceil(this.left) + "s", e.cx, e.cy + 12, { size: 16, color: MUTED }));
  }
}

/* ---------------- Last One Holding ---------------- */
class LastHolding extends Mini {
  static labels = ["HOLD"];
  init() { this.fuse = rand(6, 16); this.el = 0; this.rel = this.seats.map(() => null); this.spark = 0; this.v = 1; }
  begin() {
    this.seats.forEach((s) => { if (!this.e.held[s][0]) { this.rel[s] = -1; this.status[s] = "NOT HOLDING"; } else this.status[s] = "HOLDING"; });
  }
  release(s) {
    if (this.rel[s] !== null) return;
    this.rel[s] = this.el; this.status[s] = "LET GO " + this.el.toFixed(1) + "s"; sfx("blip");
  }
  update(dt) {
    this.el += dt;
    this.v = clamp(this.v + rand(-1.5, 1.5) * dt, 0.4, 1.8);
    this.spark = Math.min(0.97, this.spark + (dt / 12) * this.v);
    if (this.el >= this.fuse) {
      sfx("pop"); buzz(250);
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
    g.beginPath(); g.arc(e.cx, e.cy, e.ar * 0.22, 0, Math.PI * 2); g.fillStyle = "#2A2A32"; g.fill();
    g.strokeStyle = "#7A6A50"; g.lineWidth = 5;
    g.beginPath(); g.arc(e.cx, e.cy, R, -Math.PI / 2 + this.spark * Math.PI * 2, Math.PI * 1.5); g.stroke();
    const a = -Math.PI / 2 + this.spark * Math.PI * 2;
    g.fillStyle = Math.sin(e.clock * 40) > 0 ? "#FFC93C" : "#FF5A4E";
    g.beginPath(); g.arc(e.cx + Math.cos(a) * R, e.cy + Math.sin(a) * R, 8, 0, Math.PI * 2); g.fill();
    e.both(g, () => e.text(g, "LAST TO LET GO WINS", e.cx, e.cy + e.ar * 0.4, { size: 14, color: MUTED }));
  }
}

/* ---------------- Blind Auction ---------------- */
class BlindAuction extends Mini {
  static buttons = 2;
  static labels = ["−1", "+1"];
  init() {
    this.coins = this.seats.map(() => 10); this.gems = this.seats.map(() => 0); this.score = this.gems;
    this.lot = 0; this.next();
  }
  next() {
    this.lot++; this.prize = randi(2, 9); this.bid = this.seats.map(() => 0); this.phase = "bid"; this.t = 7; this.flash = this.seats.map(() => 0);
    this.seats.forEach((s) => (this.status[s] = this.coins[s] + " COINS"));
  }
  press(s, b) {
    if (this.phase !== "bid") return;
    this.bid[s] = clamp(this.bid[s] + (b ? 1 : -1), 0, this.coins[s]);
    this.flash[s] = 0.15; sfx("tick");
  }
  update(dt) {
    this.t -= dt; this.flash = this.flash.map((f) => Math.max(0, f - dt));
    if (this.phase === "bid" && this.t <= 0) {
      const top = Math.max(...this.bid), tops = this.seats.filter((s) => this.bid[s] === top);
      this.seats.forEach((s) => { this.coins[s] -= this.bid[s]; this.status[s] = "BID " + this.bid[s]; });
      this.winner = top > 0 && tops.length === 1 ? tops[0] : -1;
      if (this.winner >= 0) this.gems[this.winner] += this.prize;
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
    const e = this.e;
    g.save(); g.translate(e.cx, e.cy); g.rotate(Math.PI / 4);
    const r = e.ar * 0.28; g.fillStyle = "#2ED3D3"; g.fillRect(-r / 2, -r / 2, r, r); g.restore();
    e.both(g, () => {
      e.text(g, this.prize + " GEMS", e.cx, e.cy + e.ar * 0.42, { size: 26 });
      const sub = this.phase === "bid" ? `LOT ${this.lot}/3 · ${Math.ceil(this.t)}s · bids are secret, count your taps`
        : this.winner >= 0 ? (["Red", "Blue", "Yellow", "Green"][this.winner] + " wins the lot") : "Tie, nobody wins it";
      e.text(g, sub, e.cx, e.cy + e.ar * 0.62, { size: 12, color: MUTED, weight: 500 });
    });
    this.seats.forEach((s) => {
      if (this.flash[s] <= 0) return;
      const [x, y] = e.toScreen(s, ...e.buttonPos(s, 0).slice(0, 2));
      g.beginPath(); g.arc(x, y, e.R * 1.5, 0, Math.PI * 2); g.strokeStyle = COLORS[s]; g.lineWidth = 3; g.stroke();
    });
  }
}

export const LUCK = [
  { id: "greedyjar", title: "Greedy Jar", cat: "Luck", tag: "Hold while coins pour in. Let go before it cracks.", Game: GreedyJar,
    rules: ["Hold your button to get in on the jar.", "Coins pour in faster and faster. Let go to bank what’s in it.", "If the jar cracks while you’re holding, you get nothing. Three jars, most coins wins."] },
  { id: "hotpotato", title: "Hot Potato", cat: "Luck", tag: "Pass the bomb left or right before it goes off on you.", Game: HotPotato,
    rules: ["The bomb rolls to one player.", "When it’s in front of you, pass it to the player on your left or right.", "The fuse is random. If it goes off in front of you, you’re out. Last one left wins."] },
  { id: "balloon", title: "Balloon Pump", cat: "Luck", tag: "Pump it up. Every balloon pops at a different size.", Game: BalloonPump,
    rules: ["Tap PUMP to blow up your balloon.", "Every balloon pops at a secret size. Tap STOP to lock it in.", "Biggest balloon that hasn’t popped wins."] },
  { id: "lastholding", title: "Last One Holding", cat: "Luck", tag: "Hold on. Last to let go before the boom wins.", Game: LastHolding,
    rules: ["Everyone holds their button when the game starts.", "The fuse burns at a random speed.", "Last to let go before it explodes wins. Still holding when it blows? You’re out."] },
  { id: "auction", title: "Blind Auction", cat: "Luck", tag: "Secret bids for gems. Everyone pays what they bid.", Game: BlindAuction,
    rules: ["You start with 10 coins. Three lots of gems come up.", "Tap +1 and −1 to set your bid. Bids are hidden, so count your taps.", "Highest bid wins the gems, but everyone pays what they bid. Most gems wins."] },
];
