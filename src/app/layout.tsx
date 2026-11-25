import type { Metadata, Viewport } from 'next'
import { Cormorant_Garamond, DM_Sans } from 'next/font/google'
import './globals.css'
import { ToastProvider } from '@/components/ui'
import { RegisterSW } from '@/components/register-sw'
import { InstallProvider } from '@/components/install-app'

const display = Cormorant_Garamond({ subsets: ['latin'], weight: ['500', '600', '700'], variable: '--font-display', display: 'swap' })
const sans = DM_Sans({ subsets: ['latin'], variable: '--font-sans', display: 'swap' })

export const metadata: Metadata = {
  title: { default: "Scillarick's Perfumery · POS", template: "%s · Scillarick's POS" },
  description: "Point of sale for Scillarick's Perfumery",
  applicationName: "Scillarick's POS",
  appleWebApp: { capable: true, title: "Scillarick's", statusBarStyle: 'black-translucent' },
  formatDetection: { telephone: false },
  robots: { index: false, follow: false }, // a private till, not for search engines
}

export const viewport: Viewport = {
  themeColor: '#0A0907',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable}`}>
      <body>
        <InstallProvider><ToastProvider>{children}</ToastProvider></InstallProvider>
        <RegisterSW />
      </body>
    </html>
  )
}
