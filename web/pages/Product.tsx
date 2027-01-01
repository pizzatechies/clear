import { useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { CATEGORIES, CONDITIONS, REPORT_REASONS, SELLER_KINDS } from '../../shared/catalog.ts'
import { api, type ApiError, listingUrl, photoUrl, useData } from '../api.ts'
import { Field, FormError, Options, useSubmit } from '../components/Form.tsx'
import { Icon } from '../components/Icon.tsx'
import { Loading, Problem, useTitle } from '../components/Page.tsx'
import { PriceTag } from '../components/PriceTag.tsx'
import { NoPhoto } from '../components/ProductCard.tsx'
import { Shelf } from '../components/Shelf.tsx'
import { amount, closing, ksh, listed, showPhone } from '../format.ts'
import { useSession } from '../session.tsx'
import type { Product as ProductType } from '../types.ts'

export function Product() {
  const { id } = useParams()
  const { user } = useSession()
  const { data: product, error, reload } = useData<ProductType>(`/api/products/${id}`)
  useTitle(product?.title ?? 'Listing')
  if (error && !product) {
    return (
      <div className="wrap">
        <Problem error={error} retry={reload} />
        <p className="centered"><Link to="/">Browse other stock</Link></p>
      </div>
    )
  }
  if (!product) return <Loading />
  const { price, originalPrice, unit, quantity, minOrder } = product

  return (
    <>
      <article className="wrap product">
        <Gallery photos={product.photos} title={product.title} />
        <div className="product-main">
          {product.mine && (
            <p className="notice">
              {product.status === 'active' ? 'This is your listing, and buyers can see it.' : 'This is your listing. Buyers cannot see it now.'}{' '}
              <Link to={`/sell/edit/${product.id}`}>Edit it</Link>
            </p>
          )}
          {user?.isAdmin && !product.mine && <AdminPanel product={product} onChange={reload} />}
          <h1>{product.title}</h1>
          <p className="listed">{listed(product.listedAt)} in {product.county}</p>
          <PriceTag price={price} original={originalPrice} large />
          <p className="saving">
            For one {unit}. You save {ksh(originalPrice - price)}, {product.percentOff}% off.
          </p>
          <SellerPanel product={product} />
          <dl className="facts">
            <div><dt>In stock</dt><dd>{amount(quantity, unit)}</dd></div>
            <div><dt>Smallest order</dt><dd>{amount(minOrder, unit)}, {ksh(minOrder * price)}</dd></div>
            <div><dt>Condition</dt><dd>{CONDITIONS[product.condition]}</dd></div>
            <div><dt>Clearance ends</dt><dd>{closing(product.closesOn)}</dd></div>
            <div><dt>Category</dt><dd><Link to={`/?category=${product.category}`}>{CATEGORIES[product.category]}</Link></dd></div>
          </dl>
          <p className="description">{product.description}</p>
          <div className="product-actions">
            <ShareButton product={product} />
            {!product.mine && <ReportButton id={product.id} />}
          </div>
        </div>
      </article>
      <div className="wrap">
        <Shelf title={`More in ${CATEGORIES[product.category].toLowerCase()}`} query={`category=${product.category}`} without={product.id} />
      </div>
    </>
  )
}

function Gallery({ photos, title }: { photos: string[]; title: string }) {
  const strip = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState(0)
  if (!photos.length) return <div className="gallery"><NoPhoto /></div>
  const show = (index: number) => strip.current?.scrollTo({ left: index * strip.current.clientWidth, behavior: 'smooth' })
  return (
    <div className="gallery">
      <div className="gallery-strip" ref={strip} tabIndex={0} role="group" aria-label={`Photos of ${title}`} onScroll={(e) => setShown(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
        {photos.map((id, i) => <img key={id} src={photoUrl(id)} alt={`${title}, photo ${i + 1} of ${photos.length}`} loading={i ? 'lazy' : 'eager'} />)}
      </div>
      {photos.length > 1 && (
        <div className="gallery-thumbs">
          {photos.map((id, i) => (
            <button key={id} aria-label={`Photo ${i + 1}`} aria-current={i === shown} onClick={() => show(i)}><img src={photoUrl(id, 'thumb')} alt="" /></button>
          ))}
        </div>
      )}
    </div>
  )
}

function SellerPanel({ product }: { product: ProductType }) {
  const { user, config } = useSession()
  const { seller } = product
  const kind = SELLER_KINDS[seller.kind]
  const badge = seller.verified && <span className="verified"><Icon name="check" size={16} /> Verified</span>

  if (seller.locked) {
    const next = `/subscribe?next=${encodeURIComponent(`/p/${product.id}`)}`
    return (
      <section className="seller locked" aria-label="Seller">
        <h2>{kind} in {seller.county} {badge}</h2>
        <p className="masked" aria-hidden="true"><Icon name="lock" /> 07•• ••• •••</p>
        <p>Subscribe to see who is selling, call or WhatsApp them, and agree the deal yourselves. Nobody takes a cut.</p>
        <Link className="button big" to={user ? next : `/signup?next=${encodeURIComponent(next)}`}>
          See this seller for {ksh(config?.pricePerDay ?? 50)}
        </Link>
        <p className="small">One payment opens every seller on Clear for 24 hours.</p>
      </section>
    )
  }

  const message = `Hello, I saw "${product.title}" on Clear for ${ksh(product.price)} per ${product.unit}. Is it still available? ${listingUrl(product.id)}`
  return (
    <section className="seller" aria-label="Seller">
      <h2>{seller.name} {badge}</h2>
      <p>{kind}. {seller.area}, {seller.county}.</p>
      <div className="contact">
        <a className="button big" href={`tel:+${seller.phone}`}><Icon name="phone" /> Call {showPhone(seller.phone)}</a>
        {seller.whatsapp && (
          <a className="button big whatsapp" href={`https://wa.me/${seller.whatsapp}?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener"><Icon name="chat" /> WhatsApp</a>
        )}
      </div>
      <p className="small">See the stock before you pay. Clear does not handle money between you and the seller.</p>
    </section>
  )
}

function AdminPanel({ product, onChange }: { product: ProductType; onChange: () => void }) {
  const [problem, setProblem] = useState<string>()
  const act = (action: 'remove' | 'restore') =>
    api(`/api/admin/products/${product.id}/${action}`, { method: 'POST' }).then(onChange, (error: ApiError) => setProblem(error.message))
  const down = product.status === 'removed'
  return (
    <div className="notice admin-panel">
      <p>{down ? 'Taken down. Buyers cannot see it.' : 'You are an admin, so you can take this listing down.'}</p>
      {down ? <button className="button" onClick={() => act('restore')}>Put it back</button> : <button className="button danger" onClick={() => act('remove')}>Take down</button>}
      {problem && <p className="field-error" role="alert">{problem}</p>}
    </div>
  )
}

function ShareButton({ product }: { product: ProductType }) {
  const [copied, setCopied] = useState(false)
  const url = listingUrl(product.id)
  async function share() {
    try {
      if (navigator.share) return await navigator.share({ title: product.title, text: `${product.title}, ${ksh(product.price)} on Clear`, url })
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      // Closing the share sheet is not a problem worth reporting.
    }
  }
  return <button className="button quiet" onClick={share}><Icon name="share" /> {copied ? 'Link copied' : 'Share'}</button>
}

function ReportButton({ id }: { id: string }) {
  const { user } = useSession()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [sent, setSent] = useState(false)
  const [reason, setReason] = useState('')
  const [details, setDetails] = useState('')
  const { busy, error, errorFor, form } = useSubmit(async () => {
    await api(`/api/products/${id}/report`, { method: 'POST', body: { reason, details } })
    setSent(true)
  })
  if (sent) return <p role="status">Report sent. We will look at this listing.</p>
  if (!open) {
    return (
      <button className="button quiet" onClick={() => (user ? setOpen(true) : navigate(`/signin?next=${encodeURIComponent(`/p/${id}`)}`))}>
        <Icon name="flag" /> Report
      </button>
    )
  }
  return (
    <form className="report" {...form}>
      <Field label="What is wrong?" error={errorFor('reason')}>
        {(props) => <select {...props} value={reason} onChange={(e) => setReason(e.target.value)}><Options labels={REPORT_REASONS} blank="Choose one" /></select>}
      </Field>
      <Field label="Details (optional)" error={errorFor('details')}>
        {(props) => <textarea {...props} rows={3} maxLength={500} value={details} onChange={(e) => setDetails(e.target.value)} />}
      </Field>
      <FormError error={error} fields={['reason', 'details']} />
      <div className="row">
        <button className="button" disabled={busy}>Send report</button>
        <button type="button" className="button quiet" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  )
}
