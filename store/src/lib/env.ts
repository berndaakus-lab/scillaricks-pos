import 'server-only'

function need(name: string, min = 1): string {
  const v = process.env[name]?.trim()
  if (!v || v.length < min) throw new Error(`Missing or invalid environment variable: ${name}. See .env.example.`)
  return v
}

export const env = {
  supabaseUrl: () => need('SUPABASE_URL'),
  supabaseKey: () => need('SUPABASE_SERVICE_ROLE_KEY', 20),
  sessionSecret: () => need('SESSION_SECRET', 32),
  paystackKey: () => process.env.PAYSTACK_SECRET_KEY?.trim() || null,
  siteUrl: () => need('SITE_URL').replace(/\/+$/, ''),
}
