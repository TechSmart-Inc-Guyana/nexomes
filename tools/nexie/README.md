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
(`netlify/lib/cleaning.js`). Each request is held on a Google Calendar and saved as a row
in the team's Cleaning Requests database (`netlify/lib/notion.js`). Setup, once:

1. Share the NexOmes Cleaning Google Calendar with the service account
   (`GOOGLE_SA_EMAIL`), permission "Make changes to events".
   `GOOGLE_CLEANING_CALENDAR_ID` holds that calendar's ID.
2. Create an internal connection in Notion, share the Cleaning Requests and Owner
   Assessment Requests databases with it, and set its secret as `NOTION_TOKEN` (secret).
   The databases can be empty: the first request adds the columns.
3. Set `NOTION_CLEANING_DB_ID` and `NOTION_ASSESSMENT_DB_ID` to the two database IDs.

Until these are done the page still works: it falls back to an email request, and the
owner assessment form keeps saving to Supabase.
Prices live in two places that must match: the `S` table in `public/cleaning/index.html`
and `BEDS` / `SERVICES` in `netlify/lib/cleaning.js`.
