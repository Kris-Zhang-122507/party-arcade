# Party Arcade

Party minigames for phones.

- **One phone:** lay a phone or tablet flat on the table. 2–4 players each own a corner and play 21 quick minigames (Quick Draw, Tug of War, Sumo, Greedy Jar…). Party mode picks games at random until someone has 5 crowns. Works offline once the page has loaded.
- **Each phone:** one person creates a room and everyone else joins with a 6-character code or an invite link. 10 live games (Hot Potato, Musical Chairs, Paint War, Bomb Squad…) for 2–8 players. Needs internet.

The site is plain files in `docs/`, hosted on GitHub Pages. The live games go through the same **whiteboard-relay** Cloudflare Worker that Whiteboard uses, so there's nothing new to set up on Cloudflare.

## Put it online

1. Repo **Settings → Pages**. Under "Build and deployment", pick **Deploy from a branch**, branch `main`, folder `/docs`, and save.
2. In `docs/js/config.js`, put your relay address in `RELAY`, like `"whiteboard-relay.yourname.workers.dev"`. (If you leave it empty, the Each phone screen asks for it and remembers it on that phone.)
3. After a minute the site is at `https://<your-github-name>.github.io/party-arcade/`.

Every push to `main` updates the site.

## Run it locally

Any static file server works, for example:

```
python3 -m http.server 8000 --directory docs
```

Then open http://localhost:8000. To test the live games against a relay running on your computer (`wrangler dev` in the whiteboard-relay folder), open `http://localhost:8000/?relay=127.0.0.1:8787`.

## How it's built

- `docs/js/local/`: the one-phone engine (`engine.js`) and the minigames (`reflex.js`, `arcade.js`, `luck.js`). Each minigame is a class that extends `Mini`.
- `docs/js/online/net.js`: talks to the relay. The relay only knows a host and guests, so the host's phone keeps the player list, runs the game and is the clock everyone syncs to.
- `docs/js/online/online.js`: rooms and the lobby. `live1.js` and `live2.js` hold the live games. Each one has a `Host` class (the rules, on the host's phone) and a `View` class (what every phone shows).

No build step. Just HTML, CSS and JavaScript modules.
