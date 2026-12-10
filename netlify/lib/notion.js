// Request records for the team's workspace (Notion), shared by the booking and cleaning APIs.
// Each submitted form becomes one row in a database there, alongside its calendar event.
//
// Needs NOTION_TOKEN (the secret of an internal connection that the databases are shared
// with) and a database ID per form: NOTION_ASSESSMENT_DB_ID, NOTION_CLEANING_DB_ID.
//
// The databases can start empty. The first request adds any missing columns, and every
// value is written in whatever type its column has now, so the team can rename options,
// retype or delete columns without breaking the forms. The full request is also written
// into the body of the row, so nothing is lost if a column is gone.

const API = 'https://api.notion.com/v1'
const VERSION = '2022-06-28'
const MAX = 2000 // characters per rich-text piece

export const hasNotion = (env, dbKey) => Boolean(env.NOTION_TOKEN && env[dbKey])

async function call(env, method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: { Authorization: `Bearer ${env.NOTION_TOKEN}`, 'Notion-Version': VERSION, 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const j = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error('Notion: ' + (j.message || j.code || res.status))
  return j
}

const pieces = s => {
  const out = []
  for (let i = 0; i < s.length; i += MAX) out.push({ text: { content: s.slice(i, i + MAX) } })
  return out
}
const empty = v => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)
const str = v => (Array.isArray(v) ? v.join(', ') : String(v))
// Select options can't contain commas
const option = v => String(v).replace(/,/g, ' ·').slice(0, 100)

// How a new column of each kind is defined. A field is [column name, kind, value, options?]
const DEFINE = {
  text: () => ({ rich_text: {} }),
  select: o => ({ select: { options: (o || []).map(name => ({ name })) } }),
  multi: o => ({ multi_select: { options: (o || []).map(name => ({ name })) } }),
  number: o => ({ number: { format: o || 'number' } }),
  date: () => ({ date: {} }),
  email: () => ({ email: {} }),
  phone: () => ({ phone_number: {} }),
  url: () => ({ url: {} }),
}

// A value written the way the column's current type wants it; undefined leaves it blank
function write(type, value, column) {
  if (empty(value)) return undefined
  switch (type) {
    case 'title': return { title: pieces(str(value).slice(0, MAX)) }
    case 'rich_text': return { rich_text: pieces(str(value)) }
    case 'select': return { select: { name: option(str(value)) } }
    case 'multi_select': return { multi_select: [].concat(value).map(v => ({ name: option(v) })) }
    case 'status': { // a status column only accepts its existing options
      const name = option(str(value))
      return column.status.options.some(o => o.name === name) ? { status: { name } } : undefined
    }
    case 'number': return Number.isFinite(Number(value)) ? { number: Number(value) } : undefined
    case 'date': return /^\d{4}-\d{2}-\d{2}/.test(String(value)) ? { date: { start: String(value) } } : undefined
    case 'email': return { email: str(value) }
    case 'phone_number': return { phone_number: str(value) }
    case 'url': return { url: str(value) }
    case 'checkbox': return { checkbox: Boolean(value) }
    default: return undefined
  }
}

// Column definitions per database, kept while the function instance stays warm
const columns = new Map()

async function columnsOf(env, databaseId, fields) {
  if (!columns.has(databaseId)) columns.set(databaseId, (await call(env, 'GET', `/databases/${databaseId}`)).properties)
  let have = columns.get(databaseId)
  const missing = fields.filter(([name, kind]) => kind !== 'title' && !have[name])
  if (missing.length) {
    try {
      const properties = Object.fromEntries(missing.map(([name, kind, , opts]) => [name, DEFINE[kind](opts)]))
      have = (await call(env, 'PATCH', `/databases/${databaseId}`, { properties })).properties
      columns.set(databaseId, have)
    } catch (e) {
      console.error('[notion] add columns:', e.message)
    }
  }
  return have
}

function properties(have, fields) {
  const titleName = Object.keys(have).find(k => have[k].type === 'title')
  const out = {}
  for (const [name, kind, value] of fields) {
    const key = kind === 'title' ? titleName : name
    const column = have[key]
    const v = column && write(column.type, value, column)
    if (v) out[key] = v
  }
  return out
}

const paragraphs = text => text.split('\n').map(line => ({ object: 'block', type: 'paragraph', paragraph: { rich_text: line ? pieces(line.slice(0, MAX)) : [] } })).slice(0, 90)

// Adds a row: fields is [[column, kind, value, options?], …] and text is the full request,
// written into the row's body. → { id, url }
export async function createRow(env, databaseId, fields, text = '') {
  const parent = { database_id: databaseId }
  const children = text ? paragraphs(text) : undefined
  const have = await columnsOf(env, databaseId, fields)
  try {
    const page = await call(env, 'POST', '/pages', { parent, properties: properties(have, fields), children })
    return { id: page.id, url: page.url }
  } catch (e) {
    // The columns changed since they were read, or a value was refused: keep the request
    // anyway, with just its title and the full text in the body
    console.error('[notion] row:', e.message)
    columns.delete(databaseId)
    const page = await call(env, 'POST', '/pages', { parent, properties: properties(have, fields.filter(f => f[1] === 'title')), children })
    return { id: page.id, url: page.url }
  }
}

// Sets values on an existing row, for columns that exist
export async function updateRow(env, databaseId, pageId, fields) {
  const have = await columnsOf(env, databaseId, fields)
  const props = properties(have, fields)
  if (Object.keys(props).length) await call(env, 'PATCH', `/pages/${pageId}`, { properties: props })
}
