import { createClient } from '@supabase/supabase-js'

// Supabase client with the secret key, shared by the admin and booking APIs.
// Bypasses RLS, so it must only ever run server-side.

class NoRealtime {
  constructor() {
    throw new Error('Realtime is not used by the server APIs.')
  }
}

export const hasDb = env => Boolean(env.VITE_SUPABASE_URL && env.SUPABASE_SECRET_KEY)

export function supabaseAdmin(env) {
  return createClient(env.VITE_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    // Without a transport, supabase-js looks up a native WebSocket when the client is
    // created, which throws on older Node runtimes. Realtime is never used here.
    realtime: { transport: NoRealtime },
  })
}
