import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { SELLER_KINDS } from '../../shared/catalog.ts'
import { api, type ApiError, forgetToken, useData } from '../api.ts'
import { FormError, useSubmit } from '../components/Form.tsx'
import { SignedIn, useTitle } from '../components/Page.tsx'
import { dayCount, ksh, showPhone, showTime } from '../format.ts'
import { useSession } from '../session.tsx'
import type { Payment, User } from '../types.ts'
import { PasswordField } from './SignIn.tsx'

export default function Account() {
  useTitle('Your account')
  return <SignedIn>{(user) => <Details user={user} />}</SignedIn>
}

function Details({ user }: { user: User }) {
  const { signOut } = useSession()
  const [problem, setProblem] = useState<string>()
  return (
    <div className="wrap narrow account">
      <h1>{user.name}</h1>
      <p>{showPhone(user.phone)}</p>

      <section>
        <h2>Buying</h2>
        {user.hasAccess ? (
          <p>You can see every seller’s contacts until <strong>{showTime(user.accessUntil!)}</strong>.</p>
        ) : (
          <p>{user.accessUntil ? `Your access ended ${showTime(user.accessUntil)}.` : 'You have not subscribed yet.'}</p>
        )}
        <Link className="button" to="/subscribe">{user.hasAccess ? 'Add days' : 'Subscribe'}</Link>
        <Payments />
      </section>

      <section>
        <h2>Selling</h2>
        {user.seller ? (
          <p>{user.seller.name}, {SELLER_KINDS[user.seller.kind].toLowerCase()} in {user.seller.county}. <Link to="/sell/profile">Edit profile</Link></p>
        ) : (
          <p>List your stock for free as a retailer, wholesaler or individual.</p>
        )}
        <Link className="button" to="/sell">{user.seller ? 'My stock' : 'Start selling'}</Link>
      </section>

      <section>
        <h2>Security</h2>
        <ChangePassword />
        {problem && <p className="form-error" role="alert">{problem}</p>}
        <button className="button quiet" onClick={() => signOut().catch((error: ApiError) => setProblem(error.message))}>Sign out</button>
        {!user.isAdmin && <DeleteAccount />}
      </section>
    </div>
  )
}

const OUTCOME = { pending: 'Waiting', paid: 'Paid', failed: 'Not paid' }

function Payments() {
  const { data } = useData<{ items: Payment[] }>('/api/my/payments')
  if (!data?.items.length) return null
  return (
    <details>
      <summary>Payments</summary>
      <ul className="payments">
        {data.items.map((p) => (
          <li key={p.id}>
            <span>{showTime(p.createdAt)}</span>
            <span>{ksh(p.amount)} for {dayCount(p.days)}</span>
            <strong className={p.status}>{OUTCOME[p.status]}</strong>
            {(p.code || p.reason) && <span className="small">{p.code ?? p.reason}</span>}
          </li>
        ))}
      </ul>
    </details>
  )
}

function ChangePassword() {
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const [saved, setSaved] = useState(false)
  const { busy, error, errorFor, form } = useSubmit(async () => {
    setSaved(false)
    await api('/api/me/password', { method: 'POST', body: { current, password } })
    setCurrent('')
    setPassword('')
    setSaved(true)
  })
  return (
    <details>
      <summary>Change password</summary>
      <form {...form}>
        <PasswordField label="Current password" value={current} onChange={setCurrent} error={errorFor('current')} autoComplete="current-password" />
        <PasswordField label="New password" value={password} onChange={setPassword} error={errorFor('password')} autoComplete="new-password" hint="At least 8 characters. Other devices are signed out." />
        <FormError error={error} fields={['current', 'password']} />
        {saved && <p className="notice good" role="status">Password changed.</p>}
        <button className="button" disabled={busy}>Save new password</button>
      </form>
    </details>
  )
}

function DeleteAccount() {
  const { setUser } = useSession()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const { busy, error, errorFor, form } = useSubmit(async () => {
    await api('/api/me', { method: 'DELETE', body: { password } })
    forgetToken()
    navigate('/', { replace: true })
    setUser(null)
  })
  return (
    <details>
      <summary>Delete account</summary>
      <form {...form}>
        <p>This removes your account, listings, photos and any days you have left. It cannot be undone.</p>
        <PasswordField label="Password" value={password} onChange={setPassword} error={errorFor('password')} autoComplete="current-password" />
        <FormError error={error} fields={['password']} />
        <button className="button danger" disabled={busy}>Delete my account</button>
      </form>
    </details>
  )
}
