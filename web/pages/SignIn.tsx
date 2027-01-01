import { useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { api } from '../api.ts'
import { Field, FormError, useSubmit } from '../components/Form.tsx'
import { useTitle } from '../components/Page.tsx'
import { safeNext, showPhone } from '../format.ts'
import { useSession } from '../session.tsx'
import type { User } from '../types.ts'

function useNext() {
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  return { next, keep: params.has('next') ? `?next=${encodeURIComponent(next)}` : '' }
}

export function SignIn() {
  useTitle('Sign in')
  const { user, setUser } = useSession()
  const navigate = useNavigate()
  const { next, keep } = useNext()
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const { busy, error, errorFor, form } = useSubmit(async () => {
    const res = await api<{ user: User }>('/api/login', { method: 'POST', body: { phone, password } })
    setUser(res.user)
    navigate(next, { replace: true })
  })
  if (user && !busy) return <Navigate to={next} replace />

  return (
    <div className="wrap narrow">
      <h1>Sign in</h1>
      <form {...form}>
        <PhoneField label="Phone number" value={phone} onChange={setPhone} error={errorFor('phone')} />
        <PasswordField label="Password" value={password} onChange={setPassword} error={errorFor('password')} autoComplete="current-password" />
        <FormError error={error} fields={['phone', 'password']} />
        <button className="button big" disabled={busy}>{busy ? 'Signing in' : 'Sign in'}</button>
      </form>
      <p>New to Clear? <Link to={`/signup${keep}`}>Create an account</Link></p>
      <p><Link to="/reset">Forgot your password?</Link></p>
    </div>
  )
}

export function SignUp() {
  useTitle('Create an account')
  const { user, setUser } = useSession()
  const navigate = useNavigate()
  const { next, keep } = useNext()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const { busy, error, errorFor, form } = useSubmit(async () => {
    const res = await api<{ user: User }>('/api/register', { method: 'POST', body: { name, phone, password } })
    setUser(res.user)
    navigate(next, { replace: true })
  })
  if (user && !busy) return <Navigate to={next} replace />

  return (
    <div className="wrap narrow">
      <h1>Create an account</h1>
      <p>One free account lets you buy and sell.</p>
      <form {...form}>
        <Field label="Your name" error={errorFor('name')}>
          {(props) => <input {...props} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <PhoneField label="Phone number" value={phone} onChange={setPhone} error={errorFor('phone')} hint="You sign in with this number." />
        <PasswordField label="Password" value={password} onChange={setPassword} error={errorFor('password')} autoComplete="new-password" hint="At least 8 characters." />
        <FormError error={error} fields={['name', 'phone', 'password']} />
        <button className="button big" disabled={busy}>{busy ? 'Creating your account' : 'Create account'}</button>
        <p className="small">By creating an account you agree to the <Link to="/terms">terms</Link> and <Link to="/privacy">privacy policy</Link>.</p>
      </form>
      <p>Already have an account? <Link to={`/signin${keep}`}>Sign in</Link></p>
    </div>
  )
}

export function Reset() {
  useTitle('Reset your password')
  const { config, setUser } = useSession()
  const navigate = useNavigate()
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const { busy, error, errorFor, form } = useSubmit(async () => {
    const res = await api<{ user: User }>('/api/password-reset', { method: 'POST', body: { phone, code, password } })
    setUser(res.user)
    navigate('/', { replace: true })
  })
  return (
    <div className="wrap narrow">
      <h1>Reset your password</h1>
      <p>
        {config?.supportPhone ? (
          <>Ask for a reset code on WhatsApp at <a href={`https://wa.me/${config.supportPhone}?text=${encodeURIComponent('Hello, I need a password reset code for Clear. My number is ')}`}>{showPhone(config.supportPhone)}</a>, from the number you signed up with.</>
        ) : (
          'Ask Clear support for a reset code.'
        )}{' '}
        It works once, for one hour.
      </p>
      <form {...form}>
        <PhoneField label="Phone number" value={phone} onChange={setPhone} error={errorFor('phone')} />
        <Field label="Reset code" error={errorFor('code')}>
          {(props) => <input {...props} autoComplete="one-time-code" autoCapitalize="characters" value={code} onChange={(e) => setCode(e.target.value)} />}
        </Field>
        <PasswordField label="New password" value={password} onChange={setPassword} error={errorFor('password')} autoComplete="new-password" hint="At least 8 characters." />
        <FormError error={error} fields={['phone', 'code', 'password']} />
        <button className="button big" disabled={busy}>Save new password</button>
      </form>
      <p><Link to="/signin">Back to sign in</Link></p>
    </div>
  )
}

type InputProps = { label: string; value: string; onChange: (value: string) => void; error?: string; hint?: string }

export function PhoneField({ label, value, onChange, error, hint }: InputProps) {
  return (
    <Field label={label} error={error} hint={hint}>
      {(props) => <input {...props} type="tel" autoComplete="tel" placeholder="0712 345 678" value={value} onChange={(e) => onChange(e.target.value)} />}
    </Field>
  )
}

export function PasswordField({ label, value, onChange, error, hint, autoComplete }: InputProps & { autoComplete: string }) {
  const [visible, setVisible] = useState(false)
  return (
    <Field label={label} error={error} hint={hint}>
      {(props) => (
        <div className="password">
          <input {...props} type={visible ? 'text' : 'password'} autoComplete={autoComplete} value={value} onChange={(e) => onChange(e.target.value)} />
          <button type="button" className="link" onClick={() => setVisible(!visible)}>{visible ? 'Hide' : 'Show'}</button>
        </div>
      )}
    </Field>
  )
}
