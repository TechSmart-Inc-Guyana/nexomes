import { createSign } from 'node:crypto'
import { hasDb, supabaseAdmin } from './db.js'
import { hasNotion, createRow, updateRow } from './notion.js'

// Public booking API, shared by netlify/functions/{booking-slots,submit-assessment}.js and
// the Vite dev middleware. Saves assessment requests with the Supabase secret key and books
// the owner's call on the team's Google Calendar through a service account that the
// calendar is shared with ("Make changes to events").

export const TZ = 'America/New_York'
const SLOT_MIN = 30
const DAY_START = 9 // first call 9:00
const DAY_END = 17 // last call starts 16:30
const DAYS_AHEAD = 14
const SLOT_MS = SLOT_MIN * 60 * 1000

const hasCalendar = env => Boolean(env.GOOGLE_SA_EMAIL && env.GOOGLE_SA_PRIVATE_KEY && env.GOOGLE_CALENDAR_ID)

// --- New York wall-clock time without a date library

const partsFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
})

function zoneParts(ts) {
  const p = {}
  for (const { type, value } of partsFmt.formatToParts(new Date(ts))) p[type] = Number(value)
  return p
}

// How far New York's clock is from UTC at instant ts, in ms (negative)
function offsetAt(ts) {
  const p = zoneParts(ts)
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ts / 1000) * 1000
}

// New York date and time → instant
function zoned(y, m, d, h, min) {
  const guess = Date.UTC(y, m - 1, d, h, min)
  return guess - offsetAt(guess - offsetAt(guess))
}

// Every bookable slot start: weekdays, business hours, from tomorrow through DAYS_AHEAD days
function candidateSlots(now = Date.now()) {
  const today = zoneParts(now)
  const slots = []
  for (let i = 1; i <= DAYS_AHEAD; i++) {
    const day = new Date(Date.UTC(today.year, today.month - 1, today.day + i))
    if (day.getUTCDay() === 0 || day.getUTCDay() === 6) continue
    for (let min = DAY_START * 60; min < DAY_END * 60; min += SLOT_MIN) {
      slots.push(zoned(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), Math.floor(min / 60), min % 60))
    }
  }
  return slots
}

// --- Google Calendar API

let cachedToken = null

async function googleToken(env) {
  if (cachedToken && cachedToken.exp > Date.now() + 60_000) return cachedToken.token
  const b64 = v => Buffer.from(JSON.stringify(v)).toString('base64url')
  const iat = Math.floor(Date.now() / 1000)
  const unsigned = b64({ alg: 'RS256', typ: 'JWT' }) + '.' + b64({
    iss: env.GOOGLE_SA_EMAIL, scope: 'https://www.googleapis.com/auth/calendar',
    aud: 'https://oauth2.googleapis.com/token', iat, exp: iat + 3600,
  })
  // Env vars usually hold the key with literal \n sequences
  const key = env.GOOGLE_SA_PRIVATE_KEY.replace(/\\n/g, '\n')
  const jwt = unsigned + '.' + createSign('RSA-SHA256').update(unsigned).sign(key, 'base64url')
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }),
  })
  const j = await r.json()
  if (!r.ok) throw new Error('Google token: ' + (j.error_description || j.error || r.status))
  cachedToken = { token: j.access_token, exp: Date.now() + j.expires_in * 1000 }
  return cachedToken.token
}

async function calendarPost(env, path, body) {
  const r = await fetch('https://www.googleapis.com/calendar/v3' + path, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + await googleToken(env), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const j = await r.json()
  if (!r.ok) throw new Error('Google Calendar: ' + (j.error?.message || r.status))
  return j
}

// [[start, end], …] in ms for the team calendar between two instants
async function busyTimes(env, from, to) {
  const j = await calendarPost(env, '/freeBusy', {
    timeMin: new Date(from).toISOString(), timeMax: new Date(to).toISOString(), items: [{ id: env.GOOGLE_CALENDAR_ID }],
  })
  const cal = j.calendars?.[env.GOOGLE_CALENDAR_ID]
  if (!cal || cal.errors?.length) throw new Error('Google Calendar: ' + (cal?.errors?.[0]?.reason || 'calendar not found'))
  return cal.busy.map(b => [Date.parse(b.start), Date.parse(b.end)])
}

const isBusy = (start, busy) => busy.some(([s, e]) => s < start + SLOT_MS && e > start)

// --- Requests

const emailOk = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)
const text = v => (typeof v === 'string' ? v.trim() : '')

