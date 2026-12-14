import { Buffer } from 'node:buffer'
import { createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto'
import { checkCredentials, isConfigured } from './adminAuth.js'

// NexOmes Team (/team/): the whole server side of the staff app, behind one endpoint (/team-api).
// Every request is POST { action, ... }. Everything except status, setup and login needs a staff session.
// `db` is the Supabase client made with the secret key (see db.js); nothing here is reachable without this API.

const SESSION_DAYS = 30
const MAX_FAILED = 5
const LOCK_MINUTES = 15
const BUCKET = 'team-photos'
const TZ = 'America/New_York'
const TEAMS = ['cleaning', 'property', 'office', 'rehab']
const JOB_STATUS = ['scheduled', 'in_progress', 'done', 'cancelled']
const PHOTO_KINDS = ['before', 'after', 'issue']
const MAX_PHOTO_BYTES = 3.5 * 1024 * 1024

class Fail extends Error {
  constructor(statusCode, code, extra) { super(code); this.statusCode = statusCode; this.code = code; this.extra = extra }
}
const fail = (statusCode, code, extra) => { throw new Fail(statusCode, code, extra) }

// Supabase returns { data, error }; turn an error into an exception so a failed write is never mistaken for success
async function q(builder) {
  const { data, error } = await builder
  if (error) throw Object.assign(new Error(error.message || 'Database error'), { db: error })
  return data
}

// ---------- sessions and PINs ----------

// Staff sessions are signed with a key derived from ADMIN_SESSION_SECRET, never the secret itself,
// so a staff token can not pass as a site-admin token (adminAuth.js) or the other way round.
const sessionKey = env => createHmac('sha256', env.ADMIN_SESSION_SECRET).update('nexomes-team-session-v1').digest()
const sign = (env, payload) => createHmac('sha256', sessionKey(env)).update(payload).digest('base64url')

function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b))
  return x.length === y.length && timingSafeEqual(x, y)
}
function createToken(env, staffId) {
  const payload = Buffer.from(JSON.stringify({ sid: staffId, exp: Date.now() + SESSION_DAYS * 864e5 })).toString('base64url')
  return `${payload}.${sign(env, payload)}`
}
function readToken(env, authHeader) {
  const token = (/^Bearer (.+)$/.exec(authHeader || '') || [])[1] || ''
  const [payload, signature] = token.split('.')
  if (!payload || !signature || !safeEqual(signature, sign(env, payload))) return null
  try {
    const { sid, exp } = JSON.parse(Buffer.from(payload, 'base64url').toString())
    return typeof sid === 'string' && typeof exp === 'number' && exp > Date.now() ? sid : null
  } catch { return null }
}

function hashPin(pin) {
  const salt = randomBytes(16)
  return `scrypt$${salt.toString('base64')}$${scryptSync(String(pin), salt, 32).toString('base64')}`
}
function checkPin(pin, stored) {
  const [kind, salt, hash] = String(stored || '').split('$')
  if (kind !== 'scrypt' || !salt || !hash) return false
  const want = Buffer.from(hash, 'base64')
  return timingSafeEqual(scryptSync(String(pin), Buffer.from(salt, 'base64'), want.length), want)
}
// 4 to 6 digits, and not one anyone would guess first
function validPin(pin) {
  const p = String(pin || '')
  if (!/^\d{4,6}$/.test(p) || /^(\d)\1+$/.test(p)) return false
  return !'0123456789'.includes(p) && !'9876543210'.includes(p)
}
// US numbers as 10 digits
function cleanPhone(v) {
  let d = String(v || '').replace(/\D/g, '')
  if (d.length === 11 && d[0] === '1') d = d.slice(1)
  return /^\d{10}$/.test(d) ? d : ''
}

// ---------- time, in the business's time zone ----------

