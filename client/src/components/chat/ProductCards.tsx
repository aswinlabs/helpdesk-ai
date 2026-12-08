import type { Product } from '../../api'
import { PillButton } from '../ui'

export function CategoryChoices({ categories, disabled, onPick }: {
  categories: string[]
  disabled: boolean
  onPick: (category: string) => void
}) {
  return (
    <ul className="flex flex-wrap gap-2">
      {categories.map((category) => (
        <li key={category}>
          <PillButton variant="glass" className="px-5!" disabled={disabled} onClick={() => onPick(category)}>
            {category}
          </PillButton>
        </li>
      ))}
    </ul>
  )
}

export function ProductCards({ products, disabled, onAsk }: {
  products: Product[]
  disabled: boolean
  onAsk: (product: Product) => void
}) {
  return (
    <ul className="w-full divide-y divide-slate-200 rounded-3xl bg-white px-4 text-sm text-surface-ink [overflow-wrap:anywhere]">
      {products.map((product) => (
        <li key={product.sku} className="py-4">
          <div className="flex justify-between gap-3 text-[0.9375rem] font-semibold">
            <h3>{product.name}</h3>
            <p className="shrink-0 text-right">{product.price}</p>
          </div>
          <p className="mt-0.5 text-muted">
            {product.colors.join(', ')} · {product.detail}
          </p>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted">SKU {product.sku}</p>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onAsk(product)}
              aria-label={`Ask about ${product.name}`}
              className="min-h-11 rounded-full bg-user px-5 font-semibold text-surface-ink enabled:cursor-pointer enabled:hover:brightness-95 motion-safe:transition motion-safe:enabled:active:scale-95 disabled:opacity-60"
            >
              Ask about this product
            </button>
          </div>
        </li>
      ))}
    </ul>
  )
}