function validate(f) {
  if (!text(f.address)) return 'Enter the property address.'
  if (!Array.isArray(f.distress) || !f.distress.length || f.distress.some(d => typeof d !== 'string')) return 'Select at least one situation that applies.'
  if (!text(f.name)) return 'Add your name so we know who to contact.'
  if (text(f.phone).replace(/\D/g, '').length < 10) return 'Enter a 10-digit phone number.'
  if (!emailOk(text(f.email))) return 'Enter a valid email address.'
  return ''
}

// Row for the assessment_requests table (see supabase/schema.sql)
function buildRow(f, callAt) {
  const t = k => text(f[k]) || null
  const num = k => (t(k) === null || Number.isNaN(Number(f[k])) ? null : Number(f[k]))
  const d = new Date()
  const ref = /^NX-\d{4}-[A-Z0-9]{4}$/.test(f.reference || '') ? f.reference
    : 'NX-' + String(d.getFullYear()).slice(2) + String(d.getMonth() + 1).padStart(2, '0') + '-' + Math.random().toString(36).slice(2, 6).toUpperCase()
  return {
    reference: ref,
    name: text(f.name), phone: text(f.phone), email: text(f.email),
    relationship: t('relationship'), timeline: t('timeline'),
    address: text(f.address), city: t('city'), state: t('state'), zip: t('zip'), place_id: t('placeId'),
    property_type: t('type'), units: num('units'), beds: num('beds'), baths: num('baths'), occupancy: t('occupancy'),
    distress: f.distress, condition: t('condition'), notes: t('notes'),
    call_at: callAt,
  }
}

const isoDate = ms => new Date(ms).toISOString().slice(0, 10)

