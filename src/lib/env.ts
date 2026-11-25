import 'server-only'
import { z } from 'zod'

const schema = z.object({
  SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET must be at least 32 characters'),
  PAYSTACK_SECRET_KEY: z.string().min(10).optional(),
  PAYSTACK_EMAIL_DOMAIN: z.string().min(3).default('scillaricks.com'),
})

export type Env = z.infer<typeof schema>

let cached: Env | undefined

/** Read lazily so `next build` works without secrets; fails loudly at first real use (see /api/health). */
export function env(): Env {
  if (!cached) {
    // A variable left blank in the hosting settings counts as "not set".
    const raw = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== undefined && v.trim() !== ''))
    const parsed = schema.safeParse(raw)
    if (!parsed.success) {
      const names = parsed.error.issues.map(i => i.path.join('.')).join(', ')
      throw new Error(`Missing or invalid environment variables: ${names}. See .env.example.`)
    }
    cached = parsed.data
  }
  return cached
}
