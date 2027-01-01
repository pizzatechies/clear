import { type ChangeEvent, type Dispatch, type SetStateAction, useEffect, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router'
import { CATEGORIES, CONDITIONS, MAX_PHOTOS, percentOff } from '../../shared/catalog.ts'
import { api, type ApiError, IS_APP, photoUrl, useData } from '../api.ts'
import { Field, FormError, Options, useSubmit } from '../components/Form.tsx'
import { Icon } from '../components/Icon.tsx'
import { Loading, Problem, SignedIn, useTitle } from '../components/Page.tsx'
import { PriceTag } from '../components/PriceTag.tsx'
import { dayFromNow, daysUntil, ksh } from '../format.ts'
import { shrinkPhoto } from '../shrink.ts'
import type { Product } from '../types.ts'

type Draft = {
  title: string
  description: string
  category: string
  condition: string
  originalPrice: string
  price: string
  unit: string
  quantity: string
  minOrder: string
  closesOn: string
  photos: string[]
}
const blank = (): Draft => ({
  title: '', description: '', category: '', condition: 'new', originalPrice: '', price: '', unit: 'piece', quantity: '', minOrder: '1',
  closesOn: dayFromNow(14), photos: [],
})

const SAVED = 'clear-draft'

/** Opening the camera can make a small phone close the app, so an unfinished listing is kept. */
function savedDraft(userId: string): Draft {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVED) ?? '') as { userId: string; at: number; draft: Draft }
    // The server clears out photos that were never listed after a day.
    if (saved.userId === userId && Date.now() - saved.at < 20 * 3_600_000) return { ...blank(), ...saved.draft }
  } catch {
    // Nothing saved.
  }
  return blank()
}

export default function ProductForm() {
  const { id } = useParams()
  useTitle(id ? 'Edit listing' : 'Add a product')
  return (
    <SignedIn>
      {(user) => {
        if (!user.seller) return <Navigate to="/sell" replace />
        return id ? <Edit key={id} id={id} /> : <ProductFields key="new" userId={user.id} initial={savedDraft(user.id)} />
      }}
    </SignedIn>
  )
}

function Edit({ id }: { id: string }) {
  const { data, error, reload } = useData<Product>(`/api/products/${id}`)
  if (error && !data) return <Problem error={error} retry={reload} />
  if (!data) return <Loading />
  if (!data.mine) return <Navigate to={`/p/${id}`} replace />
  const initial: Draft = {
    title: data.title, description: data.description, category: data.category, condition: data.condition, originalPrice: String(data.originalPrice),
    price: String(data.price), unit: data.unit, quantity: String(data.quantity), minOrder: String(data.minOrder),
    closesOn: daysUntil(data.closesOn) < 0 ? dayFromNow(14) : data.closesOn, photos: data.photos,
  }
  return <ProductFields id={id} initial={initial} relist={data.status === 'sold'} />
}

const number = (text: string) => (text.replace(/[\s,]/g, '') === '' ? null : Number(text.replace(/[\s,]/g, '')))

type Text = Exclude<keyof Draft, 'photos'>

