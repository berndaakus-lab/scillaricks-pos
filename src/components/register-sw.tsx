'use client'
import { useEffect } from 'react'

// Registers the service worker (public/sw.js) in production so the app installs on the
// tablet's home screen and its shell opens even with a bad connection.
export function RegisterSW() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => { /* not fatal */ })
  }, [])
  return null
}
