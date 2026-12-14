import { Buffer } from 'node:buffer'
import process from 'node:process'
import { hasDb, supabaseAdmin } from '../lib/db.js'
import { handleTeam } from '../lib/team.js'

// NexOmes Team staff app (/team/). One endpoint, POST { action, ... }: see netlify/lib/team.js.
const json = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) })

// The staff app can have a database of its own: set TEAM_SUPABASE_URL and TEAM_SUPABASE_SECRET_KEY (both).
// Without them it uses the website's database.
function teamDbEnv(env) {
  if (env.TEAM_SUPABASE_URL && env.TEAM_SUPABASE_SECRET_KEY) return { VITE_SUPABASE_URL: env.TEAM_SUPABASE_URL, SUPABASE_SECRET_KEY: env.TEAM_SUPABASE_SECRET_KEY }
  return env
}

export const handler = async function (event) {
  if (event.httpMethod !== 'POST') return json(405, { success: false, code: 'bad_request' })
  const dbEnv = teamDbEnv(process.env)
  if (!hasDb(dbEnv)) return json(503, { success: false, code: 'not_configured' })
  const raw = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString() : event.body
  const { statusCode, body } = await handleTeam(process.env, supabaseAdmin(dbEnv), raw, event.headers.authorization || event.headers.Authorization)
  return json(statusCode, body)
}
