import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { MAX_DAYS } from '../../shared/catalog.ts'
import { api, type ApiError, useData } from '../api.ts'
import { Field, FormError, useSubmit } from '../components/Form.tsx'
import { Icon } from '../components/Icon.tsx'
import { Loading, Problem, useTitle } from '../components/Page.tsx'
import { PhoneField } from './SignIn.tsx'
import { dayCount, ksh, safeNext, showPhone, showTime } from '../format.ts'
import { useSession } from '../session.tsx'
import type { Config, Payment, User } from '../types.ts'

export default function Subscribe() {
  useTitle('Subscribe')
  const { user, config, error, refresh } = useSession()
  const [params] = useSearchParams()
  const next = params.has('next') ? safeNext(params.get('next')) : null
  const [payment, setPayment] = useState<Payment>()
  const [days, setDays] = useState(1)
  const { data: history } = useData<{ items: Payment[] }>(user ? '/api/my/payments' : null)

  if (!config || user === undefined) return error ? <Problem error={error} retry={refresh} /> : <Loading />
  // After a reload, go on waiting for the request already sent instead of inviting a second payment.
  const underway = payment ?? history?.items.find((p) => p.method === 'stk' && p.status === 'pending' && Date.now() - Date.parse(p.createdAt) < 120_000)
  const waiting = history?.items.find((p) => p.method === 'manual' && p.status === 'pending')
  if (underway && underway.status !== 'failed') return <Progress payment={underway} phone={user!.phone} next={next} onChange={setPayment} />

  const here = `/subscribe${next ? `?next=${encodeURIComponent(next)}` : ''}`
  return (
    <div className="wrap narrow">
      <h1>{user?.hasAccess ? 'Your access' : 'Reach every seller'}</h1>
      {user?.hasAccess ? (
        <p className="notice good">You can see every seller’s contacts until <strong>{showTime(user.accessUntil!)}</strong>. Days you buy now are added after that.</p>
      ) : (
        <p>{ksh(config.pricePerDay)} a day shows you the name, phone, WhatsApp and location of every seller on Clear. You deal with them directly.</p>
      )}
      {payment?.status === 'failed' && <p className="form-error" role="alert">{payment.reason} You can try again below.</p>}
      {waiting && <p className="notice">We are checking your code {waiting.code} for {dayCount(waiting.days)}. Your access opens as soon as it is approved, so there is no need to pay again.</p>}
      <Days days={days} onChange={setDays} price={config.pricePerDay} />
      {!user ? (
        <>
          <Link className="button big" to={`/signup?next=${encodeURIComponent(here)}`}>Create an account to pay</Link>
          <p>Already have one? <Link to={`/signin?next=${encodeURIComponent(here)}`}>Sign in</Link></p>
        </>
      ) : (
        <Pay config={config} user={user} days={days} onPaid={setPayment} />
      )}
      <p className="small">It never renews by itself. When your days run out you simply stop seeing contacts until you pay again.</p>
    </div>
  )
}

function Days({ days, onChange, price }: { days: number; onChange: (days: number) => void; price: number }) {
  return (
    <fieldset className="days">
      <legend>How many days?</legend>
      <div className="days-presets">
        {[1, 3, 7, 30].map((n) => <button key={n} type="button" aria-pressed={days === n} onClick={() => onChange(n)}>{dayCount(n)}</button>)}
      </div>
      <div className="stepper">
        <button type="button" aria-label="One day less" disabled={days <= 1} onClick={() => onChange(days - 1)}><Icon name="minus" /></button>
        <p aria-live="polite"><strong>{ksh(days * price)}</strong> for {dayCount(days)}</p>
        <button type="button" aria-label="One day more" disabled={days >= MAX_DAYS} onClick={() => onChange(days + 1)}><Icon name="plus" /></button>
      </div>
    </fieldset>
  )
}

