import { Suspense } from 'react'
import { LoginForm } from './login-form'
import { InstallButton } from '@/components/install-app'

export const metadata = { title: 'Sign in' }

export default function LoginPage() {
  return (
    <main className="relative grid min-h-dvh place-items-center overflow-hidden bg-ink-950 px-5 py-10">
      {/* soft gold glow behind the mark; the only decoration on the page */}
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-[-18%] h-[620px] w-[620px] -translate-x-1/2 rounded-full bg-gold/10 blur-[110px]" />
      <div className="relative w-full max-w-[400px]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/logo.png" alt="Scillarick's Perfumery" width={720} height={720} className="mx-auto -mb-6 -mt-10 h-[260px] w-[260px] object-contain mix-blend-screen" />
        <Suspense fallback={null}>
          <LoginForm />
        </Suspense>
        <InstallButton tone="dark" className="mt-3" />
        <p className="mt-6 text-center text-[12.5px] text-ink-400">Authorised staff only. Sign-ins are recorded.</p>
      </div>
    </main>
  )
}
