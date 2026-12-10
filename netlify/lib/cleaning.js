import { hasNotion, createRow, updateRow } from './notion.js'
import { TZ, zoneParts, zoned, calendarPost } from './booking.js'

// NexOmes Cleaning booking API, shared by netlify/functions/{cleaning-slots,submit-cleaning}.js
// and the Vite dev middleware. The page at /cleaning/ posts here.
//
// A request is saved as a row in the team's Cleaning Requests database (see notion.js) and
// held on the NexOmes Cleaning Google Calendar as a "Pending" event that fills its time
// window, so the same window can't be taken twice. The crew confirms by editing that event.
// One job runs at a time: a window is full as soon as anything on the calendar overlaps it.
//
// Uses the same service account as the assessment calls (GOOGLE_SA_EMAIL, GOOGLE_SA_PRIVATE_KEY)
// and its own calendar, GOOGLE_CLEANING_CALENDAR_ID, shared with that account
// ("Make changes to events"). The database needs NOTION_TOKEN and NOTION_CLEANING_DB_ID.
// Without the calendar, requests are still saved; without the database, they are still held
// on the calendar. If neither works the page falls back to email.

const DAYS_AHEAD = 60
const CHUNK_MS = 28 * 86_400_000 // free/busy is asked for in four-week pieces
const LEAD_MS = 2 * 60 * 60 * 1000 // a window can be requested until 2 hours before it starts

// Time windows, New York time [start hour, end hour]. Sunday has one afternoon window.
export const WINDOWS = {
  am: { label: 'Morning 8 to 11', from: 8, to: 11 },
  mid: { label: 'Midday 11 to 3', from: 11, to: 15 },
  pm: { label: 'Afternoon 3 to 6', from: 15, to: 18 },
  sun: { label: 'Sunday afternoon', from: 12, to: 18 },
}
const windowsFor = dow => (dow === 0 ? ['sun'] : ['am', 'mid', 'pm'])

// Prices: keep in step with the S table in public/cleaning/index.html
const BEDS = [['Studio / 1BR', 100], ['2BR', 125], ['3BR', 165], ['4BR+', 210]]
const SERVICES = {
  str: { name: 'Short-term rental turnover' },
  standard: { name: 'Standard recurring clean', rate: 0.10, min: 130 },
  deep: { name: 'Deep clean', rate: 0.16, min: 225 },
  moveout: { name: 'Move-out / unit turnover', rate: 0.18, min: 250, inclusive: true },
  post: { name: 'Post-construction / post-renovation', rate: 0.25, min: 400, inclusive: true },
}

const hasCalendar = env => Boolean(env.GOOGLE_SA_EMAIL && env.GOOGLE_SA_PRIVATE_KEY && env.GOOGLE_CLEANING_CALENDAR_ID)

