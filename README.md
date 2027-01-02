# Chess Arena

React + TypeScript (Vite), chess.js, react-chessboard, Stockfish 19 (WASM, Web Worker), Supabase.

```bash
npm install
npm run dev      # http://localhost:3000
npm test         # unit tests, incl. translation completeness
npm run build    # type-check + production build in dist/
```

## Layout

- `locales/` – `kk.json`, `ru.json`, `en.json`; a test fails if keys or placeholders differ
- `src/pages`, `src/components` – screens and shared UI (`GameView` serves every game mode)
- `src/game` – pure local game logic; `src/engine` – Stockfish wrapper, evaluation, grading
- `public/stand/index.html` – Play with a Stand: the whole game in one self-contained file, with five stands: The World, Star Platinum, D4C, King Crimson and Tusk Act 1–4 (its tests: `tests/stand-game.test.ts`)
  - Online battles use the same account as ordinary chess, with a separate stand rating, queue, invites (`/stand/?battle=<id>`) and history. Tables and functions: `supabase/migrations/*_stand_online.sql`. `public/stand/supabase.js` is the unmodified browser build of `@supabase/supabase-js`
  - `supabase/functions/stand` replays and judges every action (`battle.ts`, tests: `tests/stand-online.test.ts`) with `engine.js`, a copy of the page's engine. The deployed function loads that file from the commit named in its `deno.json`: after changing the engine, push the new `engine.js`, put the commit there and deploy the function again
  - The stands' voices are synthetic speech made with Open JTalk and the voice "NIT ATR503 M001" (Nagoya Institute of Technology, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)), modified
- `src/online` – auth, matchmaking, friend invites, requests to the server
- `supabase/migrations` – tables, row-level security, matchmaking, Elo
- `supabase/functions/game` – validates every online move, clock and result; `rules.ts` is shared with the browser

## Supabase

`.env` (not committed; see `.env.example`) holds the project URL, publishable key (public by design) and database region.
For another project: apply `supabase/migrations`, deploy the `game` function, update `.env`.

Under Authentication → URL Configuration, set the Site URL to where the app is hosted.
The built-in email sender is heavily rate-limited; configure custom SMTP before launch.

## Hosting on GitHub Pages

`docs/` is the ready-built site: https://damirzhalgasov012-create.github.io/chess-arena/
After changing the code, run `npm run pages` (with `.env` present) and push `docs/`.
Settings → Pages: deploy from branch `main`, folder `/docs`.

## Hosting elsewhere

`dist/` is a static site. Rewrite unknown paths to `index.html`.

## Licence note

`public/stockfish` is Stockfish, under GPLv3 (see `LICENSE.txt` there). Source:
https://github.com/nmrugg/stockfish.js