function nyParts(date) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short' })
  const p = Object.fromEntries(f.formatToParts(date).map(x => [x.type, x.value]))
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, wd: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday) }
}
// The instant at which the clock on the wall in Rochester shows this date and time
function nyToUtc(y, m, d, h = 0, mi = 0) {
  const want = Date.UTC(y, m - 1, d, h, mi)
  let guess = want
  for (let i = 0; i < 3; i++) { const p = nyParts(new Date(guess)); guess += want - Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi) }
  return new Date(guess)
}
const nyDayStart = (date, addDays = 0) => { const p = nyParts(date); return nyToUtc(p.y, p.m, p.d + addDays) }
const nyWeekStart = (date, addWeeks = 0) => { const p = nyParts(date); return nyToUtc(p.y, p.m, p.d - p.wd + addWeeks * 7) }
// "2026-12-20" or "2026-12-20T11:00" as typed on a phone in Rochester
function localToUtc(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(String(v || ''))
  return m ? nyToUtc(+m[1], +m[2], +m[3], +(m[4] || 0), +(m[5] || 0)) : null
}
// Midnight at the end of that day
function dayAfter(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || ''))
  return m ? nyToUtc(+m[1], +m[2], +m[3] + 1) : null
}

// ---------- small validators ----------

const text = (v, max) => { const s = String(v ?? '').trim(); return s ? s.slice(0, max) : null }
const isUuid = v => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ''))
function place(body) {
  const lat = Number(body.lat), lng = Number(body.lng), acc = Number(body.acc)
  if (body.lat == null || body.lng == null || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null
  return { lat, lng, acc: Number.isFinite(acc) && acc >= 0 ? Math.min(acc, 100000) : null }
}
const shiftMinutes = (s, now = Date.now()) => Math.max(0, Math.round(((s.clock_out_at ? Date.parse(s.clock_out_at) : now) - Date.parse(s.clock_in_at)) / 60000) - (s.break_min || 0))

const isManager = me => me.role === 'manager'
const publicStaff = (s, full) => ({
  id: s.id, name: s.name, role: s.role, team: s.team, lang: s.lang, active: s.active,
  ...(full ? { phone: s.phone, hourly_rate: s.hourly_rate == null ? null : Number(s.hourly_rate), locked: Boolean(s.locked_until && Date.parse(s.locked_until) > Date.now()) } : {}),
})

// ---------- shared lookups ----------

async function openShift(db, staffId) {
  return q(db.from('team_shifts').select('*').eq('staff_id', staffId).is('clock_out_at', null).maybeSingle())
}
// The job, if this person may see it: managers see every job, staff only the ones they are assigned to
async function jobFor(db, me, jobId) {
  if (!isUuid(jobId)) fail(400, 'bad_request')
  const job = await q(db.from('team_jobs').select('*').eq('id', jobId).maybeSingle())
  if (!job) fail(404, 'not_found')
  if (!isManager(me)) {
    const mine = await q(db.from('team_job_staff').select('job_id').eq('job_id', jobId).eq('staff_id', me.id).maybeSingle())
    if (!mine) fail(404, 'not_found')
  }
  return job
}
async function namesOf(db, ids) {
  const list = [...new Set(ids.filter(Boolean))]
  if (!list.length) return {}
  const rows = await q(db.from('team_staff').select('id,name').in('id', list))
  return Object.fromEntries(rows.map(r => [r.id, r.name]))
}
async function jobCards(db, jobs) {
  if (!jobs.length) return []
  const ids = jobs.map(j => j.id)
  const [links, checks] = await Promise.all([
    q(db.from('team_job_staff').select('job_id,staff_id').in('job_id', ids)),
    q(db.from('team_checks').select('job_id,item_id').in('job_id', ids)),
  ])
  const names = await namesOf(db, links.map(l => l.staff_id))
  return jobs.map(j => ({
    id: j.id, title: j.title, address: j.address, kind: j.kind, starts_at: j.starts_at, ends_at: j.ends_at, status: j.status,
    items: (j.checklist || []).length,
    done: checks.filter(c => c.job_id === j.id && (j.checklist || []).some(i => i.id === c.item_id)).length,
    staff: links.filter(l => l.job_id === j.id).map(l => ({ id: l.staff_id, name: names[l.staff_id] || '' })),
  }))
}
const byStart = (a, b) => (a.starts_at ? Date.parse(a.starts_at) : 0) - (b.starts_at ? Date.parse(b.starts_at) : 0) || a.title.localeCompare(b.title)

async function signed(db, paths) {
  if (!paths.length) return {}
  const { data, error } = await db.storage.from(BUCKET).createSignedUrls(paths, 3600)
  if (error) return {}
  return Object.fromEntries((data || []).filter(d => d.signedUrl).map(d => [d.path, d.signedUrl]))
}

// ---------- actions open to anyone ----------

const open = {
  // Has the first manager been created yet?
  async status(env, db) {
    const any = await q(db.from('team_staff').select('id').limit(1))
    return { needsSetup: any.length === 0 }
  },

  // First run only: whoever knows the site admin login creates the first manager. Closed for good once anyone exists.
  async setup(env, db, body) {
    const any = await q(db.from('team_staff').select('id').limit(1))
    if (any.length) fail(403, 'setup_done')
    if (!isConfigured(env) || !checkCredentials(env, body.adminUser, body.adminPass)) fail(401, 'bad_admin')
    const name = text(body.name, 120), phone = cleanPhone(body.phone)
    if (!name || !phone) fail(400, 'bad_person')
    if (!validPin(body.pin)) fail(400, 'weak_pin')
    const me = await q(db.from('team_staff').insert({ name, phone, pin_hash: hashPin(body.pin), role: 'manager', team: 'office', lang: body.lang === 'es' ? 'es' : 'en' }).select().single())
    return { token: createToken(env, me.id), me: publicStaff(me, true), notice: false }
  },

  async login(env, db, body) {
    const phone = cleanPhone(body.phone), pin = String(body.pin || '')
    const s = phone ? await q(db.from('team_staff').select('*').eq('phone', phone).maybeSingle()) : null
    // Same work and same answer whether the number is unknown, switched off or the PIN is wrong
    if (!s || !s.active) { checkPin(pin, 'scrypt$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='); fail(401, 'bad_login') }
    if (s.locked_until && Date.parse(s.locked_until) > Date.now()) fail(429, 'locked', { minutes: Math.ceil((Date.parse(s.locked_until) - Date.now()) / 60000) })
    if (!/^\d{4,6}$/.test(pin) || !checkPin(pin, s.pin_hash)) {
      const n = (s.failed_logins || 0) + 1
      const locked = n >= MAX_FAILED
      await q(db.from('team_staff').update({ failed_logins: locked ? 0 : n, locked_until: locked ? new Date(Date.now() + LOCK_MINUTES * 60000).toISOString() : null }).eq('id', s.id))
      if (locked) fail(429, 'locked', { minutes: LOCK_MINUTES })
      fail(401, 'bad_login', { left: MAX_FAILED - n })
    }
    if (s.failed_logins || s.locked_until) await q(db.from('team_staff').update({ failed_logins: 0, locked_until: null }).eq('id', s.id))
    return { token: createToken(env, s.id), me: publicStaff(s, true), notice: Boolean(s.notice_ack_at) }
  },
}

// ---------- actions for anyone signed in ----------

const staff = {
  async me(env, db, me) {
    const shift = await openShift(db, me.id)
    return { me: publicStaff(me, true), notice: Boolean(me.notice_ack_at), shift }
  },

  async 'ack-notice'(env, db, me) {
    if (!me.notice_ack_at) await q(db.from('team_staff').update({ notice_ack_at: new Date().toISOString() }).eq('id', me.id))
    return {}
  },

  async lang(env, db, me, body) {
    await q(db.from('team_staff').update({ lang: body.lang === 'es' ? 'es' : 'en' }).eq('id', me.id))
    return {}
  },

  async 'change-pin'(env, db, me, body) {
    if (!checkPin(String(body.oldPin || ''), me.pin_hash)) fail(401, 'bad_pin')
    if (!validPin(body.newPin)) fail(400, 'weak_pin')
    await q(db.from('team_staff').update({ pin_hash: hashPin(body.newPin) }).eq('id', me.id))
    return {}
  },

  // What to show on the Today screen: the open shift, standing jobs, and jobs from yesterday to two weeks out
  async today(env, db, me) {
    const now = new Date()
    let ids = null
    if (!isManager(me)) {
      ids = (await q(db.from('team_job_staff').select('job_id').eq('staff_id', me.id))).map(r => r.job_id)
      if (!ids.length) return { jobs: [], shift: await openShift(db, me.id), now: now.toISOString() }
    }
    let standing = db.from('team_jobs').select('*').is('starts_at', null).in('status', ['scheduled', 'in_progress'])
    let dated = db.from('team_jobs').select('*').gte('starts_at', nyDayStart(now, -1).toISOString()).lt('starts_at', nyDayStart(now, 15).toISOString()).neq('status', 'cancelled')
    if (ids) { standing = standing.in('id', ids); dated = dated.in('id', ids) }
    const [a, b, shift] = await Promise.all([q(standing), q(dated), openShift(db, me.id)])
    // A job that is still running stays on the list even if it started before yesterday
    let late = []
    if (shift && shift.job_id && ![...a, ...b].some(j => j.id === shift.job_id)) late = await q(db.from('team_jobs').select('*').eq('id', shift.job_id))
    return { jobs: (await jobCards(db, [...a, ...b, ...late])).sort(byStart), shift, now: now.toISOString() }
  },

  async job(env, db, me, body) {
    const job = await jobFor(db, me, body.id)
    const [links, checks, photos] = await Promise.all([
      q(db.from('team_job_staff').select('staff_id').eq('job_id', job.id)),
      q(db.from('team_checks').select('*').eq('job_id', job.id)),
      q(db.from('team_photos').select('*').eq('job_id', job.id).order('created_at', { ascending: true })),
    ])
    const names = await namesOf(db, [...links.map(l => l.staff_id), ...checks.map(c => c.staff_id), ...photos.map(p => p.staff_id)])
    const urls = await signed(db, photos.map(p => p.path))
    return {
      job: {
        id: job.id, title: job.title, address: job.address, kind: job.kind, starts_at: job.starts_at, ends_at: job.ends_at, notes: job.notes, status: job.status,
        staff: links.map(l => ({ id: l.staff_id, name: names[l.staff_id] || '' })),
        checklist: (job.checklist || []).map(i => { const c = checks.find(x => x.item_id === i.id); return { ...i, done: Boolean(c), by: c ? names[c.staff_id] || '' : null, at: c ? c.done_at : null } }),
        photos: photos.map(p => ({ id: p.id, kind: p.kind, at: p.created_at, by: names[p.staff_id] || '', note: p.note, lat: p.lat, lng: p.lng, url: urls[p.path] || null })),
      },
    }
  },

  async check(env, db, me, body) {
    const job = await jobFor(db, me, body.jobId)
    const item = (job.checklist || []).find(i => i.id === body.itemId)
    if (!item) fail(404, 'not_found')
    if (body.done) {
      const { error } = await db.from('team_checks').insert({ job_id: job.id, item_id: item.id, staff_id: me.id })
      if (error && error.code !== '23505') throw Object.assign(new Error(error.message), { db: error }) // already ticked by someone else: fine
    } else {
      await q(db.from('team_checks').delete().eq('job_id', job.id).eq('item_id', item.id))
    }
    return {}
  },

  // Staff may move their own job between scheduled, in progress and done; only a manager can cancel
  async 'job-status'(env, db, me, body) {
    const job = await jobFor(db, me, body.id)
    if (!JOB_STATUS.includes(body.status) || (body.status === 'cancelled' && !isManager(me))) fail(400, 'bad_request')
    await q(db.from('team_jobs').update({ status: body.status }).eq('id', job.id))
    return {}
  },

  async 'clock-in'(env, db, me, body) {
    if (await openShift(db, me.id)) fail(409, 'already_in')
    const job = body.jobId ? await jobFor(db, me, body.jobId) : null
    if (job && (job.status === 'cancelled')) fail(409, 'job_closed')
    const at = place(body), why = text(body.noLoc, 300)
    if (!at && !why) fail(400, 'need_location')
    const { data, error } = await db.from('team_shifts').insert({
      staff_id: me.id, job_id: job ? job.id : null, clock_in_at: new Date().toISOString(),
      in_lat: at ? at.lat : null, in_lng: at ? at.lng : null, in_acc: at ? at.acc : null, in_no_loc: at ? null : why,
    }).select().single()
    if (error) { if (error.code === '23505') fail(409, 'already_in'); throw Object.assign(new Error(error.message), { db: error }) }
    if (job && job.status === 'scheduled') await q(db.from('team_jobs').update({ status: 'in_progress' }).eq('id', job.id))
    return { shift: data }
  },

  async 'clock-out'(env, db, me, body) {
    const shift = await openShift(db, me.id)
    if (!shift) fail(409, 'not_in')
    const at = place(body), why = text(body.noLoc, 300)
    if (!at && !why) fail(400, 'need_location')
    // A shift is at least a second long, so the "out after in" rule in the table always holds
    const out = new Date(Math.max(Date.now(), Date.parse(shift.clock_in_at) + 1000)).toISOString()
    const done = await q(db.from('team_shifts').update({
      clock_out_at: out, out_lat: at ? at.lat : null, out_lng: at ? at.lng : null, out_acc: at ? at.acc : null, out_no_loc: at ? null : why, note: text(body.note, 1000),
    }).eq('id', shift.id).is('clock_out_at', null).select().single())
    return { shift: done }
  },

  async photo(env, db, me, body) {
    const job = await jobFor(db, me, body.jobId)
    const kind = PHOTO_KINDS.includes(body.kind) ? body.kind : 'after'
    const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(body.image || ''))
    if (!m) fail(400, 'bad_photo')
    const bytes = Buffer.from(m[1], 'base64')
    if (bytes.length < 200 || bytes.length > MAX_PHOTO_BYTES || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) fail(400, 'bad_photo')
    const path = `${job.id}/${randomUUID()}.jpg`
    const put = () => db.storage.from(BUCKET).upload(path, bytes, { contentType: 'image/jpeg', upsert: false })
    let { error } = await put()
    if (error && /bucket.*not found|not.?found/i.test(error.message || '')) {
      // First photo ever: make the private bucket, then try once more
      await db.storage.createBucket(BUCKET, { public: false, fileSizeLimit: MAX_PHOTO_BYTES, allowedMimeTypes: ['image/jpeg'] })
      ;({ error } = await put())
    }
    if (error) throw Object.assign(new Error(error.message || 'Upload failed'), { db: error })
    const shift = await openShift(db, me.id)
    const at = place(body)
    const row = await q(db.from('team_photos').insert({
      job_id: job.id, staff_id: me.id, shift_id: shift ? shift.id : null, kind, path, lat: at ? at.lat : null, lng: at ? at.lng : null, note: text(body.note, 500),
    }).select().single())
    const urls = await signed(db, [path])
    return { photo: { id: row.id, kind: row.kind, at: row.created_at, by: me.name, note: row.note, lat: row.lat, lng: row.lng, url: urls[path] || null } }
  },

  // My own hours for one pay week (Monday to Sunday). week: 0 = this week, -1 = last week
  async hours(env, db, me, body) {
    const week = Math.max(-52, Math.min(0, Math.trunc(Number(body.week) || 0)))
    const from = nyWeekStart(new Date(), week), to = nyWeekStart(new Date(), week + 1)
    const shifts = await q(db.from('team_shifts').select('*').eq('staff_id', me.id).gte('clock_in_at', from.toISOString()).lt('clock_in_at', to.toISOString()).order('clock_in_at', { ascending: true }))
    const jobIds = [...new Set(shifts.map(s => s.job_id).filter(Boolean))]
    const jobs = jobIds.length ? await q(db.from('team_jobs').select('id,title').in('id', jobIds)) : []
    const title = Object.fromEntries(jobs.map(j => [j.id, j.title]))
    const rows = shifts.map(s => ({ id: s.id, job: s.job_id ? title[s.job_id] || '' : null, in: s.clock_in_at, out: s.clock_out_at, break_min: s.break_min, minutes: shiftMinutes(s), edited: Boolean(s.edited_at) }))
    return { from: from.toISOString(), to: to.toISOString(), shifts: rows, minutes: rows.reduce((n, r) => n + r.minutes, 0) }
  },
}

