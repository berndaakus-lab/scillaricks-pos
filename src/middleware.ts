import { NextResponse, type NextRequest } from 'next/server'
import { jwtVerify } from 'jose'

// First gate for pages: no valid signed cookie → /login. This only checks the signature.
// Whether the person is still active, and what they may do, is checked against the database
// by the page layout and by every API route.
const COOKIE = process.env.NODE_ENV === 'production' ? '__Host-sc_session' : 'sc_session'

export async function middleware(req: NextRequest) {
  const token = req.cookies.get(COOKIE)?.value
  const secret = process.env.SESSION_SECRET
  let ok = false
  if (token && secret) {
    try { await jwtVerify(token, new TextEncoder().encode(secret), { algorithms: ['HS256'] }); ok = true } catch { /* expired or forged */ }
  }

  const { pathname } = req.nextUrl
  if (pathname === '/login') {
    return ok ? NextResponse.redirect(new URL('/sell', req.url)) : NextResponse.next()
  }
  if (!ok) {
    const url = new URL('/login', req.url)
    if (pathname !== '/') url.searchParams.set('next', pathname)
    return NextResponse.redirect(url)
  }
  return NextResponse.next()
}

// Everything except the API (which answers 401 itself), static files and the PWA shell.
export const config = {
  matcher: ['/((?!api|_next|icons|brand|sw\\.js|manifest\\.webmanifest|offline|favicon\\.ico|icon\\.png|apple-icon\\.png).*)'],
}
