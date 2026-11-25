import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const requestedPath = searchParams.get('next') ?? '/'
  const requestedUrl = new URL(requestedPath, origin)
  const destination = requestedUrl.origin === origin ? `${requestedUrl.pathname}${requestedUrl.search}${requestedUrl.hash}` : '/'
  if (!code) return NextResponse.redirect(`${origin}/?auth=error`)

  const cookieStore = await cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions: { secure: process.env.NODE_ENV === 'production' },
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (items) => items.forEach(({ name, value, options }) => cookieStore.set(name, value, options)),
      },
    },
  )

  const { error } = await supabase.auth.exchangeCodeForSession(code)
  return NextResponse.redirect(error ? `${origin}/?auth=error` : `${origin}${destination}`)
}
