// Room connection through the whiteboard relay (a Cloudflare Worker, see README).
//
// The relay only knows "host" and "guests": guests' messages go to the host, and the
// host sends messages to one guest at a time. So the host's phone keeps the player
// list and sends everyone the game. Its clock is the shared clock everyone syncs to.
//
// Both sides get the same events: "roster", "pub", "priv", "act" (host only) and "status".

export const ROOM_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MAX_PLAYERS = 8;

function wsBase(relay) {
  const host = relay.replace(/^[a-z]+:\/\//i, "").replace(/\/.*$/, "");
  return (/^(localhost|127\.|192\.168\.|10\.)/.test(host) ? "ws://" : "wss://") + host;
}
function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch {} return null; }
function randomId(n) { const a = new Uint8Array(n); crypto.getRandomValues(a); return Array.from(a, (x) => (x % 36).toString(36)).join(""); }
function cleanName(s) { return String(s || "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 16) || "Player"; }

export class Net {
  constructor({ relay, code, name, host }) {
    this.relay = relay; this.code = code; this.name = cleanName(name); this.isHost = !!host;
    this.handlers = {}; this.offset = 0; this.samples = []; this.closed = false; this.everOpen = false;
    this.pid = store("pa-pid") || randomId(16); store("pa-pid", this.pid);
    if (this.isHost) {
      this.key = store("pa-key-" + code) || randomId(24); store("pa-key-" + code, this.key);
      this.peers = [{ pid: this.pid, name: this.name, color: 0, g: null }];
      this.byG = new Map();
    }
    this.open();
  }

  on(type, fn) { (this.handlers[type] = this.handlers[type] || []).push(fn); return this; }
  emit(type, msg) { (this.handlers[type] || []).forEach((fn) => fn(msg)); }

  open() {
    const url = `${wsBase(this.relay)}/room/${this.code}` + (this.isHost ? `?role=host&key=${this.key}` : "");
    let ws;
    try { ws = this.ws = new WebSocket(url); } catch { this.emit("status", "bad-relay"); return; }
    ws.onopen = () => {
      clearInterval(this.ping);
      this.ping = setInterval(() => this.raw('{"t":"ping"}'), 25000);
      if (!this.isHost) { this.raw(JSON.stringify({ t: "hello", pid: this.pid, name: this.name })); this.sync(); }
    };
    ws.onmessage = (ev) => {
      if (ev.data === '{"t":"pong"}') return;
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      this.isHost ? this.hostMsg(m) : this.guestMsg(m);
    };
    ws.onerror = () => {};
    ws.onclose = (ev) => {
      clearInterval(this.ping);
      if (this.closed) return;
      const code = ev.code;
      if (!this.isHost && (code === 4404 && !this.everOpen)) return this.stop("no-room");
      if (!this.isHost && code === 4002) return this.stop("ended");
      if (code === 4001 || code === 4008) return this.stop("full");
      if (this.isHost && code === 1006 && !this.everOpen && (this.fails = (this.fails || 0) + 1) > 3) return this.stop("bad-relay");
      this.emit("status", "reconnecting");
      this.retry = Math.min((this.retry || 0) + 1, 8);
      if (!this.isHost && this.retry >= 8 && code === 4404) return this.stop("ended");
      setTimeout(() => !this.closed && this.open(), 600 * this.retry);
    };
  }
  stop(why) { this.closed = true; this.emit("status", why); try { this.ws.close(1000); } catch {} }
  raw(s) { if (this.ws && this.ws.readyState === 1) this.ws.send(s); }

  /* ---------- host side ---------- */
  hostMsg(m) {
    if (m.t === "ready") {
      if (this.everOpen) {
        // Back after a dropout: the relay closed everyone, so wait for them to say hello again.
        this.peers.forEach((p) => { if (p.g) { this.byG.delete(p.g); p.g = null; } });
        clearTimeout(this.prune);
        this.prune = setTimeout(() => { const n = this.peers.length; this.peers = this.peers.filter((p) => p.pid === this.pid || p.g); if (this.peers.length !== n) this.sendRoster(); }, 20000);
      }
      this.everOpen = true; this.retry = 0; this.emit("status", "open"); this.sendRoster(); return;
    }
    if (m.t === "close") { const p = this.byG.get(m.g); this.byG.delete(m.g); if (p && p.g === m.g) { this.peers = this.peers.filter((x) => x !== p); this.sendRoster(); } return; }
    if (m.t !== "msg") return;
    let d; try { d = JSON.parse(m.d); } catch { return; }
    if (d.t === "hello") {
      const pid = String(d.pid || "").slice(0, 32);
      if (!pid || pid === this.pid) return this.kick(m.g);
      let p = this.peers.find((x) => x.pid === pid);
      if (!p) {
        if (this.peers.length >= MAX_PLAYERS) { this.toG(m.g, { t: "full" }); return this.kick(m.g, 4001, "The room is full"); }
        const used = new Set(this.peers.map((x) => x.color));
        let color = 0; while (used.has(color)) color++;
        p = { pid, name: cleanName(d.name), color, g: m.g };
        this.peers.push(p);
      } else {
        if (p.g && p.g !== m.g) this.kick(p.g, 4000, "Replaced");
        p.g = m.g; p.name = cleanName(d.name);
      }
      this.byG.set(m.g, p);
      this.sendRoster();
      return;
    }
    const p = this.byG.get(m.g);
    if (!p) return;
    if (d.t === "sync") return this.toG(m.g, { t: "syncr", c: d.c, now: Date.now() });
    if (d.t === "act") this.emit("act", { from: p.pid, d: d.d, at: Date.now() });
  }
  toG(g, obj) { this.raw(JSON.stringify({ t: "msg", g, d: JSON.stringify(obj) })); }
  kick(g, code = 4000, reason = "") { this.raw(JSON.stringify({ t: "close", g, code, reason })); }
  roster() { return this.peers.map(({ pid, name, color }) => ({ pid, name, color })); }
  sendRoster() {
    const players = this.roster(), now = Date.now();
    this.emit("roster", { players, host: this.pid, you: this.pid, now });
    this.peers.forEach((p) => p.g && this.toG(p.g, { t: "roster", players, host: this.pid, you: p.pid, now }));
  }

  /* ---------- guest side ---------- */
  guestMsg(m) {
    if (m.t === "roster") { this.everOpen = true; this.retry = 0; this.emit("status", "open"); }
    if (m.t === "syncr") return this.pong(m);
    if (m.t === "full") return this.stop("full");
    this.emit(m.t, m);
  }
  sync() {
    let n = 0;
    const tick = () => { if (this.closed || !this.ws || this.ws.readyState !== 1) return; this.raw(JSON.stringify({ t: "sync", c: performance.now() })); if (++n < 6) setTimeout(tick, 250); };
    tick();
    clearInterval(this.syncTimer);
    this.syncTimer = setInterval(() => { n = 3; tick(); }, 15000);
  }
  pong(m) {
    const rtt = performance.now() - m.c;
    this.samples.push({ rtt, offset: m.now - (Date.now() - rtt / 2) });
    this.samples = this.samples.sort((a, b) => a.rtt - b.rtt).slice(0, 5);
    this.offset = this.samples[0].offset;
  }

  /* ---------- shared API ---------- */
  now() { return this.isHost ? Date.now() : Date.now() + this.offset; }
  act(d) {
    if (this.isHost) queueMicrotask(() => this.emit("act", { from: this.pid, d, at: Date.now() }));
    else this.raw(JSON.stringify({ t: "act", d }));
  }
  pub(d) {
    if (!this.isHost) return;
    const now = Date.now();
    queueMicrotask(() => this.emit("pub", { d, now }));
    this.peers.forEach((p) => p.g && this.toG(p.g, { t: "pub", d, now }));
  }
  priv(to, d) {
    if (!this.isHost) return;
    const now = Date.now();
    if (to === this.pid) return queueMicrotask(() => this.emit("priv", { d, now }));
    const p = this.peers.find((x) => x.pid === to);
    if (p && p.g) this.toG(p.g, { t: "priv", d, now });
  }
  close() {
    this.closed = true; clearInterval(this.ping); clearInterval(this.syncTimer);
    try { this.ws.close(1000, "left"); } catch {}
  }
}
