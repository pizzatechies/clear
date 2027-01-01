import { Link } from 'react-router'
import { photoUrl } from '../api.ts'
import { amount, closing, daysUntil } from '../format.ts'
import type { Card } from '../types.ts'
import { Icon } from './Icon.tsx'
import { PriceTag } from './PriceTag.tsx'

export function ProductCard({ product }: { product: Card }) {
  const soon = daysUntil(product.closesOn) <= 2
  return (
    <li className="card">
      <Link to={`/p/${product.id}`}>
        <div className="card-photo">
          {product.photo ? <img src={photoUrl(product.photo, 'thumb')} alt="" loading="lazy" width="480" height="480" /> : <NoPhoto />}
          <span className="card-off">{product.percentOff}% off</span>
          <PriceTag price={product.price} original={product.originalPrice} />
        </div>
        <h3>{product.title}</h3>
        <p className="card-stock">
          {amount(product.quantity, product.unit)} left, {product.county}
          {product.verified && <span className="card-verified"><Icon name="check" size={15} /> Verified seller</span>}
        </p>
        <p className={soon ? 'card-closing soon' : 'card-closing'}>{closing(product.closesOn)}</p>
      </Link>
    </li>
  )
}

export function NoPhoto() {
  return (
    <div className="no-photo">
      <Icon name="box" size={56} />
      <span>No photo yet</span>
    </div>
  )
}
