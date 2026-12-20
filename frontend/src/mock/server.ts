// DEV-ONLY in-memory mock of the PaperSign API (enabled with VITE_MOCK_API=true in `npm run dev`).
// It is only reachable through a branch guarded by `import.meta.env.DEV`, so it never ships.
import { ApiError, type RequestOptions } from '@/api/client'
import type {
  AuditEvent,
  Document,
  DocumentStatus,
  Field,
  FieldInput,
  Recipient,
  SigningSession,
  User,
} from '@/api/types'

interface MockDoc extends Omit<Document, 'recipients' | 'fields'> {
  recipients: (Recipient & { token: string })[]
  fields: Field[]
  audit: AuditEvent[]
}

interface State {
  users: (User & { password: string })[]
  docs: MockDoc[]
  seq: number
  tokens: Record<string, number>
}

const KEY = 'papersign.mock.v1'
const now = () => new Date().toISOString()
const ago = (mins: number) => new Date(Date.now() - mins * 60_000).toISOString()

function load(): State {
  try {
    const raw = sessionStorage.getItem(KEY)
    if (raw) return JSON.parse(raw) as State
  } catch {
    /* ignore */
  }
  return seed()
}
let state = load()
function save() {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    /* ignore */
  }
}
const nextId = () => ++state.seq

function seed(): State {
  const s: State = {
    users: [
      { id: 1, name: 'Avery Admin', email: 'admin@example.com', role: 'admin', created_at: ago(60 * 24 * 30), password: 'password' },
      { id: 2, name: 'Morgan Member', email: 'morgan@example.com', role: 'member', created_at: ago(60 * 24 * 10), password: 'password' },
    ],
    docs: [],
    seq: 100,
    tokens: {},
  }
  const owner = { id: 1, name: 'Avery Admin', email: 'admin@example.com' }
  const mk = (title: string, status: DocumentStatus, minsAgo: number, recips: [string, string, Recipient['status']][]): MockDoc => {
    const id = ++s.seq
    const recipients = recips.map(([name, email, st], i) => {
      const rid = ++s.seq
      const token = `demo-${rid}`
      s.tokens[token] = id
      return {
        id: rid,
        name,
        email,
        signing_order: i + 1,
        status: st,
        signing_url: st === 'pending' ? null : `${location.origin}/sign/${token}`,
        sent_at: st === 'pending' ? null : ago(minsAgo),
        viewed_at: st === 'viewed' || st === 'signed' ? ago(minsAgo - 5) : null,
        signed_at: st === 'signed' ? ago(minsAgo - 10) : null,
        declined_at: st === 'declined' ? ago(minsAgo - 10) : null,
        decline_reason: st === 'declined' ? 'Terms need another review.' : null,
        token,
      }
    })
    const fields: Field[] = recipients.flatMap((r, i) => [
      { id: ++s.seq, recipient_id: r.id, field_type: 'signature' as const, page: 2, x: 0.1 + i * 0.45, y: 0.72, width: 0.3, height: 0.06, required: true, label: null, value: null },
      { id: ++s.seq, recipient_id: r.id, field_type: 'name' as const, page: 2, x: 0.1 + i * 0.45, y: 0.8, width: 0.3, height: 0.032, required: true, label: null, value: r.status === 'signed' ? r.name : null },
      { id: ++s.seq, recipient_id: r.id, field_type: 'date' as const, page: 2, x: 0.1 + i * 0.45, y: 0.85, width: 0.2, height: 0.032, required: true, label: null, value: r.status === 'signed' ? '2026-12-18' : null },
      { id: ++s.seq, recipient_id: r.id, field_type: 'initials' as const, page: 1, x: 0.8 - i * 0.12, y: 0.9, width: 0.1, height: 0.045, required: true, label: null, value: null },
    ])
    return {
      id,
      title,
      status,
      page_count: 2,
      owner,
      recipients,
      fields,
      created_at: ago(minsAgo + 60),
      updated_at: ago(minsAgo),
      sent_at: status === 'draft' ? null : ago(minsAgo),
      completed_at: status === 'completed' ? ago(minsAgo - 20) : null,
      has_signed_file: status === 'completed',
      message: status === 'draft' ? null : 'Please review and sign at your earliest convenience.',
      sequential_signing: false,
      file_name: `${title}.pdf`,
      file_size: 48213,
      signed_file_sha256: status === 'completed' ? 'a3f1c9e2b7d84f0e9a6c5b4d3e2f1a0b9c8d7e6f5a4b3c2d1e0f9a8b7c6d5e4f' : null,
      audit: [
        { id: ++s.seq, action: 'document_created', actor_name: owner.name, actor_email: owner.email, ip_address: '10.0.0.4', user_agent: 'Mozilla/5.0', metadata: {}, created_at: ago(minsAgo + 60) },
        ...(status !== 'draft'
          ? [{ id: ++s.seq, action: 'document_sent' as const, actor_name: owner.name, actor_email: owner.email, ip_address: '10.0.0.4', user_agent: 'Mozilla/5.0', metadata: {}, created_at: ago(minsAgo) }]
          : []),
      ],
    }
  }
  s.docs.push(
    mk('Mutual NDA – Northwind', 'sent', 90, [['Jordan Lee', 'jordan@northwind.test', 'viewed'], ['Sam Rivera', 'sam@northwind.test', 'sent']]),
    mk('Consulting Agreement 2027', 'draft', 30, [['Priya Patel', 'priya@example.test', 'pending']]),
    mk('Office Lease Renewal', 'completed', 60 * 26, [['Chris Morgan', 'chris@example.test', 'signed']]),
    mk('Offer Letter – Taylor Kim', 'declined', 60 * 50, [['Taylor Kim', 'taylor@example.test', 'declined']]),
    mk('Vendor MSA (old)', 'voided', 60 * 24 * 6, [['Alex Chen', 'alex@vendor.test', 'sent']]),
  )
  return s
}

