import { HostBase, View, rand, randi, pick, shuffle, buzz, audioCtx } from "./base.js?v=202611291228";
import { esc } from "../ui.js?v=202611291228";

/* =========================================================
   Hot Potato (live): the bomb is on one phone at a time.
   Swipe it to the player sitting on your left or right.
   ========================================================= */
class PotatoHost extends HostBase {
  start() { this.round(); }
  round() {
    this.phase = "play"; this.holder = pick(this.alive); this.from = 0; this.passes = 0;
    this.fuseAt = this.now() + rand(9000, 18000); this.lastPass = this.now(); this.boom = null; this.send();
  }
  // Seating order is the order of this.pids (set by the host in the lobby). dir -1 = left, +1 = right.
  neighbour(pid, dir) {
    const ring = this.pids.filter((p) => this.alive.includes(p));
    const i = ring.indexOf(pid);
    return ring[(i + dir + ring.length) % ring.length];
  }
  send() { this.api.pub({ phase: this.phase, alive: this.alive, order: this.pids, holder: this.holder, from: this.from, passes: this.passes, boom: this.boom }); }
  act(from, d) {
    if (this.phase !== "play" || from !== this.holder || !d || (d.dir !== -1 && d.dir !== 1)) return;
    if (this.now() - this.lastPass < 300) return;
    this.holder = this.neighbour(from, d.dir); this.from = -d.dir; this.passes++;
    this.lastPass = this.now(); this.send();
  }
  tick(now) {
    if (this.phase === "play" && now >= this.fuseAt) {
      this.boom = this.holder; this.alive = this.alive.filter((p) => p !== this.holder);
      this.phase = "boom"; this.until = now + 3500; this.send();
    } else if (this.phase === "boom" && now >= this.until) {
      if (this.alive.length <= 1) return this.api.end(this.alive, "Last one standing");
      this.round();
    }
  }
  onLeft() {
    if (this.alive.length <= 1) return this.api.end(this.alive, "Everyone else left");
    if (this.phase === "play" && !this.alive.includes(this.holder)) { this.holder = pick(this.alive); this.send(); }
  }
}
class PotatoView extends View {
  init() {
    // Swipe detection: a quick horizontal drag anywhere on the screen throws the bomb.
    this.sw = (e) => {
      if (e.type === "pointerdown") { this.x0 = e.clientX; this.y0 = e.clientY; return; }
      if (this.x0 == null) return;
      const dx = e.clientX - this.x0, dy = e.clientY - this.y0; this.x0 = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.2) this.throw(dx < 0 ? -1 : 1);
    };
    window.addEventListener("pointerdown", this.sw); window.addEventListener("pointerup", this.sw);
  }
  cleanup() { window.removeEventListener("pointerdown", this.sw); window.removeEventListener("pointerup", this.sw); }
  throw(dir) {
    if (!this.s || this.s.phase !== "play" || this.s.holder !== this.me() || this.thrown === this.s.passes) return;
    this.thrown = this.s.passes; this.ctx.act({ dir }); buzz(30);
    this.flyDir = dir; this.paint();
  }
  ring(s) { return s.order.filter((p) => s.alive.includes(p)); }
  nb(s, pid, dir) { const r = this.ring(s), i = r.indexOf(pid); return r[(i + dir + r.length) % r.length]; }
  changed() {
    const mine = this.s.phase === "play" && this.s.holder === this.me();
    if (mine && !this.had) buzz([80, 40, 80]);
    if (this.s.passes !== this.thrown) this.flyDir = 0;
    this.had = mine;
  }
  seats(s) {
    return `<div class="chips" style="justify-content:center">${s.order.map((p) => {
      const out = !s.alive.includes(p), has = s.phase === "play" && p === s.holder;
      return `<span class="chip" style="${out ? "opacity:.35;text-decoration:line-through;" : ""}${has ? "border-color:#FF5A4E;color:#FF5A4E" : ""}"><i style="background:${this.col(p)}"></i>${this.nm(p)}${p === this.me() ? " (you)" : ""}${has ? " · bomb" : ""}</span>`;
    }).join("")}</div>`;
  }
  html(s) {
    const me = this.me(), alive = s.alive.includes(me);
    if (s.phase === "boom") {
      if (s.boom === me) return `<div class="huge" style="color:#FF5A4E;font-size:clamp(72px,26vw,120px)">BOOM</div><p class="center" style="font-size:18px">It went off on you. You’re out.</p>${this.seats(s)}`;
      if (alive) return `<div class="huge" style="color:#3DDC84">SAFE</div><p class="center" style="font-size:18px">It went off on <b style="color:${this.col(s.boom)}">${this.nm(s.boom)}</b>. You survived.</p><p class="center muted">${s.alive.length} left. Next bomb coming…</p>${this.seats(s)}`;
      return `<div class="huge" style="font-size:40px">OUT</div><p class="center">${this.nm(s.boom)} is out too.</p>${this.seats(s)}`;
    }
    if (!alive) return `<div class="huge" style="font-size:40px">YOU’RE OUT</div><p class="center muted">Watch the bomb go round.</p>${this.seats(s)}`;
    if (s.holder === me && s.passes !== this.thrown) {
      const L = this.nb(s, me, -1), R = this.nb(s, me, 1);
      return `<p class="kicker center">You’ve got the bomb</p>
        <div class="center pulse" aria-hidden="true" style="touch-action:none"><svg width="170" height="170" viewBox="0 0 150 150"><circle cx="70" cy="85" r="52" fill="#2A2A32" stroke="#FF5A4E" stroke-width="6"/><path d="M100 45 Q120 20 132 28" stroke="#ECECEF" stroke-width="5" fill="none"/><circle cx="133" cy="27" r="8" fill="#FFC93C"/></svg></div>
        <div class="huge" style="font-size:34px">SWIPE IT AWAY</div>
        <p class="center muted">Swipe left or right to pass it to the person beside you.</p>
        <div class="grid" style="grid-template-columns:1fr 1fr">
          <button class="btn" data-a="dir" data-v="-1" style="min-height:64px;border-color:${this.col(L)}">← ${this.nm(L)}</button>
          <button class="btn" data-a="dir" data-v="1" style="min-height:64px;border-color:${this.col(R)}">${this.nm(R)} →</button>
        </div>`;
    }
    if (s.holder === me) return `<div class="huge" style="font-size:40px">${this.flyDir < 0 ? "← GONE" : "GONE →"}</div>${this.seats(s)}`;
    const r = this.ring(s), mi = r.indexOf(me), hi = r.indexOf(s.holder), n = r.length;
    const right = (hi - mi + n) % n, left = (mi - hi + n) % n, steps = Math.min(left, right);
    const where = steps === 1 ? (right === 1 && left === 1 ? "next to you" : right === 1 ? "right next to you, on your right" : "right next to you, on your left") : `${steps} seats ${left < right ? "to your left" : "to your right"}`;
    return `<div class="huge" style="font-size:40px;color:${steps === 1 ? "#FF9F43" : "#ECECEF"}">${steps === 1 ? "IT’S CLOSE" : "SAFE FOR NOW"}</div>
      <p class="center" style="font-size:18px"><b style="color:${this.col(s.holder)}">${this.nm(s.holder)}</b> has it, ${where}.</p>${this.seats(s)}`;
  }
  on(a, v) { if (a === "dir") this.throw(+v); }
}

/* =========================================================
   Musical Chairs: music on every phone, tap when it stops.
   ========================================================= */
const NOTES = [523, 659, 784, 659, 587, 698, 880, 698, 523, 659, 784, 1047, 988, 784, 659, 587];
class ChairsHost extends HostBase {
  start() { this.roundNo = 0; this.round(); }
  round() {
    this.roundNo++; this.phase = "music"; this.taps = {};
    this.startAt = this.now() + 2000; this.stopAt = this.startAt + rand(4000, 12000);
    this.send();
  }
  send(extra = {}) { this.api.pub({ phase: this.phase, startAt: this.startAt, stopAt: this.stopAt, alive: this.alive, round: this.roundNo, ...extra }); }
  act(from, d) {
    if (this.phase !== "music" || !this.alive.includes(from) || this.taps[from] != null || !d || typeof d.tap !== "number") return;
    this.taps[from] = d.tap;
  }
  tick(now) {
    if (this.phase === "music" && now > this.stopAt && (now > this.stopAt + 6000 || this.alive.every((p) => this.taps[p] != null))) {
      const times = {};
      this.alive.forEach((p) => { const t = this.taps[p]; times[p] = t == null ? null : t < this.stopAt ? -1 : Math.round(t - this.stopAt); });
      const bad = (p) => times[p] === null || times[p] === -1;
      let outs = this.alive.filter(bad);
      if (!outs.length) { const worst = Math.max(...this.alive.map((p) => times[p])); outs = this.alive.filter((p) => times[p] === worst); }
      if (outs.length === this.alive.length) outs = [];
      this.alive = this.alive.filter((p) => !outs.includes(p));
      this.phase = "result"; this.until = now + 3500; this.send({ times, outs });
    } else if (this.phase === "result" && now >= this.until) {
      if (this.alive.length <= 1) return this.api.end(this.alive, "Fastest fingers");
      this.round();
    }
  }
  onLeft() { if (this.alive.length <= 1) this.api.end(this.alive, "Everyone else left"); }
}
class ChairsView extends View {
  init() { this.loop(() => this.frame()); }
  changed() { if (this.s.phase === "music") { this.tapped = null; this.nextNote = this.s.startAt; this.ni = 0; } }
  frame() {
    const s = this.s; if (!s || s.phase !== "music") return;
    const now = this.ctx.now(), a = audioCtx();
    // schedule notes slightly ahead, only while the music is meant to play
    if (a && a.state === "running") {
      while (this.nextNote < now + 250 && this.nextNote < s.stopAt) {
        if (this.nextNote >= now - 30) {
          const t = a.currentTime + Math.max(0, (this.nextNote - now) / 1000);
          const o = a.createOscillator(), g = a.createGain();
          o.type = "triangle"; o.frequency.value = NOTES[this.ni % NOTES.length];
          o.connect(g); g.connect(a.destination);
          g.gain.setValueAtTime(0.1, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
          o.start(t); o.stop(t + 0.18);
        }
        this.nextNote += 180; this.ni++;
      }
    }
    const state = now < s.startAt ? "ready" : now < s.stopAt ? "play" : "stop";
    if (state !== this.vis) { this.vis = state; this.paint(); if (state === "stop") buzz(120); }
  }
  html(s) {
    const me = this.me(), alive = s.alive.includes(me);
    if (s.phase === "result") {
      const rows = Object.entries(s.times).sort((a, b) => (a[1] < 0 || a[1] === null ? 1e9 : a[1]) - (b[1] < 0 || b[1] === null ? 1e9 : b[1]));
      return `<p class="kicker">Round ${s.round}</p><div class="board">${rows.map(([p, t]) => `<div class="brow ${s.outs.includes(p) ? "" : "win"}"><span class="sw" style="background:${this.col(p)}"></span><span class="nm">${this.nm(p)}${s.outs.includes(p) ? " · out" : ""}</span><span class="sc">${t === null ? "–" : t < 0 ? "early" : t + "ms"}</span></div>`).join("")}</div>`;
    }
    if (!alive) return `<div class="huge" style="font-size:40px">YOU’RE OUT</div><p class="center muted">Watch the rest. ${s.alive.length} left.</p>`;
    const v = this.vis || "ready";
    const tapped = this.tapped;
    const label = tapped ? (tapped === "early" ? "TOO EARLY" : "TAPPED") : v === "stop" ? "TAP!" : v === "play" ? "WAIT…" : "GET READY";
    const audio = audioCtx(), muted = !audio || audio.state !== "running";
    return `<p class="kicker">Round ${s.round} · ${s.alive.length} players</p>
      <div class="huge ${v === "play" ? "pulse" : ""}" style="font-size:44px;color:${v === "stop" ? "#FFC93C" : "#ECECEF"}">${v === "play" ? "♪ MUSIC ♪" : v === "stop" ? "IT STOPPED" : "…"}</div>
      <button class="btn pad" data-a="tap" ${tapped ? "disabled" : ""} style="min-height:220px;${v === "stop" && !tapped ? "background:#FFC93C;color:#131316;border:0" : ""}">${label}</button>
      ${muted ? `<button class="btn ghost" data-a="sound">Tap here to turn sound on</button>` : `<p class="center muted small">Tap before the music stops and you’re out.</p>`}`;
  }
  on(a) {
    if (a === "sound") { const x = audioCtx(); x && x.resume(); setTimeout(() => this.paint(), 100); return; }
    if (a === "tap" && !this.tapped) {
      const now = this.ctx.now();
      this.tapped = now < this.s.stopAt ? "early" : "ok";
      this.ctx.act({ tap: now }); this.paint();
    }
  }
}

/* =========================================================
   Paint War: one shared grid, tap to claim squares.
   ========================================================= */
const PCOLS = 6, PROWS = 8;
class PaintHost extends HostBase {
  start() {
    this.cells = Array(PCOLS * PROWS).fill(-1); this.lock = Array(PCOLS * PROWS).fill(0);
    this.idx = {}; this.pids.forEach((p, i) => (this.idx[p] = i));
    this.startAt = this.now() + 3000; this.endAt = this.startAt + 30000; this.send();
  }
  send() { this.api.pub({ cells: this.cells, startAt: this.startAt, endAt: this.endAt, order: this.pids }); this.dirty = false; this.last = this.now(); }
  act(from, d, at) {
    const now = this.now();
    if (now < this.startAt || now > this.endAt || !d || !(d.c >= 0 && d.c < this.cells.length)) return;
    if (this.lock[d.c] > now || this.cells[d.c] === this.idx[from]) return;
    this.cells[d.c] = this.idx[from]; this.lock[d.c] = now + 700; this.dirty = true;
  }
  tick(now) {
    if (this.dirty && now - this.last > 90) this.send();
    if (now >= this.endAt && !this.done) {
      this.done = true;
      const count = {}; this.pids.forEach((p, i) => (count[p] = this.cells.filter((c) => c === i).length));
      this.api.end(this.bestBy(count), "Most squares", this.pids.map((p) => [this.name(p), count[p] + " squares"]));
    }
  }
}
class PaintView extends View {
  init() { this.loop(() => { const s = this.s; if (!s) return; const k = this.secsTo(this.ctx.now() < s.startAt ? s.startAt : s.endAt) + (this.ctx.now() < s.startAt ? "s" : ""); if (k !== this.k) { this.k = k; const el = this.root.querySelector("[data-t]"); if (el) el.textContent = this.ctx.now() < s.startAt ? "Starts in " + k : k + "s"; else this.paint(); } }); }
  html(s) {
    const counts = s.order.map((p, i) => [p, s.cells.filter((c) => c === i).length]).sort((a, b) => b[1] - a[1]);
    const colOf = (i) => (i < 0 ? "var(--panel-2)" : this.col(s.order[i]));
    const pre = this.ctx.now() < s.startAt, k = this.secsTo(pre ? s.startAt : s.endAt);
    return `<div class="hud"><span class="chip"><i style="background:${this.col(this.me())}"></i>You</span><span class="tm" data-t>${pre ? "Starts in " + k : k + "s"}</span></div>
      <div class="grid" style="grid-template-columns:repeat(${PCOLS},minmax(0,1fr))">${s.cells.map((c, i) => `<button class="cell" data-a="c" data-v="${i}" aria-label="Square ${i + 1}" style="background:${colOf(c)}"></button>`).join("")}</div>
      <div class="chips">${counts.map(([p, n]) => this.chip(p, " · " + n)).join("")}</div>`;
  }
  on(a, v, b) { if (a === "c") { this.ctx.act({ c: +v }); b.style.background = this.col(this.me()); } }
}

/* =========================================================
   Bomb Squad: the number climbs, cash out before the boom.
   ========================================================= */
const K = 0.17;
class BombHost extends HostBase {
  start() { this.roundNo = 0; this.totals = {}; this.pids.forEach((p) => (this.totals[p] = 0)); this.round(); }
  round() {
    this.roundNo++; this.phase = "run"; this.cashed = {};
    this.startAt = this.now() + 2500;
    const m = Math.min(30, Math.max(1.05, 0.97 / (1 - Math.random())));
    this.crashAt = this.startAt + (Math.log(m) / K) * 1000; this.crashM = m;
    this.send();
  }
  send() { this.api.pub({ phase: this.phase, round: this.roundNo, startAt: this.startAt, cashed: this.cashed, totals: this.totals, crashM: this.phase === "boom" ? this.crashM : null }); }
  act(from, d, at) {
    if (this.phase !== "run" || this.cashed[from] != null || !d || !d.cash) return;
    const t = Math.min(at, this.now());
    if (t < this.startAt || t >= this.crashAt) return;
    this.cashed[from] = Math.round(Math.exp((K * (t - this.startAt)) / 1000) * 100) / 100; this.send();
  }
  tick(now) {
    if (this.phase === "run" && now >= this.crashAt) {
      Object.entries(this.cashed).forEach(([p, m]) => (this.totals[p] = Math.round((this.totals[p] + m) * 100) / 100));
      this.phase = "boom"; this.until = now + 3500; this.send();
    } else if (this.phase === "boom" && now >= this.until) {
      if (this.roundNo >= 3) return this.api.end(this.bestBy(this.totals), "Highest total after 3 rounds", this.pids.map((p) => [this.name(p), this.totals[p].toFixed(2)]));
      this.round();
    }
  }
}
class BombView extends View {
  init() { this.loop(() => { const el = this.root.querySelector("[data-m]"); if (!el || !this.s || this.s.phase !== "run") return; const now = this.ctx.now(); el.textContent = now < this.s.startAt ? "Starts in " + this.secsTo(this.s.startAt) : Math.exp((K * (now - this.s.startAt)) / 1000).toFixed(2) + "×"; }); }
  html(s) {
    const me = this.me(), mine = s.cashed[me];
    const list = Object.entries(s.cashed).sort((a, b) => b[1] - a[1]);
    return `<div class="hud"><span class="kicker">Round ${s.round} of 3</span><span class="muted small">Your total ${(s.totals[me] || 0).toFixed(2)}</span></div>
      ${s.phase === "boom" ? `<div class="huge" style="color:#FF5A4E">BOOM</div><p class="center">It blew at <b>${s.crashM.toFixed(2)}×</b>. ${mine ? "You got out with " + mine.toFixed(2) + "×." : "You didn’t get out."}</p>`
        : `<div class="huge" data-m style="font-size:clamp(48px,18vw,88px)">1.00×</div>
           <button class="btn pad" data-a="cash" ${mine ? "disabled" : ""} style="min-height:180px;${mine ? "" : "background:#3DDC84;color:#131316;border:0"}">${mine ? "Out at " + mine.toFixed(2) + "×" : "Cash out"}</button>`}
      <div class="chips">${list.length ? list.map(([p, m]) => this.chip(p, " · " + m.toFixed(2) + "×")).join("") : `<span class="muted small">Nobody has cashed out yet.</span>`}</div>`;
  }
  on(a) { if (a === "cash") this.ctx.act({ cash: true }); }
}

/* =========================================================
   Sprint: the same six quick challenges on every phone.
   ========================================================= */
const ODD = [["b", "d"], ["p", "q"], ["O", "Q"], ["M", "N"], ["6", "9"], ["E", "F"], ["u", "v"]];
const INKS = { RED: "#FF5A4E", BLUE: "#4D8DFF", YELLOW: "#FFC93C", GREEN: "#3DDC84" };
function makeChallenge() {
  const type = pick(["big", "odd", "stroop", "order"]);
  if (type === "big") { const nums = shuffle(Array.from({ length: 60 }, (_, i) => i + 10)).slice(0, 4); return { type, nums, ans: nums.indexOf(Math.max(...nums)) }; }
  if (type === "odd") { const [a, b] = pick(ODD); return { type, a, b, ans: randi(0, 8) }; }
  if (type === "stroop") { const names = Object.keys(INKS), word = pick(names), ink = pick(names.filter((n) => n !== word)); return { type, word, ink, opts: shuffle(names), ans: ink }; }
  const spots = shuffle([...Array(9).keys()]).slice(0, 5); return { type, spots };
}
class SprintHost extends HostBase {
  start() {
    this.ch = Array.from({ length: 6 }, makeChallenge); this.prog = {}; this.done = [];
    this.startAt = this.now() + 3000; this.endAt = this.startAt + 90000; this.send();
  }
  send() { this.api.pub({ ch: this.ch, prog: this.prog, done: this.done, startAt: this.startAt }); }
  act(from, d) {
    if (!d || typeof d.step !== "number" || this.now() < this.startAt) return;
    const cur = this.prog[from] || 0;
    if (d.step !== cur) return;
    this.prog[from] = cur + 1;
    if (this.prog[from] >= this.ch.length) this.done.push({ p: from, t: this.now() - this.startAt });
    this.send();
    if (this.done.length === this.pids.length) this.finish();
  }
  tick(now) { if (now > this.endAt && !this.ended) this.finish(); }
  finish() {
    if (this.ended) return; this.ended = true;
    const first = this.done[0];
    this.api.end(first ? [first.p] : [], first ? "Finished in " + (first.t / 1000).toFixed(1) + "s" : "Nobody finished", this.done.map((d, i) => [i + 1 + ". " + this.name(d.p), (d.t / 1000).toFixed(1) + "s"]));
  }
}
class SprintView extends View {
  init() { this.i = 0; this.sub = 0; this.lockUntil = 0; this.loop(() => { if (!this.s) return; const pre = this.ctx.now() < this.s.startAt; if (pre !== this.pre) { this.pre = pre; this.paint(); } else if (pre) { const el = this.root.querySelector("[data-t]"); if (el) el.textContent = this.secsTo(this.s.startAt); } if (this.locked && Date.now() > this.lockUntil) { this.locked = false; this.paint(); } }); }
  changed() { const p = this.s.prog[this.me()] || 0; if (p > this.i) { this.i = p; this.sub = 0; } }
  html(s) {
    const n = s.ch.length;
    const bars = s.ch && Object.keys(s.prog).length ? `<div class="stack">${Object.entries(s.prog).map(([p, k]) => `<div class="row"><span style="width:70px" class="small">${this.nm(p)}</span><div class="bar" style="flex:1"><div style="width:${(k / n) * 100}%;background:${this.col(p)}"></div></div></div>`).join("")}</div>` : "";
    if (this.ctx.now() < s.startAt) return `<div class="huge" data-t>${this.secsTo(s.startAt)}</div><p class="center muted">Six quick challenges. Same ones for everyone. Wrong taps freeze you for a second.</p>`;
    if (this.i >= n) return `<div class="huge" style="font-size:44px">DONE</div><p class="center muted">Waiting for the others.</p>${bars}`;
    const c = s.ch[this.i], lock = this.locked ? "disabled" : "";
    let body = "";
    if (c.type === "big") body = `<p class="center">Tap the <b>biggest</b> number</p><div class="grid" style="grid-template-columns:1fr 1fr">${c.nums.map((v, k) => `<button class="btn pad" data-a="pick" data-v="${k}" ${lock}>${v}</button>`).join("")}</div>`;
    if (c.type === "odd") body = `<p class="center">Tap the odd one out</p><div class="grid" style="grid-template-columns:repeat(3,1fr)">${Array.from({ length: 9 }, (_, k) => `<button class="btn pad" style="text-transform:none;font-size:40px" data-a="pick" data-v="${k}" ${lock}>${k === c.ans ? c.b : c.a}</button>`).join("")}</div>`;
    if (c.type === "stroop") body = `<p class="center">Tap the colour of the <b>ink</b></p><div class="huge" style="color:${INKS[c.ink]}">${c.word}</div><div class="grid" style="grid-template-columns:1fr 1fr">${c.opts.map((o) => `<button class="btn" style="min-height:64px" data-a="pick" data-v="${o}" ${lock}>${o}</button>`).join("")}</div>`;
    if (c.type === "order") body = `<p class="center">Tap 1 to 5 in order</p><div class="grid" style="grid-template-columns:repeat(3,1fr)">${Array.from({ length: 9 }, (_, k) => { const num = c.spots.indexOf(k) + 1; return num ? `<button class="btn pad" data-a="ord" data-v="${num}" ${num <= this.sub ? "disabled" : lock}>${num}</button>` : `<span></span>`; }).join("")}</div>`;
    return `<div class="hud"><span class="kicker">${this.i + 1} / ${n}</span>${this.locked ? `<span class="chip" style="color:#FF5A4E">FROZEN</span>` : ""}</div>${body}${bars}`;
  }
  ok() { this.ctx.act({ step: this.i }); this.i++; this.sub = 0; this.paint(); }
  wrong() { this.locked = true; this.lockUntil = Date.now() + 1000; buzz(80); this.paint(); }
  on(a, v) {
    if (this.locked) return;
    const c = this.s.ch[this.i];
    if (!c) return;
    if (a === "pick") { const good = c.type === "stroop" ? v === c.ans : +v === c.ans; good ? this.ok() : this.wrong(); }
    if (a === "ord") { if (+v === this.sub + 1) { this.sub++; if (this.sub === 5) this.ok(); else this.paint(); } else this.wrong(); }
  }
}

export const LIVE1 = [
  { id: "potato", title: "Hot Potato", tag: "The bomb is on someone’s phone. Swipe it to the person beside you.", min: 2, max: 9, Host: PotatoHost, View: PotatoView,
    rules: ["Sit in the seating order shown in the lobby.", "The bomb lands on one person’s phone. Swipe left or right to pass it to the person sitting on that side.", "The fuse is random. If it goes off on your phone, you’re out. Last one left wins."] },
  { id: "chairs", title: "Musical Chairs", tag: "Music plays on every phone. Tap when it stops.", min: 2, max: 9, Host: ChairsHost, View: ChairsView,
    rules: ["Music plays on everyone’s phone at the same time.", "When it stops, tap as fast as you can. Tap early and you’re out.", "Slowest each round is out. Last one left wins."] },
  { id: "paint", title: "Paint War", tag: "Tap squares to paint them your colour. 30 seconds.", min: 2, max: 9, Host: PaintHost, View: PaintView,
    rules: ["Everyone sees the same grid.", "Tap squares to paint them your colour. You can paint over other people’s.", "Most squares after 30 seconds wins."] },
  { id: "bomb", title: "Bomb Squad", tag: "The number climbs. Cash out before it blows.", min: 2, max: 9, Host: BombHost, View: BombView,
    rules: ["A number climbs on everyone’s phone.", "Tap Cash out to lock in the number. If it blows before you cash out, you get nothing.", "Three rounds. Highest total wins."] },
  { id: "sprint", title: "Sprint", tag: "Six quick challenges. Same ones for everyone.", min: 2, max: 9, Host: SprintHost, View: SprintView,
    rules: ["Everyone gets the same six quick challenges.", "Wrong taps freeze you for a second.", "First to finish all six wins."] },
];
