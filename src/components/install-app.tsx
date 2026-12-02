'use client'
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { Download, Share, SquarePlus } from 'lucide-react'
import { Modal } from './ui'

// Chrome/Edge/Samsung fire `beforeinstallprompt` once the app is installable. It can fire before any
// button exists, so it is captured here at the root and handed to whichever button asks for it.
type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

type Ctx = { canPrompt: boolean; installed: boolean; ios: boolean; prompt: () => Promise<void> }
const InstallCtx = createContext<Ctx>({ canPrompt: false, installed: false, ios: false, prompt: async () => {} })

export function InstallProvider({ children }: { children: ReactNode }) {
  const [evt, setEvt] = useState<PromptEvent | null>(null)
  const [installed, setInstalled] = useState(true) // hidden until we know it isn't
  const [ios, setIos] = useState(false)

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)').matches
      || (navigator as Navigator & { standalone?: boolean }).standalone === true
    setInstalled(standalone)
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))

    const onPrompt = (e: Event) => { e.preventDefault(); setEvt(e as PromptEvent) }
    const onInstalled = () => { setInstalled(true); setEvt(null) }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => { window.removeEventListener('beforeinstallprompt', onPrompt); window.removeEventListener('appinstalled', onInstalled) }
  }, [])

  const prompt = useCallback(async () => {
    if (!evt) return
    await evt.prompt()
    const { outcome } = await evt.userChoice
    if (outcome === 'accepted') setInstalled(true)
    setEvt(null) // the browser allows one prompt per event
  }, [evt])

  return <InstallCtx.Provider value={{ canPrompt: !!evt, installed, ios, prompt }}>{children}</InstallCtx.Provider>
}

/** "Install app" button. Shows only when installing is possible: hidden once installed or when the browser can't. */
export function InstallButton({ tone = 'light', className = '', compact = false }: { tone?: 'light' | 'dark'; className?: string; compact?: boolean }) {
  const { canPrompt, installed, ios, prompt } = useContext(InstallCtx)
  const [help, setHelp] = useState(false)

  if (installed || (!canPrompt && !ios)) return null

  const style = tone === 'dark'
    ? 'border border-white/15 bg-white/5 text-ivory hover:bg-white/10'
    : 'border border-line-strong bg-ivory text-ink hover:bg-paper-2'

  return (
    <>
      <button type="button" onClick={() => (canPrompt ? prompt() : setHelp(true))}
        className={compact
          ? `mx-auto flex h-11 items-center gap-2 px-3 text-[13.5px] font-medium ${tone === 'dark' ? 'text-ink-300 hover:text-ivory' : 'text-ink-500 hover:text-ink'} ${className}`
          : `btn h-12 w-full ${style} ${className}`}>
        <Download size={compact ? 16 : 18} /> Install app
      </button>
      <Modal open={help} onClose={() => setHelp(false)} title="Install on iPhone / iPad">
        <ol className="space-y-4 text-[15px]">
          <li className="flex items-start gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-paper-2"><Share size={18} /></span>
            <span>Open this page in <b>Safari</b> and tap the <b>Share</b> button.</span></li>
          <li className="flex items-start gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-paper-2"><SquarePlus size={18} /></span>
            <span>Choose <b>Add to Home Screen</b>.</span></li>
          <li className="flex items-start gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gold-100 font-semibold text-gold-800">3</span>
            <span>Tap <b>Add</b>. Scillarick&apos;s opens full-screen from the home screen.</span></li>
        </ol>
      </Modal>
    </>
  )
}