// ------------------------------------------------------------------- helpers
const fail = (status: number, code: string, message: string, details?: Record<string, string[]>): never => {
  throw new ApiError(status, code, message, details)
}
const delay = (ms = 220) => new Promise((r) => setTimeout(r, ms))

function currentUser(opts: RequestOptions): User & { password: string } {
  if (opts.auth === false) return fail(401, 'unauthorized', 'Unauthorized')
  const t = localStorage.getItem('papersign.token')
  const id = t?.startsWith('mock-') ? Number(t.slice(5)) : NaN
  const u = state.users.find((x) => x.id === id)
  if (!u) return fail(401, 'unauthorized', 'Your session has expired. Please sign in again.')
  return u
}
const pub = <T extends object>(x: T & { password?: string; token?: string; audit?: unknown }) => {
  const { password: _p, token: _t, audit: _a, ...rest } = x
  void _p
  void _t
  void _a
  return rest
}
const docOut = (d: MockDoc): Document => ({
  ...pub(d),
  recipients: d.recipients.map((r) => pub(r) as Recipient),
} as Document)

function findDoc(id: number, u: User): MockDoc {
  const d = state.docs.find((x) => x.id === id)
  if (!d || (u.role !== 'admin' && d.owner.id !== u.id)) return fail(404, 'not_found', 'Document not found')
  return d
}
function audit(d: MockDoc, action: AuditEvent['action'], actor: { name: string; email: string } | null, metadata: Record<string, unknown> = {}) {
  d.audit.push({ id: nextId(), action, actor_name: actor?.name ?? null, actor_email: actor?.email ?? null, ip_address: '127.0.0.1', user_agent: navigator.userAgent, metadata, created_at: now() })
}
const requireDraft = (d: MockDoc) => {
  if (d.status !== 'draft') fail(409, 'invalid_state', 'This document has already been sent and can no longer be edited.')
}

function activateRecipients(d: MockDoc) {
  const unsigned = d.recipients.filter((r) => r.status !== 'signed')
  const minOrder = d.sequential_signing ? Math.min(...unsigned.map((r) => r.signing_order)) : -1
  for (const r of unsigned) {
    if (r.status === 'pending' && (!d.sequential_signing || r.signing_order === minOrder)) {
      r.status = 'sent'
      r.sent_at = now()
      r.signing_url = `${location.origin}/sign/${r.token}`
      audit(d, 'email_sent', null, { recipient_email: r.email })
    }
  }
}