const emailOk = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)
const text = (v, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const pad = n => String(n).padStart(2, '0')
const isoDay = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`

// "YYYY-MM-DD" → { y, m, d, dow } when it is a real calendar day
function parseDay(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '')
  if (!m) return null
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const dt = new Date(Date.UTC(y, mo - 1, d))
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null
  return { y, m: mo, d, dow: dt.getUTCDay() }
}

// Start and end instants of a window on a day
function span(day, key) {
  const w = WINDOWS[key]
  return [zoned(day.y, day.m, day.d, w.from, 0), zoned(day.y, day.m, day.d, w.to, 0)]
}

// Days that can be booked: today through DAYS_AHEAD, in New York
function bookableDays(now = Date.now()) {
  const t = zoneParts(now)
  const days = []
  for (let i = 0; i <= DAYS_AHEAD; i++) {
    const dt = new Date(Date.UTC(t.year, t.month - 1, t.day + i))
    days.push({ y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate(), dow: dt.getUTCDay() })
  }
  return days
}

// [[start, end], …] in ms for the cleaning calendar between two instants
async function busyTimes(env, from, to) {
  const id = env.GOOGLE_CLEANING_CALENDAR_ID
  const pieces = []
  for (let a = from; a < to; a += CHUNK_MS) pieces.push([a, Math.min(a + CHUNK_MS, to)])
  const results = await Promise.all(pieces.map(([a, b]) => calendarPost(env, '/freeBusy', {
    timeMin: new Date(a).toISOString(), timeMax: new Date(b).toISOString(), timeZone: TZ, items: [{ id }],
  })))
  return results.flatMap(j => {
    const cal = j.calendars?.[id]
    if (!cal || cal.errors?.length) throw new Error('Google Calendar: ' + (cal?.errors?.[0]?.reason || 'calendar not found'))
    return cal.busy.map(b => [Date.parse(b.start), Date.parse(b.end)])
  })
}

const overlaps = ([from, to], busy) => busy.some(([s, e]) => s < to && e > from)

// GET → { live, full: { "YYYY-MM-DD": ["am", …] }, through } — the windows that can't be taken.
// live:false means there is no calendar to check, so the page offers every window as a request.
export async function handleCleaningSlots(env, now = Date.now()) {
  const days = bookableDays(now)
  const last = days.at(-1)
  const through = isoDay(last.y, last.m, last.d)
  if (!hasCalendar(env)) return { statusCode: 200, body: { success: true, live: false, full: {}, through } }
  try {
    const busy = await busyTimes(env, now, span(last, 'pm')[1])
    const full = {}
    for (const day of days) {
      const taken = windowsFor(day.dow).filter(k => {
        const s = span(day, k)
        return s[0] - LEAD_MS < now || overlaps(s, busy)
      })
      if (taken.length) full[isoDay(day.y, day.m, day.d)] = taken
    }
    return { statusCode: 200, body: { success: true, live: true, full, through } }
  } catch (e) {
    console.error('[cleaning] slots:', e.message)
    // The page still works as a plain request form
    return { statusCode: 200, body: { success: true, live: false, full: {}, through } }
  }
}

// The estimate the page shows, worked out again here so the saved figure can be trusted
function estimate(f) {
  const s = SERVICES[f.service]
  let total
  if (f.service === 'str') total = BEDS[f.bedrooms][1] + 25 * f.laundry_loads
  else total = Math.max(s.min, f.sqft * s.rate)
  if (f.pets) total += 25
  if (!s.inclusive) total += (f.inside_oven ? 35 : 0) + (f.inside_fridge ? 35 : 0)
  return Math.round(total)
}

// Checks and tidies the posted form → { error } or { f }
function clean(raw, now) {
  const f = {
    service: text(raw.service, 20), town: text(raw.town, 80),
    name: text(raw.name, 200), email: text(raw.email, 320), phone: text(raw.phone, 40),
    address: text(raw.address, 300), notes: text(raw.notes, 4000),
    pets: raw.pets === true, inside_oven: raw.inside_oven === true, inside_fridge: raw.inside_fridge === true,
    bedrooms: null, sqft: null, laundry_loads: 0,
    checkout_at: null, checkin_at: null, day: null, window: null,
  }
  if (!SERVICES[f.service]) return { error: 'Choose a service.' }
  if (!f.name) return { error: 'Add your name so we know who to contact.' }
  if (!emailOk(f.email)) return { error: 'Enter a valid email address.' }
  if (f.phone && f.phone.replace(/\D/g, '').length < 10) return { error: 'Enter a 10-digit phone number, or leave it empty.' }

  if (f.service === 'str') {
    const b = Number(raw.bedrooms)
    if (!Number.isInteger(b) || b < 0 || b >= BEDS.length) return { error: 'Choose the number of bedrooms.' }
    f.bedrooms = b
    const loads = Number(raw.laundry_loads)
    f.laundry_loads = Number.isInteger(loads) && loads >= 0 && loads <= 10 ? loads : 0
    // Guest checkout and next check-in: day plus minutes after midnight
    for (const [k, dayKey, minKey] of [['checkout_at', 'checkout_date', 'checkout_min'], ['checkin_at', 'checkin_date', 'checkin_min']]) {
      const d = parseDay(raw[dayKey]), min = Number(raw[minKey])
      if (d && Number.isInteger(min) && min >= 0 && min < 1440) f[k] = new Date(zoned(d.y, d.m, d.d, Math.floor(min / 60), min % 60)).toISOString()
    }
  } else {
    const sq = Number(raw.sqft)
    if (!Number.isFinite(sq) || sq < 200 || sq > 20000) return { error: 'Enter the square footage, between 200 and 20,000.' }
    f.sqft = Math.round(sq)
  }

  // A day and window are optional: without them it is a quote request
  if (raw.day || raw.window) {
    const d = parseDay(raw.day)
    if (!d || !WINDOWS[raw.window]) return { error: 'Choose a day and a time.' }
    if (d.dow === 0 && f.service !== 'str') return { error: 'Sundays are for short-term rental turnovers only. Choose another day.' }
    if (!windowsFor(d.dow).includes(raw.window)) return { error: 'That time is not offered on that day. Choose another.' }
    const s = span(d, raw.window)
    const lastDay = bookableDays(now).at(-1)
    if (s[0] - LEAD_MS < now) return { error: 'That time is too soon to book online. Choose a later time, or call us.' }
    if (s[0] > span(lastDay, 'pm')[1]) return { error: 'That day is too far ahead to book online. Choose an earlier day.' }
    f.day = d
    f.window = raw.window
  }
  return { f }
}

function reference(now) {
  const p = zoneParts(now)
  return 'NXC-' + String(p.year).slice(2) + pad(p.month) + '-' + Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, 'X')
}

const when = iso => new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso))

function describe(f, row) {
  const s = SERVICES[f.service]
  const size = f.service === 'str' ? BEDS[f.bedrooms][0] : `${f.sqft.toLocaleString('en-US')} sq ft`
  const extras = [f.pets && 'pets', !s.inclusive && f.inside_oven && 'inside oven', !s.inclusive && f.inside_fridge && 'inside refrigerator'].filter(Boolean)
  return [
    `Status: PENDING. Confirm with the host, then rename this event and set the real start and end time.`,
    `To send the host a calendar invite, add ${f.email} as a guest.`, '',
    `Service: ${s.name}`, `Size: ${size}`, `Town: ${f.town || '—'}`,
    ...(f.service === 'str' ? [`Laundry loads: ${f.laundry_loads}`] : []),
    ...(f.checkout_at ? [`Guest checks out: ${when(f.checkout_at)}`] : []),
    ...(f.checkin_at ? [`Next guest checks in: ${when(f.checkin_at)}`] : []),
    ...(extras.length ? [`Extras: ${extras.join(', ')}`] : []),
    `Estimate shown: $${row.estimate}`, '',
    `Name: ${f.name}`, `Email: ${f.email}`, `Phone: ${f.phone || '—'}`, `Address: ${f.address || '—'}`,
    ...(f.notes ? ['', 'Notes:', f.notes] : []), '',
    `Reference: ${row.reference}`,
  ].join('\n')
}

// Row for the Cleaning Requests database: [column, kind, value, options for a new column]
function recordFor(f, row) {
  const s = SERVICES[f.service]
  const extras = [f.pets && 'Pets', !s.inclusive && f.inside_oven && 'Inside oven', !s.inclusive && f.inside_fridge && 'Inside refrigerator'].filter(Boolean)
  return [
    ['Name', 'title', f.name],
    ['Status', 'select', 'Pending', ['Pending', 'Confirmed', 'Done', 'Cancelled']],
    ['Service', 'select', s.name, Object.values(SERVICES).map(x => x.name)],
    ['Size', 'text', f.service === 'str' ? BEDS[f.bedrooms][0] : `${f.sqft.toLocaleString('en-US')} sq ft`],
    ['Clean date', 'date', row.clean_date],
    ['Window', 'select', f.window ? WINDOWS[f.window].label : '', Object.values(WINDOWS).map(w => w.label)],
    ['Estimate', 'number', row.estimate, 'dollar'],
    ['Town', 'text', f.town],
    ['Laundry loads', 'number', f.service === 'str' ? f.laundry_loads : null],
    ['Extras', 'multi', extras, ['Pets', 'Inside oven', 'Inside refrigerator']],
    ['Guest checks out', 'date', f.checkout_at],
    ['Next guest checks in', 'date', f.checkin_at],
    ['Email', 'email', f.email], ['Phone', 'phone', f.phone], ['Address', 'text', f.address], ['Notes', 'text', f.notes],
    ['Source', 'text', row.source], ['Reference', 'text', row.reference], ['Calendar event', 'url', null],
  ]
}

function eventFor(f, row, now) {
  const s = SERVICES[f.service]
  const size = f.service === 'str' ? BEDS[f.bedrooms][0] : `${f.sqft} sq ft`
  const title = `${s.name} · ${size} · ${f.name}${f.town ? ' · ' + f.town : ''}`
  const base = { description: describe(f, row), location: [f.address, f.town].filter(Boolean).join(', ') || undefined, colorId: '5' }
  if (f.day) {
    const [from, to] = span(f.day, f.window)
    return {
      ...base, summary: 'PENDING: ' + title,
      start: { dateTime: new Date(from).toISOString(), timeZone: TZ }, end: { dateTime: new Date(to).toISOString(), timeZone: TZ },
    }
  }
  // No time picked: an all-day reminder tomorrow that doesn't block any window
  const t = zoneParts(now)
  const a = new Date(Date.UTC(t.year, t.month - 1, t.day + 1)), b = new Date(Date.UTC(t.year, t.month - 1, t.day + 2))
  return { ...base, summary: 'QUOTE REQUEST: ' + title, transparency: 'transparent', start: { date: a.toISOString().slice(0, 10) }, end: { date: b.toISOString().slice(0, 10) } }
}

// POST body: the form fields → { reference, held, day, window, estimate }
export async function handleCleaningSubmit(env, body, now = Date.now()) {
  let raw
  try {
    raw = JSON.parse(body || '{}')
  } catch {
    return { statusCode: 400, body: { success: false, message: 'Invalid JSON body.' } }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { statusCode: 400, body: { success: false, message: 'Invalid request.' } }
  // Bots that fill the hidden field get a quiet success and nothing is saved
  if (raw._honey) return { statusCode: 200, body: { success: true } }
  const { f, error } = clean(raw, now)
  if (error) return { statusCode: 400, body: { success: false, message: error } }

  const calendar = hasCalendar(env)
  if (f.day && calendar) {
    try {
      const s = span(f.day, f.window)
      if (overlaps(s, await busyTimes(env, s[0], s[1]))) {
        return { statusCode: 409, body: { success: false, taken: true, message: 'That time was just taken. Please pick another.' } }
      }
    } catch (e) {
      // Can't check right now; hold it anyway rather than lose the request
      console.error('[cleaning] recheck:', e.message)
    }
  }

  const row = {
    reference: reference(now), service: f.service, town: f.town || null,
    bedrooms: f.bedrooms === null ? null : BEDS[f.bedrooms][0], sqft: f.sqft, laundry_loads: f.laundry_loads,
    pets: f.pets, inside_oven: f.inside_oven, inside_fridge: f.inside_fridge, estimate: estimate(f),
    checkout_at: f.checkout_at, checkin_at: f.checkin_at,
    clean_date: f.day ? isoDay(f.day.y, f.day.m, f.day.d) : null, clean_window: f.window,
    name: f.name, email: f.email, phone: f.phone || null, address: f.address || null, notes: f.notes || null,
    source: text(raw.source, 200) || null,
  }

  // Save and hold independently: either one is enough for the crew to see the request
  let id = null
  if (hasNotion(env, 'NOTION_CLEANING_DB_ID')) {
    try {
      id = (await createRow(env, env.NOTION_CLEANING_DB_ID, recordFor(f, row), describe(f, row).split('\n').slice(3).join('\n'))).id
    } catch (e) {
      console.error('[cleaning] save:', e.message)
    }
  }
  let eventId = null
  if (calendar) {
    try {
      const ev = await calendarPost(env, `/calendars/${encodeURIComponent(env.GOOGLE_CLEANING_CALENDAR_ID)}/events`, eventFor(f, row, now))
      eventId = ev.id
      if (id && ev.htmlLink) await updateRow(env, env.NOTION_CLEANING_DB_ID, id, [['Calendar event', 'url', ev.htmlLink]]).catch(e => console.error('[cleaning] link event:', e.message))
    } catch (e) {
      console.error('[cleaning] event:', e.message)
    }
  }
  if (!id && !eventId) {
    return { statusCode: 502, body: { success: false, message: 'We could not save your request just now.' } }
  }
  return {
    statusCode: 200,
    body: { success: true, reference: row.reference, held: Boolean(eventId && f.day), day: row.clean_date, window: f.window, estimate: row.estimate },
  }
}
