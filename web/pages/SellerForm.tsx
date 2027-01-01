import { useState } from 'react'
import { useNavigate } from 'react-router'
import { COUNTIES, SELLER_KINDS, type SellerKind } from '../../shared/catalog.ts'
import { api } from '../api.ts'
import { Field, FormError, Options, useSubmit } from '../components/Form.tsx'
import { SignedIn, useTitle } from '../components/Page.tsx'
import { showPhone } from '../format.ts'
import { useSession } from '../session.tsx'
import type { User } from '../types.ts'
import { PhoneField } from './SignIn.tsx'

export default function SellerForm() {
  useTitle('Seller profile')
  return (
    <SignedIn>
      {() => (
        <div className="wrap narrow">
          <h1>Seller profile</h1>
          <p>Subscribed buyers see this on every one of your listings.</p>
          <SellerFields save="Save profile" then="/sell" />
        </div>
      )}
    </SignedIn>
  )
}

const KIND_NOTES: Record<SellerKind, string> = {
  retailer: 'I run a shop or sell to shoppers',
  wholesaler: 'I supply in bulk',
  individual: 'I am selling my own things',
}

export function SellerFields({ save, then }: { save: string; then: string }) {
  const { user, setUser } = useSession()
  const navigate = useNavigate()
  const old = user!.seller
  const [kind, setKind] = useState<SellerKind | ''>(old?.kind ?? '')
  const [name, setName] = useState(old?.name ?? '')
  const [phone, setPhone] = useState(showPhone(old?.phone ?? user!.phone))
  const [whatsapp, setWhatsapp] = useState(showPhone(old ? (old.whatsapp ?? '') : user!.phone))
  const [county, setCounty] = useState(old?.county ?? '')
  const [area, setArea] = useState(old?.area ?? '')
  const { busy, error, errorFor, form } = useSubmit(async () => {
    const res = await api<{ user: User }>('/api/me/seller', { method: 'PUT', body: { kind, name, phone, whatsapp, county, area } })
    setUser(res.user)
    navigate(then)
  })

  return (
    <form {...form}>
      <fieldset className="kinds" aria-invalid={!!errorFor('kind')} tabIndex={-1}>
        <legend>I am selling as</legend>
        {(Object.keys(SELLER_KINDS) as SellerKind[]).map((key) => (
          <label key={key} className={kind === key ? 'kind on' : 'kind'}>
            <input type="radio" name="kind" checked={kind === key} onChange={() => setKind(key)} />
            <span><strong>{SELLER_KINDS[key]}</strong>{KIND_NOTES[key]}</span>
          </label>
        ))}
        {errorFor('kind') && <p className="field-error">{errorFor('kind')}</p>}
      </fieldset>
      <Field label={kind === 'individual' ? 'Name buyers will see' : 'Shop or business name'} error={errorFor('name')}>
        {(props) => <input {...props} autoComplete="organization" value={name} onChange={(e) => setName(e.target.value)} />}
      </Field>
      <PhoneField label="Phone for calls" value={phone} onChange={setPhone} error={errorFor('phone')} />
      <PhoneField label="WhatsApp (optional)" value={whatsapp} onChange={setWhatsapp} error={errorFor('whatsapp')} />
      <Field label="County" error={errorFor('county')}>
        {(props) => <select {...props} value={county} onChange={(e) => setCounty(e.target.value)}><Options labels={COUNTIES} blank="Choose your county" /></select>}
      </Field>
      <Field label="Where to find you" error={errorFor('area')} hint="Town, street, market or building.">
        {(props) => <input {...props} placeholder="Gikomba, near the fire station" value={area} onChange={(e) => setArea(e.target.value)} />}
      </Field>
      <FormError error={error} fields={['kind', 'name', 'phone', 'whatsapp', 'county', 'area']} />
      <button className="button big" disabled={busy}>{busy ? 'Saving' : save}</button>
    </form>
  )
}
