import { del, get, put } from '@vercel/blob'
import { NextRequest, NextResponse } from 'next/server'
import { createServerSupabaseClient } from '@/lib/supabase/server'
import { readBoundedJson, RequestBodyTooLargeError } from '@/lib/security/request'

const MAX_RECEIPT_BYTES = 3 * 1024 * 1024
const MAX_REQUEST_BYTES = MAX_RECEIPT_BYTES + 128 * 1024
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
const UUID_PATTERN = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const FILE_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
}

type ReceiptExpense = { id: string; household_id: string; receipt_path: string | null; receipt_file_name: string | null }

function isReceiptPathForExpense(path: string, expense: ReceiptExpense) {
  const prefix = `receipts/${expense.household_id}/${expense.id}/`
  return path.startsWith(prefix) && path.length > prefix.length
}

async function hasExpectedFileSignature(file: File) {
  const header = new Uint8Array(await file.slice(0, 1024).arrayBuffer())
  const startsWith = (signature: number[]) => signature.every((byte, index) => header[index] === byte)
  if (file.type === 'image/jpeg') return startsWith([0xff, 0xd8, 0xff])
  if (file.type === 'image/png') return startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  if (file.type === 'image/webp') {
    return String.fromCharCode(...header.slice(0, 4)) === 'RIFF' && String.fromCharCode(...header.slice(8, 12)) === 'WEBP'
  }
  if (file.type === 'application/pdf') return new TextDecoder().decode(header).includes('%PDF-')
  return false
}

async function readBoundedFormData(request: NextRequest) {
  const reader = request.body?.getReader()
  if (!reader) throw new Error('empty')
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_REQUEST_BYTES) throw new Error('too_large')
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
  const boundedRequest = new Request(request.url, { method: 'POST', headers: request.headers, body: new Blob([bytes]) })
  return boundedRequest.formData()
}

async function getReceiptAccess(expenseId: string) {
  const supabase = await createServerSupabaseClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) return { response: NextResponse.json({ error: 'Sign in required.' }, { status: 401 }) }
  const { data, error } = await supabase.from('expenses').select('id,household_id,receipt_path,receipt_file_name').eq('id', expenseId).maybeSingle()
  if (error || !data) return { response: NextResponse.json({ error: 'Receipt not found.' }, { status: 404 }) }
  return { supabase, expense: data as ReceiptExpense }
}

export async function POST(request: NextRequest) {
  if (request.headers.get('origin') !== request.nextUrl.origin) return NextResponse.json({ error: 'Request could not be verified.' }, { status: 403 })
  const supabase = await createServerSupabaseClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })

  let formData: FormData
  try { formData = await readBoundedFormData(request) }
  catch (error) {
    const tooLarge = error instanceof Error && error.message === 'too_large'
    return NextResponse.json({ error: tooLarge ? 'Receipt request is too large. Use a file smaller than 3 MB.' : 'Upload a valid receipt file.' }, { status: tooLarge ? 413 : 400 })
  }

  const expenseId = formData.get('expenseId')
  const file = formData.get('file')
  if (typeof expenseId !== 'string' || !UUID_PATTERN.test(expenseId) || !(file instanceof File)) {
    return NextResponse.json({ error: 'An expense and receipt file are required.' }, { status: 400 })
  }
  if (!ALLOWED_TYPES.has(file.type)) return NextResponse.json({ error: 'Use a JPG, PNG, WebP, or PDF receipt.' }, { status: 415 })
  if (file.size < 1 || file.size > MAX_RECEIPT_BYTES) return NextResponse.json({ error: 'Receipt files must be 3 MB or smaller.' }, { status: 413 })
  if (!await hasExpectedFileSignature(file)) return NextResponse.json({ error: 'The file contents do not match a supported receipt format.' }, { status: 415 })

  const { data: expense, error: expenseError } = await supabase.from('expenses').select('id,household_id,receipt_path,receipt_file_name').eq('id', expenseId).maybeSingle()
  if (expenseError || !expense) return NextResponse.json({ error: 'Expense not found or you do not have access.' }, { status: 404 })

  const previous = expense as ReceiptExpense
  const { data: membership, error: membershipError } = await supabase.from('household_memberships').select('role').eq('household_id', previous.household_id).eq('user_id', user.id).maybeSingle()
  if (membershipError || !membership || !['owner', 'editor'].includes(membership.role)) return NextResponse.json({ error: 'Only household owners and editors can attach receipts.' }, { status: 403 })
  const originalName = file.name.replace(/[\u0000-\u001f\u007f/\\]/g, '_').trim().slice(-120) || 'receipt'
  const pathname = `receipts/${previous.household_id}/${previous.id}/${crypto.randomUUID()}.${FILE_EXTENSIONS[file.type]}`
  let blobPathname: string
  try {
    const blob = await put(pathname, file, { access: 'private', contentType: file.type, addRandomSuffix: false })
    blobPathname = blob.pathname
  } catch {
    return NextResponse.json({ error: 'Receipt upload is unavailable right now.' }, { status: 503 })
  }

  const { data: previousPath, error: updateError } = await supabase.rpc('attach_expense_receipt', {
    p_expense_id: previous.id,
    p_path: blobPathname,
    p_file_name: originalName,
    p_content_type: file.type,
    p_size: file.size,
  })

  if (updateError) {
    await del(blobPathname).catch(() => undefined)
    return NextResponse.json({ error: 'The receipt could not be attached to this expense.' }, { status: 403 })
  }
  if (typeof previousPath === 'string' && isReceiptPathForExpense(previousPath, previous)) await del(previousPath).catch(() => undefined)
  return NextResponse.json({ success: true, fileName: originalName })
}

