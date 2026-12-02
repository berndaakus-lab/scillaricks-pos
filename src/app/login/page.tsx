import { Suspense } from 'react'
import { LoginForm } from './login-form'

export const metadata = { title: 'Sign in' }

/** A very faint brilliant-cut outline behind the logo: the bottle in the logo is a cut gem. */
function GemOutline() {
  return (
    <svg aria-hidden viewBox="0 0 400 340" fill="none" stroke="#C49A3A" strokeWidth="1"
      className="pointer-events-none absolute left-1/2 top-[-30px] w-[460px] max-w-none -translate-x-1/2 opacity-[0.12] [mask-image:linear-gradient(to_bottom,black_25%,transparent_62%)] sm:top-[-10px] sm:w-[560px]">
      <path d="M92 40h216l72 96-172 190L20 136z" />
      <path d="M20 136h360M92 40l52 96 56 190 56-190 52-96M144 136l56-96 56 96M92 40l108 96L308 40" />
    </svg>
  )
}

export default function LoginPage() {
  return (
    <main className="relative flex min-h-dvh flex-col items-center overflow-hidden bg-ink-950 px-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))]">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-[radial-gradient(ellipse_60%_70%_at_50%_0%,rgba(196,154,58,0.16),transparent_70%)]" />
      <GemOutline />

      <div className="relative my-auto flex w-full max-w-[340px] flex-col items-center py-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/logo.png" alt="Scillarick's Perfumery" width={720} height={720}
          className="h-[124px] w-[124px] object-contain mix-blend-screen [@media(max-height:700px)]:h-[96px] [@media(max-height:700px)]:w-[96px]" />
        <h1 className="mt-1 font-display text-[28px] font-semibold leading-none text-ivory">Sign in to the till</h1>
        <Suspense fallback={null}>
          <LoginForm />
        </Suspense>
      </div>

      <p className="relative pt-2 text-center text-[12.5px] text-ink-400">Staff only. Every sign-in is recorded.</p>
    </main>
  )
}
