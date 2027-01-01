import { type FormEvent, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { REPORT_REASONS, SELLER_KINDS, type SellerKind } from '../../shared/catalog.ts'
import { api, type ApiError, useData } from '../api.ts'
import { Loading, Problem, SignedIn, useTitle } from '../components/Page.tsx'
import { dayCount, ksh, showPhone, showTime } from '../format.ts'
import type { Report } from '../types.ts'
import { NotFound } from './Info.tsx'

type Summary = { people: number; sellers: number; listings: number; subscribers: number; pendingPayments: number; openReports: number; earned: number; earnedToday: number }
type AdminPayment = { id: string; method: 'stk' | 'manual'; days: number; amount: number; phone: string | null; code: string | null; reason: string | null; createdAt: string; name: string | null }
type Person = {
  id: string; name: string; phone: string; isAdmin: boolean; isBlocked: boolean; accessUntil: string | null; kind: SellerKind | null
  sellerName: string | null; sellerPhone: string | null; county: string | null; area: string | null; verified: boolean; listings: number
}

export default function Admin() {
  useTitle('Admin')
  return <SignedIn>{(user) => (user.isAdmin ? <Dashboard /> : <NotFound />)}</SignedIn>
}

function Dashboard() {
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') ?? 'payments'
  const { data, error, reload } = useData<Summary>('/api/admin/summary')
  const tabs = [
    ['payments', 'Payments', data?.pendingPayments],
    ['reports', 'Reports', data?.openReports],
    ['people', 'People', undefined],
  ] as const
  return (
    <div className="wrap">
      <h1>Admin</h1>
      {error && <Problem error={error} retry={reload} />}
      {data && (
        <p className="summary">
          <strong>{ksh(data.earnedToday)}</strong> today, {ksh(data.earned)} in all. {data.subscribers} subscribed now. {data.listings} live listings
          from {data.sellers} sellers. {data.people} people.
        </p>
      )}
      <nav className="chips" aria-label="Admin sections">
        {tabs.map(([key, label, count]) => (
          <button key={key} aria-pressed={tab === key} onClick={() => setParams({ tab: key })}>{label}{count ? ` (${count})` : ''}</button>
        ))}
      </nav>
      {tab === 'payments' && <Payments onChange={reload} />}
      {tab === 'reports' && <Reports onChange={reload} />}
      {tab === 'people' && <People />}
    </div>
  )
}

/** Runs one admin action at a time for a row and shows what went wrong beside it. */
function useAction(done: () => void) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string>()
  const act = async (path: string, body?: unknown) => {
    setBusy(true)
    setProblem(undefined)
    try {
      await api(path, { method: 'POST', body })
      done()
    } catch (error) {
      setProblem((error as ApiError).message)
    }
    setBusy(false)
  }
  return { busy, act, problem: problem && <p className="field-error" role="alert">{problem}</p> }
}

function Payments({ onChange }: { onChange: () => void }) {
  const [status, setStatus] = useState('pending')
  const { data, error, reload } = useData<{ items: AdminPayment[] }>(`/api/admin/payments?status=${status}`)
  const done = () => {
    reload()
    onChange()
  }
  return (
    <section>
      <label className="inline">Show <select value={status} onChange={(e) => setStatus(e.target.value)}><option value="pending">Waiting</option><option value="paid">Paid</option><option value="failed">Not paid</option></select></label>
      {error && <Problem error={error} retry={reload} />}
      {!data && !error && <Loading />}
      {data?.items.length === 0 && <p className="empty">{status === 'pending' ? 'No payments are waiting.' : 'Nothing here yet.'}</p>}
      <ul className="rows">{data?.items.map((p) => <PaymentRow key={p.id} payment={p} waiting={status === 'pending'} onChange={done} />)}</ul>
    </section>
  )
}

function PaymentRow({ payment: p, waiting, onChange }: { payment: AdminPayment; waiting: boolean; onChange: () => void }) {
  const { busy, act, problem } = useAction(onChange)
  return (
    <li>
      <div>
        <h2>{p.code ?? (p.method === 'stk' ? 'M-Pesa request' : 'No code')}</h2>
        <p>{ksh(p.amount)} for {dayCount(p.days)}. {p.name ?? 'Deleted account'}{p.phone && `, ${showPhone(p.phone)}`}. {showTime(p.createdAt)}.</p>
        {p.reason && <p className="small">{p.reason}</p>}
        {problem}
      </div>
      {waiting && p.method === 'manual' && (
        <div className="row">
          <button className="button" disabled={busy} onClick={() => act(`/api/admin/payments/${p.id}/approve`)}>Approve</button>
          <button className="button quiet" disabled={busy} onClick={() => act(`/api/admin/payments/${p.id}/reject`)}>Not found</button>
        </div>
      )}
      {waiting && p.method === 'stk' && <p className="small">Waiting for the buyer’s PIN</p>}
    </li>
  )
}

