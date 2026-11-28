# Party Arcade

Party minigames for phones.

- **One phone:** lay a phone or tablet flat on the table. 2–9 players each get a zone (corners for up to 4, strips round the edges for more, best on a tablet) and play 20 quick minigames (Quick Draw, Tug of War, Sumo, Greedy Jar…). Computer players can fill empty seats, or play against you solo. Party mode picks games at random until someone has 5 crowns. Works offline once the page has loaded.
- **Each phone:** one person creates a room and everyone else joins with a 6-character code or an invite link. 9 live games (Hot Potato, Musical Chairs, Paint War, Bomb Squad…) for 2–9 players. Needs internet.

The site is plain files in `docs/`, hosted on GitHub Pages. The live games go through a small relay, a Cloudflare Worker in `relay/`. It passes messages between phones and stores nothing.

## Put it online

**The site (GitHub Pages)**

1. Repo **Settings → Pages**. Under "Build and deployment", pick **Deploy from a branch**, branch `main`, folder `/docs`, and save.
2. After a minute the site is at `https://<your-github-name>.github.io/party-arcade/`.

**The relay (Cloudflare, once)**

1. In the Cloudflare dashboard: **Workers & Pages → Create → Import a repository**, and pick this repo.
2. Under the build settings, set **Root directory** to `relay`. Leave everything else as it is and deploy.
3. It shows an address like `party-arcade-relay.yourname.workers.dev`. Opening it shows `{"app":"party-arcade-relay","v":1}`.
4. Put that address in `RELAY` in `docs/js/config.js`. (If you leave it empty, the Each phone screen asks for it and remembers it on that phone.)

Every push to `main` updates both the site and the relay. Before pushing a change to the site, run `python3 tools/bump-version.py` so phones load the new files instead of old cached ones.

Prefer a terminal for the relay? `npx wrangler login`, then `npx wrangler deploy` inside `relay/`.

## Run it locally

Any static file server works, for example:

```
python3 -m http.server 8000 --directory docs
```

Then open http://localhost:8000. To test the live games, also run `npx wrangler dev` inside `relay/` and open `http://localhost:8000/?relay=127.0.0.1:8787`.

## How it's built

- `docs/js/local/`: the one-phone engine (`engine.js`), the drawings (`sprites.js`) and the minigames (`reflex.js`, `arcade.js`, `luck.js`). Each minigame is a class that extends `Mini`, with a `bot()` method for computer players.
- `relay/worker.js`: the relay. Each room is a Durable Object that passes messages between the host and the guests.
- `docs/js/online/net.js`: talks to the relay. The relay only knows a host and guests, so the host's phone keeps the player list, runs the game and is the clock everyone syncs to.
- `docs/js/online/online.js`: rooms and the lobby. `live1.js` and `live2.js` hold the live games. Each one has a `Host` class (the rules, on the host's phone) and a `View` class (what every phone shows).

No build step. Just HTML, CSS and JavaScript modules.
