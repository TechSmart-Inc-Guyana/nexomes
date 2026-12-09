# Nexie 3D engine (NexOmes Cleaning page)

Source for `public/cleaning/nexie-engine.js`, the script that animates Nexie on `/cleaning/`.
The page works without it: it shows `nexie-still.webp` until the engine has loaded.

- `engine.js` — the engine (three.js). Nexie stands on any element with `data-nx-perch`
  and hops between them as the page scrolls.
- `public/cleaning/nexie-rig.glb` — the rigged model, meshopt-compressed
  (`npx @gltf-transform/cli meshopt nexie-rig-source.glb nexie-rig.glb`).

Rebuild after editing `engine.js`:

```sh
npm i --no-save three@0.187 esbuild
npx esbuild tools/nexie/engine.js --bundle --minify --format=iife --target=es2019 \
  --outfile=public/cleaning/nexie-engine.js
```

## Booking

The form on `/cleaning/` posts to `/submit-cleaning` and reads `/cleaning-slots`
(`netlify/lib/cleaning.js`). Setup, once:

1. Create a Google Calendar for cleaning jobs and share it with the service account
   (`GOOGLE_SA_EMAIL`) with "Make changes to events".
2. Set `GOOGLE_CLEANING_CALENDAR_ID` in Netlify to that calendar's ID.
3. Run `supabase/schema.sql` in the Supabase SQL Editor (adds `cleaning_requests`).

Until these are done the page still works: it falls back to an email request.
Prices live in two places that must match: the `S` table in `public/cleaning/index.html`
and `BEDS` / `SERVICES` in `netlify/lib/cleaning.js`.