const fullAddress = row => [row.address, row.city, [row.state, row.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ')
const mapLink = row => (row.place_id
  ? `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(row.place_id)}`
  : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddress(row))}`)

// The request in plain lines, for the calendar notes and the body of its database row
function details(row) {
  const v = x => x ?? '—'
  return [
    `Name: ${row.name}`, `Phone: ${row.phone}`, `Email: ${row.email}`, `Relationship: ${v(row.relationship)}`, '',
    `Property: ${fullAddress(row)}`, `Map: ${mapLink(row)}`, `Type: ${v(row.property_type)} · ${v(row.units)} unit(s) · ${v(row.beds)} bd / ${v(row.baths)} ba`, `Occupancy: ${v(row.occupancy)}`, '',
    `Situation: ${row.distress.join(', ')}`, `Condition: ${v(row.condition)}`, `Timeline: ${v(row.timeline)}`,
    ...(row.notes ? ['', 'Notes:', row.notes] : []), '',
    `Reference: ${row.reference}`,
  ]
}

// Row for the Owner Assessment Requests database: [column, kind, value, options for a new column]
function recordFor(row) {
  return [
    ['Name', 'title', row.name],
    ['Status', 'select', 'Open', ['Open', 'Closed']],
    ['Call time', 'date', row.call_at],
    ['Phone', 'phone', row.phone], ['Email', 'email', row.email],
    ['Address', 'text', row.address], ['City', 'text', row.city], ['State', 'text', row.state], ['ZIP', 'text', row.zip],
    ['Situation', 'multi', row.distress], ['Condition', 'select', row.condition], ['Timeline', 'select', row.timeline],
    ['Relationship', 'select', row.relationship], ['Property type', 'select', row.property_type], ['Occupancy', 'select', row.occupancy],
    ['Units', 'number', row.units], ['Beds', 'number', row.beds], ['Baths', 'number', row.baths],
    ['Notes', 'text', row.notes], ['Map', 'url', mapLink(row)], ['Reference', 'text', row.reference], ['Calendar event', 'url', null],
  ]
}

// Calendar event for a saved request; the notes lead with a link to the saved record
// (its row in the team database, or the admin portal for a request saved to Supabase)
function eventFor(env, row, id, link) {
  const url = link || `${(env.SITE_URL || 'https://nexomes.com').replace(/\/+$/, '')}/admin/requests?id=${id}`
  const description = [`Request: ${url}`, '', ...details(row)].join('\n')
  const base = { description, source: { title: `NexOmes request ${row.reference}`, url } }

  if (row.call_at) {
    const start = Date.parse(row.call_at)
    return {
      ...base, summary: `Call: ${row.name} · ${row.address}`,
      start: { dateTime: new Date(start).toISOString(), timeZone: TZ },
      end: { dateTime: new Date(start + SLOT_MS).toISOString(), timeZone: TZ },
    }
  }
  // No time picked (none were open): an all-day reminder on the next business day
  const p = zoneParts(candidateSlots()[0])
  const day = Date.UTC(p.year, p.month - 1, p.day)
  return { ...base, summary: `Call back: ${row.name} · ${row.address}`, start: { date: isoDate(day) }, end: { date: isoDate(day + 86_400_000) } }
}

// GET → { slots: [ISO start, …] } of open times; empty when the calendar isn't configured
export async function handleSlots(env) {
  if (!hasCalendar(env)) return { statusCode: 200, body: { success: true, slots: [] } }
  try {
    const all = candidateSlots()
    const busy = await busyTimes(env, all[0], all.at(-1) + SLOT_MS)
    const slots = all.filter(s => !isBusy(s, busy)).map(s => new Date(s).toISOString())
    return { statusCode: 200, body: { success: true, slots } }
  } catch (e) {
    console.error('[booking] slots:', e.message)
    return { statusCode: 502, body: { success: false, message: 'Could not load available times.' } }
  }
}

// POST body: the form fields plus { reference, slot: ISO start | null } → { id, reference, callAt, booked }
export async function handleSubmit(env, body) {
  let f
  try {
    f = JSON.parse(body || '{}')
  } catch {
    return { statusCode: 400, body: { success: false, message: 'Invalid JSON body.' } }
  }
  // Bots that fill the hidden field get a quiet success and nothing is saved
  if (f._honey) return { statusCode: 200, body: { success: true } }
  const problem = validate(f)
  if (problem) return { statusCode: 400, body: { success: false, message: problem } }
  const useNotion = hasNotion(env, 'NOTION_ASSESSMENT_DB_ID')
  if (!useNotion && !hasDb(env)) return { statusCode: 500, body: { success: false, message: 'No request store is configured. Set NOTION_TOKEN and NOTION_ASSESSMENT_DB_ID.' } }

  let callAt = null
  if (f.slot) {
    const start = Date.parse(f.slot)
    if (!candidateSlots().includes(start)) {
      return { statusCode: 409, body: { success: false, message: 'That time is no longer available. Please pick another.' } }
    }
    if (hasCalendar(env)) {
      try {
        if (isBusy(start, await busyTimes(env, start, start + SLOT_MS))) {
          return { statusCode: 409, body: { success: false, message: 'That time was just booked. Please pick another.' } }
        }
      } catch (e) {
        // Can't check right now; book it anyway rather than lose the request
        console.error('[booking] recheck:', e.message)
      }
    }
    callAt = new Date(start).toISOString()
  }

  const row = buildRow(f, callAt)

  // Save the request: to the team database when it is set up, otherwise (or if that fails) to Supabase
  let saved = null // { id, link, notion }
  if (useNotion) {
    try {
      const page = await createRow(env, env.NOTION_ASSESSMENT_DB_ID, recordFor(row), details(row).join('\n'))
      saved = { id: page.id, link: page.url, notion: true }
    } catch (e) {
      console.error('[booking] save:', e.message)
    }
  }
  if (!saved && hasDb(env)) {
    const { data, error } = await supabaseAdmin(env).from('assessment_requests').insert(row).select('id').single()
    if (error) console.error('[booking] save:', error.message)
    else saved = { id: data.id, link: null, notion: false }
  }
  if (!saved) return { statusCode: 500, body: { success: false, message: 'Could not save the request.' } }

  // The request is saved either way; a missing event shows as no calendar link on the record
  let booked = false
  if (hasCalendar(env)) {
    try {
      const ev = await calendarPost(env, `/calendars/${encodeURIComponent(env.GOOGLE_CALENDAR_ID)}/events`, eventFor(env, row, saved.id, saved.link))
      booked = true
      if (saved.notion) {
        if (ev.htmlLink) await updateRow(env, env.NOTION_ASSESSMENT_DB_ID, saved.id, [['Calendar event', 'url', ev.htmlLink]]).catch(e => console.error('[booking] link event:', e.message))
      } else {
        const { error: linkError } = await supabaseAdmin(env).from('assessment_requests').update({ calendar_event_id: ev.id }).eq('id', saved.id)
        if (linkError) console.error('[booking] link event:', linkError.message)
      }
    } catch (e) {
      console.error('[booking] event:', e.message)
    }
  }
  return { statusCode: 200, body: { success: true, id: saved.id, reference: row.reference, callAt, booked } }
}

// Shared with netlify/lib/cleaning.js (same service account, a different calendar)
export { zoneParts, zoned, calendarPost }