export async function GET(request: NextRequest) {
  const expenseId = request.nextUrl.searchParams.get('expenseId')
  if (!expenseId || !UUID_PATTERN.test(expenseId)) return NextResponse.json({ error: 'A valid expense id is required.' }, { status: 400 })
  const access = await getReceiptAccess(expenseId)
  if ('response' in access) return access.response
  if (!access.expense.receipt_path) return NextResponse.json({ error: 'No receipt is attached.' }, { status: 404 })
  if (!isReceiptPathForExpense(access.expense.receipt_path, access.expense)) return NextResponse.json({ error: 'Receipt not found.' }, { status: 404 })

  try {
    const result = await get(access.expense.receipt_path, {
      access: 'private',
      ifNoneMatch: request.headers.get('if-none-match') ?? undefined,
    })
    if (!result) return NextResponse.json({ error: 'Receipt not found.' }, { status: 404 })
    if (result.statusCode === 304) {
      return new NextResponse(null, { status: 304, headers: { ETag: result.blob.etag, 'Cache-Control': 'private, no-cache' } })
    }
    const fileName = (access.expense.receipt_file_name ?? 'receipt').replace(/[\r\n"\\]/g, '_').slice(0, 120) || 'receipt'
    const inline = result.blob.contentType.startsWith('image/')
    return new NextResponse(result.stream, {
      headers: {
        'Content-Type': result.blob.contentType,
        'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${fileName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
        'X-Content-Type-Options': 'nosniff',
        ETag: result.blob.etag,
        'Cache-Control': 'private, no-cache',
      },
    })
  } catch {
    return NextResponse.json({ error: 'Receipt could not be opened.' }, { status: 503 })
  }
}

export async function DELETE(request: NextRequest) {
  if (request.headers.get('origin') !== request.nextUrl.origin) return NextResponse.json({ error: 'Request could not be verified.' }, { status: 403 })
  let body: Record<string, unknown>
  try { body = await readBoundedJson(request, 4_096) }
  catch (error) {
    const tooLarge = error instanceof RequestBodyTooLargeError
    return NextResponse.json({ error: tooLarge ? 'Request is too large.' : 'Invalid request.' }, { status: tooLarge ? 413 : 400 })
  }
  if (typeof body.expenseId !== 'string' || !UUID_PATTERN.test(body.expenseId)) return NextResponse.json({ error: 'A valid expense id is required.' }, { status: 400 })

  const access = await getReceiptAccess(body.expenseId)
  if ('response' in access) return access.response
  if (!access.expense.receipt_path) return NextResponse.json({ success: true })
  if (!isReceiptPathForExpense(access.expense.receipt_path, access.expense)) return NextResponse.json({ error: 'Receipt could not be safely removed.' }, { status: 409 })
  const { data: previousPath, error } = await access.supabase.rpc('remove_expense_receipt', { p_expense_id: access.expense.id })
  if (error) return NextResponse.json({ error: 'Receipt could not be removed.' }, { status: 403 })
  if (typeof previousPath === 'string' && isReceiptPathForExpense(previousPath, access.expense)) await del(previousPath).catch(() => undefined)
  return NextResponse.json({ success: true })
}