function Pay({ config, user, days, onPaid }: { config: Config; user: User; days: number; onPaid: (payment: Payment) => void }) {
  const [phone, setPhone] = useState(showPhone(user.phone))
  const [code, setCode] = useState('')
  const total = days * config.pricePerDay
  const { payments } = config
  const { busy, error, errorFor, form } = useSubmit(async () => {
    onPaid(
      payments.mode === 'stk'
        ? await api<Payment>('/api/payments', { method: 'POST', body: { days, phone } })
        : await api<Payment>('/api/payments/manual', { method: 'POST', body: { days, code } }),
    )
  })

  if (payments.mode === 'off') {
    return <p className="notice">Payments are not open yet. You can browse and list stock for free in the meantime.</p>
  }
  if (payments.mode === 'stk') {
    return (
      <form {...form}>
        <PhoneField label="M-Pesa number to charge" value={phone} onChange={setPhone} error={errorFor('phone')} hint="We send a request to this phone. You confirm with your M-Pesa PIN there, never here." />
        <FormError error={error} fields={['phone']} />
        <button className="button big" disabled={busy}>{busy ? 'Sending the request' : `Pay ${ksh(total)} with M-Pesa`}</button>
      </form>
    )
  }
  return (
    <form {...form}>
      <ol className="steps">
        <li>On your phone open M-Pesa, then Lipa na M-Pesa, then {payments.kind === 'till' ? 'Buy Goods and Services' : 'Pay Bill'}.</li>
        <li>
          {payments.kind === 'till' ? 'Till number' : 'Business number'} <strong>{payments.number}</strong>
          {payments.account && <>, account <strong>{payments.account}</strong></>}
          {payments.name && <> ({payments.name})</>}
        </li>
        <li>Amount <strong>{ksh(total)}</strong>, then your PIN.</li>
        <li>Copy the code from the M-Pesa message and enter it here.</li>
      </ol>
      <Field label="M-Pesa code" error={errorFor('code')} hint="10 letters and numbers, like TAB1X2Y3Z4.">
        {(props) => <input {...props} autoCapitalize="characters" autoComplete="off" spellCheck={false} value={code} onChange={(e) => setCode(e.target.value)} />}
      </Field>
      <FormError error={error} fields={['code']} />
      <button className="button big" disabled={busy}>{busy ? 'Sending your code' : 'Send code'}</button>
    </form>
  )
}

function Progress({ payment, phone, next, onChange }: { payment: Payment; phone: string; next: string | null; onChange: (payment: Payment) => void }) {
  const { refresh, user } = useSession()
  const [problem, setProblem] = useState<string>()
  const { id, status, method } = payment

  useEffect(() => {
    if (status !== 'pending') return
    let stopped = false
    let timer = 0
    const check = async () => {
      try {
        const latest = await api<Payment>(`/api/payments/${id}`)
        if (stopped) return
        setProblem(undefined)
        if (latest.status !== 'pending') {
          if (latest.status === 'paid') await refresh()
          return onChange(latest)
        }
      } catch (error) {
        if (!stopped) setProblem((error as ApiError).message)
      }
      if (!stopped) timer = window.setTimeout(check, method === 'stk' ? 3000 : 10_000)
    }
    timer = window.setTimeout(check, 2500)
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [id, status, method, refresh, onChange])

  if (status === 'paid') {
    return (
      <div className="wrap narrow result" role="status">
        <span className="tick"><Icon name="check" size={40} /></span>
        <h1>Paid. You’re in.</h1>
        <p>You can see every seller’s contacts until <strong>{user?.accessUntil ? showTime(user.accessUntil) : 'your days run out'}</strong>.</p>
        <Link className="button big" to={next ?? '/'} replace>{next?.startsWith('/p/') ? 'See the seller' : 'Browse stock'}</Link>
      </div>
    )
  }
  return (
    <div className="wrap narrow result" role="status">
      <span className="pulse" aria-hidden="true" />
      {method === 'stk' ? (
        <>
          <h1>Check your phone</h1>
          <p>Enter your M-Pesa PIN to pay {ksh(payment.amount)}. This page opens by itself when the payment arrives.</p>
          <p className="small">Nothing came? It can take a minute. Make sure the phone is on and has signal.</p>
        </>
      ) : (
        <>
          <h1>Checking your code</h1>
          <p>We received {payment.code}. Your access opens as soon as we match it to the payment. You can leave this page.</p>
          <p className="small">Signed in as {showPhone(phone)}.</p>
        </>
      )}
      {problem && <p className="form-error" role="alert">{problem}</p>}
      <p><Link to="/">Keep browsing</Link></p>
    </div>
  )
}