// ---------- actions for managers ----------

function checklistFrom(list) {
  if (!Array.isArray(list)) return []
  const seen = new Set()
  return list.slice(0, 60).map(i => {
    const en = text(i && i.en, 300), es = text(i && i.es, 300)
    if (!en && !es) return null
    let id = /^[a-z0-9]{4,20}$/.test(String(i.id || '')) && !seen.has(i.id) ? i.id : randomBytes(5).toString('hex')
    seen.add(id)
    return { id, en: en || es, es: es || en }
  }).filter(Boolean)
}

const manager = {
  async 'staff-list'(env, db) {
    const rows = await q(db.from('team_staff').select('*').order('name', { ascending: true }))
    return { staff: rows.map(s => publicStaff(s, true)) }
  },

  async 'staff-save'(env, db, me, body) {
    const name = text(body.name, 120), phone = cleanPhone(body.phone)
    if (!name || !phone) fail(400, 'bad_person')
    const rate = body.hourly_rate === '' || body.hourly_rate == null ? null : Number(body.hourly_rate)
    if (rate != null && !(rate >= 0 && rate <= 1000)) fail(400, 'bad_rate')
    const row = {
      name, phone, role: body.role === 'manager' ? 'manager' : 'staff', team: TEAMS.includes(body.team) ? body.team : 'cleaning',
      hourly_rate: rate, lang: body.lang === 'es' ? 'es' : 'en', active: body.active !== false,
    }
    if (body.pin) { if (!validPin(body.pin)) fail(400, 'weak_pin'); Object.assign(row, { pin_hash: hashPin(body.pin), failed_logins: 0, locked_until: null }) }
    const clash = await q(db.from('team_staff').select('id').eq('phone', phone).maybeSingle())
    if (clash && clash.id !== body.id) fail(409, 'phone_taken')
    if (body.id) {
      if (!isUuid(body.id)) fail(400, 'bad_request')
      // Nobody can lock the business out: you cannot switch yourself off or stop being a manager
      if (body.id === me.id && (!row.active || row.role !== 'manager')) fail(400, 'keep_self')
      const saved = await q(db.from('team_staff').update(row).eq('id', body.id).select().maybeSingle())
      if (!saved) fail(404, 'not_found')
      return { staff: publicStaff(saved, true) }
    }
    if (!row.pin_hash) fail(400, 'weak_pin')
    return { staff: publicStaff(await q(db.from('team_staff').insert(row).select().single()), true) }
  },

  // The manager's dashboard: who is working right now, today's jobs, this week's hours and pay, what needs a look
  async overview(env, db) {
    const now = new Date(), day0 = nyDayStart(now), day1 = nyDayStart(now, 1), wk0 = nyWeekStart(now), wk1 = nyWeekStart(now, 1)
    const [people, open, week, today, photos] = await Promise.all([
      q(db.from('team_staff').select('*')),
      q(db.from('team_shifts').select('*').is('clock_out_at', null)),
      q(db.from('team_shifts').select('*').gte('clock_in_at', wk0.toISOString()).lt('clock_in_at', wk1.toISOString())),
      q(db.from('team_jobs').select('*').gte('starts_at', day0.toISOString()).lt('starts_at', day1.toISOString()).neq('status', 'cancelled')),
      q(db.from('team_photos').select('*').order('created_at', { ascending: false }).limit(8)),
    ])
    const who = Object.fromEntries(people.map(p => [p.id, p]))
    const jobIds = [...new Set([...open, ...photos].map(x => x.job_id).filter(Boolean))]
    const jobs = jobIds.length ? await q(db.from('team_jobs').select('id,title').in('id', jobIds)) : []
    const title = Object.fromEntries(jobs.map(j => [j.id, j.title]))
    const urls = await signed(db, photos.map(p => p.path))
    const byPerson = people.map(p => {
      const minutes = week.filter(s => s.staff_id === p.id).reduce((n, s) => n + shiftMinutes(s), 0), rate = p.hourly_rate == null ? null : Number(p.hourly_rate)
      return { name: p.name, minutes, pay: rate == null ? null : Math.round(minutes / 60 * rate * 100) / 100 }
    }).filter(x => x.minutes > 0).sort((a, b) => b.minutes - a.minutes)
    const real = v => v && v !== 'Added by a manager'
    return {
      now: now.toISOString(),
      onClock: open.map(s => ({ name: who[s.staff_id] ? who[s.staff_id].name : '', job: s.job_id ? title[s.job_id] || '' : null, since: s.clock_in_at, minutes: shiftMinutes(s), lat: s.in_lat, lng: s.in_lng, noLoc: s.in_no_loc }))
        .sort((a, b) => Date.parse(a.since) - Date.parse(b.since)),
      jobs: (await jobCards(db, today)).sort(byStart),
      week: { from: wk0.toISOString(), to: wk1.toISOString(), minutes: byPerson.reduce((n, x) => n + x.minutes, 0), pay: Math.round(byPerson.reduce((n, x) => n + (x.pay || 0), 0) * 100) / 100, byPerson },
      flags: {
        noLocation: week.filter(s => real(s.in_no_loc) || real(s.out_no_loc)).length,
        edited: week.filter(s => s.edited_at).length,
        longOpen: open.filter(s => now - Date.parse(s.clock_in_at) > 12 * 36e5).map(s => (who[s.staff_id] ? who[s.staff_id].name : '')),
      },
      photos: photos.map(p => ({ id: p.id, kind: p.kind, at: p.created_at, by: who[p.staff_id] ? who[p.staff_id].name : '', job: title[p.job_id] || '', job_id: p.job_id, url: urls[p.path] || null })),
    }
  },

  // Jobs between two dates (typed in Rochester time), plus the standing ones
  async 'jobs-list'(env, db, me, body) {
    const from = localToUtc(body.from) || nyDayStart(new Date(), -7), to = dayAfter(body.to) || nyDayStart(new Date(), 30)
    const [a, b] = await Promise.all([
      q(db.from('team_jobs').select('*').is('starts_at', null)),
      q(db.from('team_jobs').select('*').gte('starts_at', from.toISOString()).lt('starts_at', to.toISOString())),
    ])
    return { jobs: (await jobCards(db, [...a, ...b])).sort(byStart) }
  },

  async 'job-save'(env, db, me, body) {
    const title = text(body.title, 160)
    if (!title) fail(400, 'bad_job')
    const starts = body.starts_at ? localToUtc(body.starts_at) : null, ends = body.ends_at ? localToUtc(body.ends_at) : null
    if (starts && ends && ends <= starts) fail(400, 'bad_times')
    const row = {
      title, address: text(body.address, 300), kind: TEAMS.includes(body.kind) ? body.kind : 'cleaning',
      starts_at: starts ? starts.toISOString() : null, ends_at: ends ? ends.toISOString() : null, notes: text(body.notes, 4000),
      checklist: checklistFrom(body.checklist), status: JOB_STATUS.includes(body.status) ? body.status : 'scheduled',
    }
    const staffIds = [...new Set((Array.isArray(body.staffIds) ? body.staffIds : []).filter(isUuid))].slice(0, 50)
    let job
    if (body.id) {
      if (!isUuid(body.id)) fail(400, 'bad_request')
      job = await q(db.from('team_jobs').update(row).eq('id', body.id).select().maybeSingle())
      if (!job) fail(404, 'not_found')
    } else {
      job = await q(db.from('team_jobs').insert({ ...row, created_by: me.id }).select().single())
    }
    const had = (await q(db.from('team_job_staff').select('staff_id').eq('job_id', job.id))).map(r => r.staff_id)
    const add = staffIds.filter(id => !had.includes(id)), drop = had.filter(id => !staffIds.includes(id))
    if (drop.length) await q(db.from('team_job_staff').delete().eq('job_id', job.id).in('staff_id', drop))
    if (add.length) await q(db.from('team_job_staff').insert(add.map(staff_id => ({ job_id: job.id, staff_id }))))
    return { id: job.id }
  },

  // Everyone's punches between two dates, with totals and pay per person
  async timesheet(env, db, me, body) {
    const from = localToUtc(body.from) || nyWeekStart(new Date()), end = dayAfter(body.to) || nyWeekStart(new Date(), 1)
    const shifts = await q(db.from('team_shifts').select('*').gte('clock_in_at', from.toISOString()).lt('clock_in_at', end.toISOString()).order('clock_in_at', { ascending: true }))
    const people = await q(db.from('team_staff').select('*').order('name', { ascending: true }))
    const jobIds = [...new Set(shifts.map(s => s.job_id).filter(Boolean))]
    const jobs = jobIds.length ? await q(db.from('team_jobs').select('id,title,address').in('id', jobIds)) : []
    const job = Object.fromEntries(jobs.map(j => [j.id, j]))
    const who = Object.fromEntries(people.map(p => [p.id, p]))
    const rows = shifts.map(s => ({
      id: s.id, staff_id: s.staff_id, name: who[s.staff_id] ? who[s.staff_id].name : '', job_id: s.job_id, job: s.job_id && job[s.job_id] ? job[s.job_id].title : null,
      in: s.clock_in_at, out: s.clock_out_at, break_min: s.break_min, minutes: shiftMinutes(s), note: s.note,
      in_lat: s.in_lat, in_lng: s.in_lng, in_acc: s.in_acc, in_no_loc: s.in_no_loc, out_lat: s.out_lat, out_lng: s.out_lng, out_acc: s.out_acc, out_no_loc: s.out_no_loc,
      edited: Boolean(s.edited_at), edit_reason: s.edit_reason, edited_by: s.edited_by && who[s.edited_by] ? who[s.edited_by].name : null,
    }))
    const totals = people.map(p => {
      const mine = rows.filter(r => r.staff_id === p.id), minutes = mine.reduce((n, r) => n + r.minutes, 0)
      const rate = p.hourly_rate == null ? null : Number(p.hourly_rate)
      return { staff_id: p.id, name: p.name, shifts: mine.length, minutes, rate, pay: rate == null ? null : Math.round(minutes / 60 * rate * 100) / 100 }
    }).filter(t => t.shifts)
    return { from: from.toISOString(), to: end.toISOString(), shifts: rows, totals }
  },

  // Fix a punch, or add one that was missed. A reason is required and is kept with the shift.
  async 'shift-save'(env, db, me, body) {
    const reason = text(body.reason, 500)
    if (!reason) fail(400, 'need_reason')
    const cin = localToUtc(body.in), cout = body.out ? localToUtc(body.out) : null
    if (!cin || (cout && cout <= cin)) fail(400, 'bad_times')
    const brk = Math.max(0, Math.min(600, Math.trunc(Number(body.break_min) || 0)))
    const row = { clock_in_at: cin.toISOString(), clock_out_at: cout ? cout.toISOString() : null, break_min: brk, edited_by: me.id, edited_at: new Date().toISOString(), edit_reason: reason }
    const guard = e => { if (e && e.code === '23505') fail(409, 'already_in'); if (e) throw Object.assign(new Error(e.message), { db: e }) }
    if (body.id) {
      if (!isUuid(body.id)) fail(400, 'bad_request')
      const { data, error } = await db.from('team_shifts').update(row).eq('id', body.id).select().maybeSingle()
      guard(error)
      if (!data) fail(404, 'not_found')
      return { id: data.id }
    }
    if (!isUuid(body.staffId)) fail(400, 'bad_request')
    if (!cout) fail(400, 'bad_times')
    const { data, error } = await db.from('team_shifts').insert({ ...row, staff_id: body.staffId, job_id: isUuid(body.jobId) ? body.jobId : null, in_no_loc: 'Added by a manager', out_no_loc: 'Added by a manager' }).select().single()
    guard(error)
    return { id: data.id }
  },

  async 'photo-delete'(env, db, me, body) {
    if (!isUuid(body.id)) fail(400, 'bad_request')
    const p = await q(db.from('team_photos').select('*').eq('id', body.id).maybeSingle())
    if (!p) fail(404, 'not_found')
    await db.storage.from(BUCKET).remove([p.path])
    await q(db.from('team_photos').delete().eq('id', p.id))
    return {}
  },
}

