# Nexie 3D engine (NexOmes Cleaning page)

Source for `public/cleaning/nexie-engine.js`, the script that animates Nexie on `/cleaning/`.
The page works without it: it shows `nexie-still.webp` until the engine has loaded.

- `engine.js` — the engine (three.js). Nexie stands on any element with `data-nx-perch`
  and hops between them as the page scrolls.
  - Her canvas (`#nx-gl`) is a small box in the page around her, not a layer fixed over the
    screen. It scrolls with the content, so the browser keeps her in step with the page, and
    only the pixels near her are drawn. A hop moves the box with a CSS transform.
  - The engine reads the page layout once (`layout()`), then again only on a resize, when the
    page changes height, and every 1.5 s as a safety net. The frame loop does no layout reads.
  - A perch inside a `position: sticky` (or fixed) box moves on the page while the visitor scrolls, so the
    cached position goes stale. `layout()` marks those perches, `follow()` re-reads only them each frame, and
    while one is stuck to the screen the canvas switches to `position: fixed` so the browser keeps her on it.
    On the cleaning page that is the estimate sidebar of the quote form (desktop widths only).
  - The opening show belongs to the hero and never holds her back. If the visitor scrolls on before it starts she
    skips it (`skip(true)`), part-way through she drops it (`skip(false)`); the glass clears and she goes to the
    perch they are looking at. 'Watch Nexie clean' (`ask()`) plays the whole show again.
  - The box size comes from `BOX` (in units of her height). If a new pose reaches further,
    widen `BOX`, or she will be clipped at the canvas edge.
  - On slow devices it lowers its own resolution (`pace()`), and on 120 Hz screens it draws at 60.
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