function session(d: MockDoc, r: MockDoc['recipients'][number]): SigningSession {
  let reason: string | null = null
  if (d.status === 'voided') reason = 'voided'
  else if (r.status === 'signed') reason = d.status === 'completed' ? 'document_completed' : 'already_signed'
  else if (r.status === 'declined' || d.status === 'declined') reason = 'declined'
  else if (d.status === 'completed') reason = 'document_completed'
  else if (r.status === 'pending') reason = 'not_your_turn'
  return {
    document: { title: d.title, message: d.message, page_count: d.page_count, owner_name: d.owner.name, status: d.status, has_signed_file: d.has_signed_file },
    recipient: { name: r.name, email: r.email, status: r.status },
    fields: d.fields.filter((f) => f.recipient_id === r.id),
    can_sign: reason === null,
    reason,
  }
}

function byToken(token: string) {
  const id = state.tokens[token]
  const d = state.docs.find((x) => x.id === id)
  const r = d?.recipients.find((x) => x.token === token)
  if (!d || !r) return fail(404, 'not_found', 'This signing link is invalid or has expired.')
  return { d, r }
}

// ------------------------------------------------------------------- router
export async function handleJson(path: string, opts: RequestOptions): Promise<unknown> {
  if (path.startsWith('/sign/')) return handleSigning(path, opts)
  await delay()
  const m = (opts.method ?? 'GET').toUpperCase()
  const body = (opts.body ?? {}) as Record<string, unknown>
  let p: RegExpMatchArray | null
  try {
    return route()
  } finally {
    save()
  }

  function route(): unknown {
    // setup / auth
    if (path === '/setup' && m === 'GET') return { data: { needs_setup: state.users.length === 0 } }
    if (path === '/setup' && m === 'POST') {
      if (state.users.length) fail(403, 'forbidden', 'Setup is already complete.')
      const u = { id: nextId(), name: String(body.name), email: String(body.email), role: 'admin' as const, created_at: now(), password: String(body.password) }
      state.users.push(u)
      return { data: { token: `mock-${u.id}`, user: pub(u) } }
    }
    if (path === '/auth/login') {
      const u = state.users.find((x) => x.email.toLowerCase() === String(body.email).toLowerCase() && x.password === body.password)
      if (!u) fail(401, 'unauthorized', 'Invalid email or password.')
      return { data: { token: `mock-${u!.id}`, user: pub(u!) } }
    }
    if (path === '/auth/logout') return undefined
    const u = currentUser(opts)
    if (path === '/auth/me') return { data: pub(u) }
    if (path === '/profile') {
      if ((body.email && body.email !== u.email) || body.password) {
        if (body.current_password !== u.password) fail(422, 'validation_failed', 'Validation failed', { current_password: ['is incorrect'] })
      }
      Object.assign(u, Object.fromEntries(Object.entries(body).filter(([k]) => ['name', 'email', 'password'].includes(k))))
      return { data: pub(u) }
    }

    // users
    if (path.startsWith('/users')) {
      if (u.role !== 'admin') fail(403, 'forbidden', 'Only admins can manage the team.')
      if (path === '/users' && m === 'GET') return { data: state.users.map((x) => pub(x)) }
      if (path === '/users' && m === 'POST') {
        if (state.users.some((x) => x.email === body.email)) fail(422, 'validation_failed', 'Validation failed', { email: ['has already been taken'] })
        if (String(body.password ?? '').length < 8) fail(422, 'validation_failed', 'Validation failed', { password: ['is too short (minimum is 8 characters)'] })
        const nu = { id: nextId(), name: String(body.name), email: String(body.email), role: body.role as User['role'], created_at: now(), password: String(body.password) }
        state.users.push(nu)
        return { data: pub(nu) }
      }
      if ((p = path.match(/^\/users\/(\d+)$/))) {
        const t = state.users.find((x) => x.id === Number(p![1]))
        if (!t) fail(404, 'not_found', 'User not found')
        if (m === 'DELETE') {
          if (t!.id === u.id) fail(403, 'forbidden', 'You can’t delete yourself.')
          state.users = state.users.filter((x) => x !== t)
          return undefined
        }
        if (t!.id === u.id && body.role && body.role !== u.role) fail(403, 'forbidden', 'You can’t change your own role.')
        Object.assign(t!, body)
        return { data: pub(t!) }
      }
    }

    // documents
    if (path === '/documents' && m === 'GET') {
      const q = opts.query ?? {}
      const scoped = state.docs.filter((d) => (q.scope === 'all' && u.role === 'admin') || d.owner.id === u.id)
      const counts = { draft: 0, sent: 0, completed: 0, declined: 0, voided: 0 }
      scoped.forEach((d) => counts[d.status]++)
      const needle = String(q.q ?? '').toLowerCase()
      const filtered = scoped
        .filter((d) => !q.status || d.status === q.status)
        .filter((d) => !needle || d.title.toLowerCase().includes(needle) || d.recipients.some((r) => `${r.name} ${r.email}`.toLowerCase().includes(needle)))
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      const page = Number(q.page ?? 1)
      const per = Number(q.per_page ?? 20)
      return {
        data: filtered.slice((page - 1) * per, page * per).map((d) => {
          const { fields: _f, message: _m, sequential_signing: _s, file_name: _n, file_size: _z, signed_file_sha256: _h, ...rest } = docOut(d)
          void [_f, _m, _s, _n, _z, _h]
          return rest
        }),
        meta: { page, per_page: per, total: filtered.length, counts },
      }
    }
    if (path === '/documents' && m === 'POST') {
      const fd = opts.body as FormData
      const file = fd.get('file') as File
      if (!file || file.type !== 'application/pdf') fail(422, 'validation_failed', 'Validation failed', { file: ['must be a PDF'] })
      const id = nextId()
      const d: MockDoc = {
        id,
        title: String(fd.get('title') || file.name.replace(/\.pdf$/i, '')),
        status: 'draft',
        page_count: 2,
        owner: { id: u.id, name: u.name, email: u.email },
        recipients: [],
        fields: [],
        created_at: now(),
        updated_at: now(),
        sent_at: null,
        completed_at: null,
        has_signed_file: false,
        message: null,
        sequential_signing: false,
        file_name: file.name,
        file_size: file.size,
        signed_file_sha256: null,
        audit: [],
      }
      audit(d, 'document_created', u)
      state.docs.push(d)
      return { data: docOut(d) }
    }
    if ((p = path.match(/^\/documents\/(\d+)(\/.*)?$/))) {
      const d = findDoc(Number(p[1]), u)
      const sub = p[2] ?? ''
      d.updated_at = m === 'GET' ? d.updated_at : now()
      if (sub === '' && m === 'GET') return { data: docOut(d) }
      if (sub === '' && m === 'PATCH') {
        requireDraft(d)
        if (body.title !== undefined && !String(body.title).trim()) fail(422, 'validation_failed', 'Validation failed', { title: ["can't be blank"] })
        Object.assign(d, body)
        return { data: docOut(d) }
      }
      if (sub === '' && m === 'DELETE') {
        if (d.status === 'sent' || d.status === 'completed') fail(409, 'invalid_state', 'Sent or completed documents can’t be deleted.')
        state.docs = state.docs.filter((x) => x !== d)
        return undefined
      }
      if (sub === '/audit_events') return { data: d.audit }
      if (sub === '/send') {
        requireDraft(d)
        const details: Record<string, string[]> = {}
        if (!d.recipients.length) details.recipients = ['add at least one recipient']
        const without = d.recipients.filter((r) => !d.fields.some((f) => f.recipient_id === r.id))
        if (without.length) details.fields = without.map((r) => `${r.name} has no fields`)
        if (Object.keys(details).length) fail(422, 'not_ready', 'This document isn’t ready to send yet.', details)
        d.status = 'sent'
        d.sent_at = now()
        audit(d, 'document_sent', u)
        activateRecipients(d)
        return { data: docOut(d) }
      }
      if (sub === '/void') {
        if (d.status !== 'sent') fail(409, 'invalid_state', 'Only sent documents can be voided.')
        d.status = 'voided'
        audit(d, 'document_voided', u, { reason: body.reason ?? null })
        return { data: docOut(d) }
      }
      if (sub === '/fields') {
        requireDraft(d)
        const inputs = (body.fields ?? []) as FieldInput[]
        d.fields = inputs.map((f) => {
          if (!d.recipients.some((r) => r.id === f.recipient_id)) fail(422, 'validation_failed', 'Validation failed', { fields: ['recipient does not belong to this document'] })
          return { id: f.id ?? nextId(), recipient_id: f.recipient_id, field_type: f.field_type, page: f.page, x: f.x, y: f.y, width: f.width, height: f.height, required: f.required ?? true, label: f.label ?? null, value: null }
        })
        return { data: d.fields }
      }
      if (sub === '/recipients' && m === 'POST') {
        requireDraft(d)
        if (!/^\S+@\S+\.\S+$/.test(String(body.email))) fail(422, 'validation_failed', 'Validation failed', { email: ['is invalid'] })
        const rid = nextId()
        const token = `demo-${rid}`
        state.tokens[token] = d.id
        const r = { id: rid, name: String(body.name), email: String(body.email), signing_order: Number(body.signing_order ?? 1), status: 'pending' as const, signing_url: null, sent_at: null, viewed_at: null, signed_at: null, declined_at: null, decline_reason: null, token }
        d.recipients.push(r)
        return { data: pub(r) }
      }
      if ((p = sub.match(/^\/recipients\/(\d+)(\/remind)?$/))) {
        const r = d.recipients.find((x) => x.id === Number(p![1]))
        if (!r) fail(404, 'not_found', 'Recipient not found')
        if (p[2]) {
          if (d.status !== 'sent' || !['sent', 'viewed'].includes(r!.status)) fail(409, 'invalid_state', 'This recipient can’t be reminded right now.')
          audit(d, 'reminder_sent', u, { recipient_email: r!.email })
          return { data: pub(r!) }
        }
        requireDraft(d)
        if (m === 'DELETE') {
          d.recipients = d.recipients.filter((x) => x !== r)
          d.fields = d.fields.filter((f) => f.recipient_id !== r!.id)
          return undefined
        }
        Object.assign(r!, { name: body.name, email: body.email, signing_order: body.signing_order ?? r!.signing_order })
        return { data: pub(r!) }
      }
    }
    return fail(404, 'not_found', `Mock: no route for ${m} ${path}`)
  }
}