function Reports({ onChange }: { onChange: () => void }) {
  const { data, error, reload } = useData<{ items: Report[] }>('/api/admin/reports')
  const done = () => {
    reload()
    onChange()
  }
  if (error) return <Problem error={error} retry={reload} />
  if (!data) return <Loading />
  if (!data.items.length) return <p className="empty">No open reports.</p>
  return <ul className="rows">{data.items.map((r) => <ReportRow key={r.id} report={r} onChange={done} />)}</ul>
}

function ReportRow({ report: r, onChange }: { report: Report; onChange: () => void }) {
  const { busy, act, problem } = useAction(onChange)
  return (
    <li>
      <div>
        <h2><Link to={`/p/${r.productId}`}>{r.title}</Link></h2>
        <p>{REPORT_REASONS[r.reason]}. Seller: {r.sellerName}. Reported by {r.reporter}, {showTime(r.createdAt)}.</p>
        {r.details && <p className="small">“{r.details}”</p>}
        {problem}
      </div>
      <div className="row">
        <button className="button danger" disabled={busy} onClick={() => act(`/api/admin/products/${r.productId}/remove`)}>Take down</button>
        <button className="button quiet" disabled={busy} onClick={() => act(`/api/admin/reports/${r.id}/resolve`)}>It is fine</button>
      </div>
    </li>
  )
}

function People() {
  const [words, setWords] = useState('')
  const [query, setQuery] = useState('')
  const { data, error, reload } = useData<{ items: Person[] }>(`/api/admin/users?q=${encodeURIComponent(query)}`)
  const search = (event: FormEvent) => {
    event.preventDefault()
    setQuery(words.trim())
  }
  return (
    <section>
      <form className="inline" role="search" onSubmit={search}>
        <input type="search" aria-label="Find a person" placeholder="Name, shop or phone" value={words} onChange={(e) => setWords(e.target.value)} />
        <button className="button">Find</button>
      </form>
      {error && <Problem error={error} retry={reload} />}
      {!data && !error && <Loading />}
      {data?.items.length === 0 && <p className="empty">Nobody matches that.</p>}
      <ul className="rows">{data?.items.map((p) => <PersonRow key={p.id} person={p} onChange={reload} />)}</ul>
    </section>
  )
}

function PersonRow({ person: p, onChange }: { person: Person; onChange: () => void }) {
  const { busy, act, problem } = useAction(onChange)
  const [code, setCode] = useState<string>()
  const [codeProblem, setCodeProblem] = useState<string>()
  const resetCode = () =>
    api<{ code: string }>(`/api/admin/users/${p.id}/reset-code`, { method: 'POST' }).then((res) => setCode(res.code), (error: ApiError) => setCodeProblem(error.message))
  return (
    <li>
      <div>
        <h2>{p.name}{p.isAdmin && ' (admin)'}{p.isBlocked && ' (blocked)'}</h2>
        <p>{showPhone(p.phone)}. {p.accessUntil ? `Subscribed until ${showTime(p.accessUntil)}.` : 'Not subscribed.'}</p>
        {p.kind && <p>{p.sellerName}, {SELLER_KINDS[p.kind].toLowerCase()}{p.verified && ', verified'}. {showPhone(p.sellerPhone!)}. {p.area}, {p.county}. {p.listings === 1 ? '1 listing' : `${p.listings} listings`}.</p>}
        {code && <p className="notice good" role="status">Reset code <strong>{code}</strong>. It works once, for one hour. Send it only to {showPhone(p.phone)}.</p>}
        {codeProblem && <p className="field-error" role="alert">{codeProblem}</p>}
        {problem}
      </div>
      {!p.isAdmin && (
        <div className="row">
          {p.kind && <button className="button quiet" disabled={busy} onClick={() => act(`/api/admin/users/${p.id}/verify`, { verified: !p.verified })}>{p.verified ? 'Remove badge' : 'Mark verified'}</button>}
          <button className="button quiet" onClick={resetCode}>Reset code</button>
          <button className={p.isBlocked ? 'button quiet' : 'button danger'} disabled={busy} onClick={() => act(`/api/admin/users/${p.id}/block`, { blocked: !p.isBlocked })}>{p.isBlocked ? 'Unblock' : 'Block'}</button>
        </div>
      )}
    </li>
  )
}