// ---------- entry point ----------

// Framework-agnostic: returns { statusCode, body } like the admin handlers.
export async function handleTeam(env, db, rawBody, authHeader) {
  try {
    if (!env.ADMIN_SESSION_SECRET) fail(503, 'not_configured')
    let body
    try { body = JSON.parse(rawBody || '{}') } catch { fail(400, 'bad_request') }
    if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400, 'bad_request')
    const action = String(body.action || '')
    if (Object.hasOwn(open, action)) return { statusCode: 200, body: { success: true, ...(await open[action](env, db, body)) } }

    const sid = readToken(env, authHeader)
    const me = sid ? await q(db.from('team_staff').select('*').eq('id', sid).maybeSingle()) : null
    // Looked up on every request, so switching someone off takes effect at once
    if (!me || !me.active) fail(401, 'signed_out')
    if (Object.hasOwn(staff, action)) return { statusCode: 200, body: { success: true, ...(await staff[action](env, db, me, body)) } }
    if (Object.hasOwn(manager, action)) {
      if (!isManager(me)) fail(403, 'forbidden')
      return { statusCode: 200, body: { success: true, ...(await manager[action](env, db, me, body)) } }
    }
    fail(400, 'bad_request')
  } catch (e) {
    if (e instanceof Fail) return { statusCode: e.statusCode, body: { success: false, code: e.code, ...(e.extra || {}) } }
    console.error('team-api failed:', e && e.message)
    return { statusCode: 500, body: { success: false, code: 'server_error' } }
  }
}
