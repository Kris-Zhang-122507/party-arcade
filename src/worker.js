// Party Arcade: serves the site (from ./public) and runs one Durable Object per room.
//
// The room is a thin relay. The first player to join is the host: their phone runs
// the game rules and sends out the game state. Everyone else sends their actions
// (taps, picks, guesses) to the host through the room. If the host leaves, the next
// player in join order takes over.
//
// Messages (JSON):
//   client -> room   {t:"act", d}            action, forwarded to the host with {from, at}
//   host   -> room   {t:"pub", d}            state for everyone
//   host   -> room   {t:"priv", to, d}       state for one player
//   client -> room   {t:"ping", c}           clock sync, answered with {t:"pong", c, now}
//   client -> room   {t:"name", name}        rename
//   room   -> client {t:"roster", players, host, you, now}

import { DurableObject } from "cloudflare:workers";

const MAX_PLAYERS = 8;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const m = url.pathname.match(/^\/ws\/([A-Za-z0-9]{3,8})$/);
    if (m) {
      const id = env.ROOMS.idFromName(m[1].toUpperCase());
      return env.ROOMS.get(id).fetch(request);
    }
    return env.ASSETS.fetch(request);
  },
};

export class Room extends DurableObject {
  async fetch(request) {
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Expected a WebSocket", { status: 426 });
    }
    const url = new URL(request.url);
    const pid = (url.searchParams.get("pid") || crypto.randomUUID()).slice(0, 48);
    const name = cleanName(url.searchParams.get("name"));

    // Same player reconnecting: drop their old socket but keep their place and colour.
    let prev = null;
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a && a.pid === pid) {
        prev = a;
        try { ws.close(4000, "Replaced by a newer connection"); } catch {}
      }
    }

    const live = this.players().filter((p) => p.pid !== pid);
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    if (!prev && live.length >= MAX_PLAYERS) {
      this.ctx.acceptWebSocket(server);
      server.send(JSON.stringify({ t: "full" }));
      server.close(4001, "Room is full");
      return new Response(null, { status: 101, webSocket: client });
    }

    const seq = ((await this.ctx.storage.get("seq")) || 0) + 1;
    await this.ctx.storage.put("seq", seq);
    const used = new Set(live.map((p) => p.color));
    let color = 0;
    if (prev && !used.has(prev.color)) color = prev.color;
    else while (used.has(color)) color++;

    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ pid, name, color, joined: prev ? prev.joined : seq });
    this.sendRoster();
    return new Response(null, { status: 101, webSocket: client });
  }

  players(exclude) {
    const out = [];
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude) continue;
      const a = ws.deserializeAttachment();
      if (a && a.pid) out.push({ ...a, ws });
    }
    out.sort((x, y) => x.joined - y.joined);
    return out;
  }

  hostOf(list) {
    return list.length ? list[0] : null;
  }

  sendRoster(exclude) {
    const list = this.players(exclude);
    const host = this.hostOf(list);
    const players = list.map(({ pid, name, color }) => ({ pid, name, color }));
    for (const p of list) {
      send(p.ws, { t: "roster", players, host: host && host.pid, you: p.pid, now: Date.now() });
    }
  }

  async webSocketMessage(ws, raw) {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    const me = ws.deserializeAttachment();
    if (!me) return;
    const list = this.players();
    const host = this.hostOf(list);
    const isHost = host && host.ws === ws;

    switch (msg.t) {
      case "ping":
        send(ws, { t: "pong", c: msg.c, now: Date.now() });
        break;
      case "act":
        if (host) send(host.ws, { t: "act", from: me.pid, d: msg.d, at: Date.now() });
        break;
      case "pub":
        if (!isHost) return;
        for (const p of list) send(p.ws, { t: "pub", d: msg.d, now: Date.now() });
        break;
      case "priv":
        if (!isHost) return;
        for (const p of list) if (p.pid === msg.to) send(p.ws, { t: "priv", d: msg.d, now: Date.now() });
        break;
      case "name":
        me.name = cleanName(msg.name);
        ws.serializeAttachment(me);
        this.sendRoster();
        break;
    }
  }

  async webSocketClose(ws) {
    this.sendRoster(ws);
  }

  async webSocketError(ws) {
    this.sendRoster(ws);
  }
}

function send(ws, obj) {
  try { ws.send(JSON.stringify(obj)); } catch {}
}

function cleanName(s) {
  const n = String(s || "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 16);
  return n || "Player";
}
