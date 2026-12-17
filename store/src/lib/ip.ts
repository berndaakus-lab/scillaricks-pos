import 'server-only'
import { headers } from 'next/headers'

/** The visitor's address, as Vercel reports it. Used only to limit abuse. */
export async function visitorIp() {
  const h = await headers()
  return h.get('x-real-ip') ?? h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown'
}
