# Party Arcade

Party minigames for phones.

- **One phone:** lay a phone or tablet flat on the table. 2–4 players each own a corner and play 21 quick minigames (Quick Draw, Tug of War, Sumo, Greedy Jar…). Party mode picks games at random until someone has 5 crowns. Works offline once the page has loaded.
- **Each phone:** one person creates a room and everyone else joins with a 4-letter code. 10 live games (Hot Potato, Musical Chairs, Paint War, Bomb Squad…) for 2–8 players. Needs internet.

Everything runs on one Cloudflare Worker: it serves the site from `public/` and runs each room as a Durable Object. It fits in the Workers free plan.

## Put it online (Cloudflare, connected to this repo)

1. In the Cloudflare dashboard go to **Workers & Pages → Create → Import a repository**.
2. Pick this GitHub repo. Leave the build command empty and the deploy command as `npx wrangler deploy`.
3. Deploy. You'll get a link like `https://party-arcade.<your-name>.workers.dev`.

After that, every push to `main` redeploys automatically.

Or deploy from your own computer:

```
npm install
npx wrangler login
npm run deploy
```

## Run it locally

```
npm install
npm run dev
```

Open http://localhost:8787. To try Each phone mode with friends on the same Wi-Fi, run `npx wrangler dev --ip 0.0.0.0` and open your computer's local IP on their phones.

## How it's built

- `src/worker.js`: the Worker and the `Room` Durable Object. The room is a relay: the first player to join is the host, and the host's phone runs the game rules.
- `public/js/local/`: the one-phone engine (`engine.js`) and the minigames (`reflex.js`, `arcade.js`, `luck.js`). Each minigame is a class that extends `Mini`.
- `public/js/online/`: the room connection (`net.js`), lobby (`online.js`) and live games (`live1.js`, `live2.js`). Each live game has a `Host` class (rules, on the host's phone) and a `View` class (what every phone shows).

No build step. The site is plain HTML, CSS and JavaScript modules.
