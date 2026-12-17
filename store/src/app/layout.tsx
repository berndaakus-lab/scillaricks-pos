import type { Metadata, Viewport } from 'next'
import { Cormorant_Garamond, DM_Sans } from 'next/font/google'
import './globals.css'

const display = Cormorant_Garamond({ subsets: ['latin'], weight: ['500', '600', '700'], variable: '--font-display', display: 'swap' })
const sans = DM_Sans({ subsets: ['latin'], variable: '--font-sans', display: 'swap' })

export const dynamic = 'force-dynamic' // stock and prices must be what the till has now

export const metadata: Metadata = {
  title: { default: "Scillarick's Perfumery", template: "%s · Scillarick's Perfumery" },
  description: 'Perfumes and attar oils. Order online, pay with Mobile Money, delivery or pick up.',
}
export const viewport: Viewport = { themeColor: '#0A0907', width: 'device-width', initialScale: 1 }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable}`}>
      <body>{children}</body>
    </html>
  )
}
