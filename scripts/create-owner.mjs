// Creates the first (owner) login:   npm run create-owner
// Reads SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from .env.local. The PIN is typed
// hidden, sent straight to the database function and stored only as a bcrypt hash.
import { createClient } from '@supabase/supabase-js'
import { readFileSync, existsSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { Writable } from 'node:stream'

for (const f of ['.env.local', '.env']) {
  if (!existsSync(f)) continue
  for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
}
const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.')
  process.exit(1)
}

let muted = false
const rl = createInterface({
  input: process.stdin,
  output: new Writable({ write(chunk, _e, cb) { if (!muted) process.stdout.write(chunk); cb() } }),
  terminal: true,
})
const ask = (q, hide = false) => new Promise(res => {
  process.stdout.write(q); muted = hide
  rl.question('', a => { muted = false; if (hide) process.stdout.write('\n'); res(a.trim()) })
})

const name = await ask('Owner full name: ')
const username = (await ask('Username (letters/numbers, e.g. scillarick): ')).toLowerCase()
const pin = await ask('PIN (6–8 digits): ', true)
const again = await ask('Repeat PIN: ', true)
rl.close()

if (pin !== again) { console.error('The PINs do not match.'); process.exit(1) }

const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const { error } = await db.rpc('create_staff', { p_name: name, p_username: username, p_pin: pin, p_role: 'owner', p_actor: null })
if (error) {
  const msg = error.message.includes('WEAK_PIN') ? 'That PIN is too easy (6–8 digits, not 123456 or repeated digits).'
    : error.message.includes('USERNAME_TAKEN') ? 'That username already exists.' : error.message
  console.error(msg); process.exit(1)
}
console.log(`Owner "${username}" created. Sign in at /login.`)