// Public signing endpoints (no bearer token).
async function handleSigning(path: string, opts: RequestOptions): Promise<unknown> {
  await delay()
  const m = (opts.method ?? 'GET').toUpperCase()
  const body = (opts.body ?? {}) as Record<string, unknown>
  const p = path.match(/^\/sign\/([^/]+)(\/.*)?$/)!
  const { d, r } = byToken(decodeURIComponent(p[1]))
  const sub = p[2] ?? ''
  try {
    if (sub === '' && m === 'GET') {
      if (r.status === 'sent' && d.status === 'sent') {
        r.status = 'viewed'
        r.viewed_at = now()
        audit(d, 'recipient_viewed', r)
      }
      return { data: session(d, r) }
    }
    const s = session(d, r)
    if (sub === '/complete') {
      if (!s.can_sign) fail(409, 'invalid_state', 'This document can no longer be signed.')
      if (!body.consent) fail(422, 'validation_failed', 'Validation failed', { consent: ['must be accepted'] })
      const vals = (body.fields ?? []) as { id: number; value: string }[]
      const missing = s.fields.filter((f) => f.required && !vals.find((v) => v.id === f.id && v.value))
      if (missing.length) fail(422, 'validation_failed', 'Please complete all required fields.', Object.fromEntries(missing.map((f) => [`fields.${f.id}`, ["is required"]])))
      for (const v of vals) {
        const f = d.fields.find((x) => x.id === v.id)
        if (f) f.value = v.value
      }
      r.status = 'signed'
      r.signed_at = now()
      audit(d, 'recipient_signed', r)
      if (d.recipients.every((x) => x.status === 'signed')) {
        d.status = 'completed'
        d.completed_at = now()
        audit(d, 'document_completed', null)
        setTimeout(() => {
          d.has_signed_file = true
          d.signed_file_sha256 = 'b1946ac92492d2347c6235b4d2611184b1946ac92492d2347c6235b4d2611184'
          audit(d, 'signed_file_generated', null)
          save()
        }, 2500)
      } else {
        activateRecipients(d)
      }
      return { data: session(d, r) }
    }
    if (sub === '/decline') {
      if (!s.can_sign) fail(409, 'invalid_state', 'This document can no longer be declined.')
      r.status = 'declined'
      r.declined_at = now()
      r.decline_reason = (body.reason as string) ?? null
      d.status = 'declined'
      audit(d, 'recipient_declined', r, { reason: body.reason ?? null })
      return { data: session(d, r) }
    }
    return fail(404, 'not_found', 'Not found')
  } finally {
    save()
  }
}