function ProductFields({ id, userId, initial, relist }: { id?: string; userId?: string; initial: Draft; relist?: boolean }) {
  const navigate = useNavigate()
  const [draft, setDraft] = useState(initial)
  const [uploading, setUploading] = useState(0)
  const set = (name: Text) => (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { value } = event.target
    setDraft((old) => ({ ...old, [name]: value }))
  }

  useEffect(() => {
    if (userId) localStorage.setItem(SAVED, JSON.stringify({ userId, at: Date.now(), draft }))
  }, [userId, draft])

  const { busy, error, errorFor, form } = useSubmit(async () => {
    const body = { ...draft, originalPrice: number(draft.originalPrice), price: number(draft.price), quantity: number(draft.quantity), minOrder: number(draft.minOrder) }
    const res = await api<{ id: string }>(id ? `/api/products/${id}` : '/api/products', { method: id ? 'PUT' : 'POST', body })
    if (relist) await api(`/api/products/${id}/status`, { method: 'POST', body: { status: 'active' } })
    if (userId) localStorage.removeItem(SAVED)
    navigate(`/p/${res.id}`, { replace: true })
  })

  const was = number(draft.originalPrice) ?? 0
  const now = number(draft.price) ?? 0
  const unit = draft.unit.trim() || 'piece'

  return (
    <div className="wrap narrow">
      <h1>{id ? 'Edit listing' : 'Add a product'}</h1>
      <form {...form}>
        <Photos photos={draft.photos} setDraft={setDraft} setUploading={setUploading} uploading={uploading} error={errorFor('photos')} />
        <Field label="Product name" error={errorFor('title')}>
          {(props) => <input {...props} placeholder="Ladies leather handbags" value={draft.title} onChange={set('title')} maxLength={90} />}
        </Field>
        <Field label="Description" error={errorFor('description')} hint="Brand, sizes, colours, expiry date, any faults. Your phone number is added for you.">
          {(props) => <textarea {...props} rows={4} value={draft.description} onChange={set('description')} maxLength={2000} />}
        </Field>
        <div className="pair">
          <Field label="Category" error={errorFor('category')}>
            {(props) => <select {...props} value={draft.category} onChange={set('category')}><Options labels={CATEGORIES} blank="Choose one" /></select>}
          </Field>
          <Field label="Condition" error={errorFor('condition')}>
            {(props) => <select {...props} value={draft.condition} onChange={set('condition')}><Options labels={CONDITIONS} /></select>}
          </Field>
        </div>
        <div className="pair">
          <Field label="Sold by the" error={errorFor('unit')} hint="Piece, pair, carton, kg.">
            {(props) => <input {...props} list="units" value={draft.unit} onChange={set('unit')} maxLength={20} autoCapitalize="none" />}
          </Field>
          <Field label="How many you have" error={errorFor('quantity')}>
            {(props) => <input {...props} inputMode="numeric" value={draft.quantity} onChange={set('quantity')} />}
          </Field>
          <datalist id="units">{['piece', 'pair', 'packet', 'carton', 'box', 'bale', 'bag', 'dozen', 'set', 'kg', 'litre', 'metre', 'roll'].map((u) => <option key={u} value={u} />)}</datalist>
        </div>
        <div className="pair">
          <Field label={`Normal price per ${unit} (KSh)`} error={errorFor('originalPrice')}>
            {(props) => <input {...props} inputMode="numeric" value={draft.originalPrice} onChange={set('originalPrice')} />}
          </Field>
          <Field label={`Clearance price per ${unit} (KSh)`} error={errorFor('price')}>
            {(props) => <input {...props} inputMode="numeric" value={draft.price} onChange={set('price')} />}
          </Field>
        </div>
        {was > 0 && now > 0 && now < was && (
          <div className="preview">
            <PriceTag price={now} original={was} />
            <p>Buyers save {ksh(was - now)}, {percentOff(was, now)}% off.</p>
          </div>
        )}
        <div className="pair">
          <Field label="Smallest order" error={errorFor('minOrder')} hint="1 if people can buy just one.">
            {(props) => <input {...props} inputMode="numeric" value={draft.minOrder} onChange={set('minOrder')} />}
          </Field>
          <Field label="Clearance ends on" error={errorFor('closesOn')} hint="The listing comes down after this day.">
            {(props) => <input {...props} type="date" min={dayFromNow(0)} max={dayFromNow(365)} value={draft.closesOn} onChange={set('closesOn')} />}
          </Field>
        </div>
        <FormError error={error} fields={['photos', 'title', 'description', 'category', 'condition', 'unit', 'quantity', 'originalPrice', 'price', 'minOrder', 'closesOn']} />
        <button className="button big" disabled={busy || uploading > 0}>
          {uploading > 0 ? 'Waiting for photos' : busy ? 'Saving' : id ? (relist ? 'Save and list again' : 'Save changes') : 'List it free'}
        </button>
      </form>
    </div>
  )
}

type PhotosProps = { photos: string[]; setDraft: Dispatch<SetStateAction<Draft>>; uploading: number; setUploading: Dispatch<SetStateAction<number>>; error?: string }

function Photos({ photos, setDraft, uploading, setUploading, error }: PhotosProps) {
  const [problem, setProblem] = useState<string>()
  const room = MAX_PHOTOS - photos.length - uploading
  const change = (next: (photos: string[]) => string[]) => setDraft((old) => ({ ...old, photos: next(old.photos) }))

  async function add(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])]
    event.target.value = ''
    setProblem(files.length > room ? `Only ${MAX_PHOTOS} photos fit, so the rest were left out.` : undefined)
    const chosen = files.slice(0, room)
    setUploading((n) => n + chosen.length)
    // One after another: a phone runs out of memory opening six photos at once.
    for (const file of chosen) {
      try {
        const { id } = await api<{ id: string }>('/api/photos', { method: 'POST', body: await shrinkPhoto(file) })
        change((old) => [...old, id])
      } catch (failure) {
        setProblem((failure as ApiError).message)
      }
      setUploading((n) => n - 1)
    }
  }

  return (
    <fieldset className="photos" aria-invalid={!!error} tabIndex={-1}>
      <legend>Photos</legend>
      <div className="photo-tiles">
        {photos.map((id, i) => (
          <div key={id} className="photo-tile">
            <img src={photoUrl(id, 'thumb')} alt={`Photo ${i + 1}`} />
            <button type="button" className="photo-remove" aria-label={`Remove photo ${i + 1}`} onClick={() => change((old) => old.filter((p) => p !== id))}><Icon name="close" size={16} /></button>
            {i === 0 ? <span className="photo-main">Main photo</span> : <button type="button" className="photo-main" onClick={() => change((old) => [id, ...old.filter((p) => p !== id)])}>Make main</button>}
          </div>
        ))}
        {Array.from({ length: uploading }, (_, i) => <div key={i} className="photo-tile sending" role="status">Sending</div>)}
        {room > 0 && (
          <>
            {/* A browser offers the camera by itself. Inside the Android app it has to be asked for. */}
            {IS_APP && (
              <label className="photo-add">
                <Icon name="camera" size={28} />
                <span>Take a photo</span>
                <input type="file" accept="image/*" capture="environment" onChange={add} />
              </label>
            )}
            <label className="photo-add">
              <Icon name={IS_APP ? 'plus' : 'camera'} size={28} />
              <span>{IS_APP ? 'Choose photos' : photos.length ? 'Add more' : 'Add photos'}</span>
              <input type="file" accept="image/*" multiple onChange={add} />
            </label>
          </>
        )}
      </div>
      {error || problem ? <p className="field-error" role="alert">{error ?? problem}</p> : <p className="field-hint">Up to {MAX_PHOTOS}. Sharp photos in daylight sell fastest.</p>}
    </fieldset>
  )
}
