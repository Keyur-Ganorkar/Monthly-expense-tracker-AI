import { del } from '@vercel/blob'
import { createClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { createServerSupabaseClient } from '@/lib/supabase/server'
import { readBoundedJson, RequestBodyTooLargeError } from '@/lib/security/request'

export async function POST(request: NextRequest) {
  if (request.headers.get('origin') !== request.nextUrl.origin) {
    return NextResponse.json({ error: 'Request could not be verified.' }, { status: 403 })
  }

  let body: Record<string, unknown>
  try { body = await readBoundedJson(request, 4_096) }
  catch (error) {
    const tooLarge = error instanceof RequestBodyTooLargeError
    return NextResponse.json({ error: tooLarge ? 'Request is too large.' : 'Invalid request.' }, { status: tooLarge ? 413 : 400 })
  }

  const supabase = await createServerSupabaseClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user?.email) return NextResponse.json({ error: 'Sign in again before deleting your account.' }, { status: 401 })
  if (body.confirmation !== 'DELETE' || typeof body.email !== 'string' || body.email.trim().toLowerCase() !== user.email.toLowerCase()) {
    return NextResponse.json({ error: 'Enter your account email and DELETE exactly as shown to confirm.' }, { status: 400 })
  }

  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!serviceRoleKey || !supabaseUrl) {
    return NextResponse.json({ error: 'Account deletion is not configured. No account data was changed.' }, { status: 503 })
  }
  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } })
  const { error: adminCheckError } = await admin.auth.admin.getUserById(user.id)
  if (adminCheckError) return NextResponse.json({ error: 'Account deletion could not be verified. No account data was changed.' }, { status: 503 })

  const { data: memberships, error: membershipsError } = await supabase
    .from('household_memberships')
    .select('household_id')
    .eq('user_id', user.id)
  if (membershipsError) return NextResponse.json({ error: 'Your household records could not be checked. No account data was changed.' }, { status: 503 })

  const householdIds = [...new Set((memberships ?? []).map(item => item.household_id))]
  const { data: ownedHouseholds, error: ownedError } = householdIds.length
    ? await supabase.from('households').select('id').eq('owner_id', user.id).in('id', householdIds)
    : { data: [], error: null }
  if (ownedError) return NextResponse.json({ error: 'Your household records could not be checked. No account data was changed.' }, { status: 503 })

  const personalHouseholdIds: string[] = []
  for (const household of ownedHouseholds ?? []) {
    const { data: otherMembers, error } = await supabase
      .from('household_memberships')
      .select('user_id')
      .eq('household_id', household.id)
      .neq('user_id', user.id)
      .limit(1)
    if (error) return NextResponse.json({ error: 'Your household records could not be checked. No account data was changed.' }, { status: 503 })
    if (!otherMembers?.length) {
      personalHouseholdIds.push(household.id)
    } else {
      const { data: editors, error: editorError } = await supabase
        .from('household_memberships')
        .select('user_id')
        .eq('household_id', household.id)
        .neq('user_id', user.id)
        .eq('role', 'editor')
        .limit(1)
      if (editorError) return NextResponse.json({ error: 'Your household records could not be checked. No account data was changed.' }, { status: 503 })
      if (!editors?.length) return NextResponse.json({ error: 'To keep this shared household available, promote another member to editor first. Then you can delete your account.' }, { status: 409 })
    }
  }

  for (let offset = 0; personalHouseholdIds.length; offset += 500) {
    const { data: receipts, error } = await supabase
      .from('expenses')
      .select('id,household_id,receipt_path')
      .in('household_id', personalHouseholdIds)
      .not('receipt_path', 'is', null)
      .order('id', { ascending: true })
      .range(offset, offset + 499)
    if (error) return NextResponse.json({ error: 'Your receipt records could not be checked. No account data was changed.' }, { status: 503 })
    const invalidReceiptReference = (receipts ?? []).some(receipt => {
      const prefix = `receipts/${receipt.household_id}/${receipt.id}/`
      return !receipt.receipt_path?.startsWith(prefix) || receipt.receipt_path.length <= prefix.length
    })
    if (invalidReceiptReference) return NextResponse.json({ error: 'A stored receipt reference failed a safety check. Your account remains active; email moneysupportkeyur@gmail.com for help.' }, { status: 503 })
    const paths = (receipts ?? []).flatMap(receipt => receipt.receipt_path ? [receipt.receipt_path] : [])
    let cleanupFailed = false
    for (let index = 0; index < paths.length; index += 25) {
      const results = await Promise.allSettled(paths.slice(index, index + 25).map(path => del(path)))
      if (results.some(result => result.status === 'rejected')) { cleanupFailed = true; break }
    }
    if (cleanupFailed) {
      return NextResponse.json({ error: 'Some private receipt files could not be removed. Your account remains active; retry deletion to finish. Previously cleaned-up files may no longer be available.' }, { status: 503 })
    }
    if (!receipts || receipts.length < 500) break
  }

  const { error: preparationError } = await admin.rpc('prepare_account_deletion', { p_user_id: user.id })
  if (preparationError) {
    if (preparationError.message.includes('promote a remaining household member to editor')) {
      return NextResponse.json({ error: 'To keep this shared household available, promote another member to editor first. Then you can delete your account.' }, { status: 409 })
    }
    return NextResponse.json({ error: 'Your account could not be safely prepared for deletion. No account was removed; please try again.' }, { status: 503 })
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(user.id)
  if (deleteError) {
    return NextResponse.json({ error: 'Your personal records have been prepared for removal, but account deletion did not finish. Sign in and retry, or email moneysupportkeyur@gmail.com for help.' }, { status: 503 })
  }

  return NextResponse.json({ success: true }, { headers: { 'Cache-Control': 'no-store' } })
}