export async function handleBinary(path: string): Promise<ArrayBuffer> {
  await delay(150)
  const title = (() => {
    const s = path.match(/^\/sign\/([^/]+)/)
    if (s) return byToken(decodeURIComponent(s[1])).d.title
    const d = path.match(/^\/documents\/(\d+)/)
    return state.docs.find((x) => x.id === Number(d?.[1]))?.title ?? 'Document'
  })()
  return samplePdf(title)
}

// ------------------------------------------------------------------- sample PDF
function samplePdf(title: string): ArrayBuffer {
  const esc = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`).replace(/[^\x20-\x7e]/g, '-')
  const lorem =
    'This Agreement is entered into by and between the parties identified below. Each party agrees to the terms and conditions set forth in this document, including confidentiality, payment, and termination provisions.'
  const wrap = (t: string, n = 88) => t.match(new RegExp(`.{1,${n}}(\\s|$)`, 'g'))!.map((l) => l.trim())
  const pageContent = (n: number) => {
    const lines: string[] = ['BT', '/F2 20 Tf', '72 700 Td', `(${esc(title)}) Tj`, '/F1 10 Tf', '0 -22 Td', `(Page ${n} of 2) Tj`, '/F1 11 Tf']
    const sections = n === 1 ? ['1. Purpose', '2. Definitions', '3. Obligations', '4. Term'] : ['5. Termination', '6. Governing Law']
    for (const sec of sections) {
      lines.push('/F2 12 Tf', '0 -30 Td', `(${sec}) Tj`, '/F1 11 Tf')
      for (const l of wrap(lorem)) lines.push('0 -16 Td', `(${esc(l)}) Tj`)
    }
    if (n === 2) lines.push('/F2 12 Tf', '0 -50 Td', '(Signatures) Tj')
    lines.push('ET')
    if (n === 2) lines.push('0.6 G', '72 205 m 252 205 l S', '330 205 m 510 205 l S')
    return lines.join('\n')
  }
  const objs: string[] = []
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>'
  objs[2] = '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>'
  objs[3] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 7 0 R /F2 8 0 R >> >> /Contents 5 0 R >>'
  objs[4] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 7 0 R /F2 8 0 R >> >> /Contents 6 0 R >>'
  const c1 = pageContent(1)
  const c2 = pageContent(2)
  objs[5] = `<< /Length ${c1.length} >>\nstream\n${c1}\nendstream`
  objs[6] = `<< /Length ${c2.length} >>\nstream\n${c2}\nendstream`
  objs[7] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  objs[8] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>'
  let out = '%PDF-1.4\n'
  const offsets: number[] = []
  for (let i = 1; i < objs.length; i++) {
    offsets[i] = out.length
    out += `${i} 0 obj\n${objs[i]}\nendobj\n`
  }
  const xref = out.length
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n`
  for (let i = 1; i < objs.length; i++) out += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
  out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`
  return new TextEncoder().encode(out).buffer as ArrayBuffer
}
