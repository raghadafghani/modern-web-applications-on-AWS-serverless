// Presentational product card - a Server Component (no interactivity, renders on the server).
import type { Product } from "@/lib/api";

export function ProductCard({
  product,
  priceLabel,
}: {
  product: Product;
  priceLabel: string;
}) {
  return (
    <div className="product-card">
      <div className="product-card__img">
        {product.imageUrl ? (
          <img src={product.imageUrl} alt={product.name} />
        ) : null}
      </div>
      <div className="product-card__body">
        <h2 className="product-card__name">{product.name}</h2>
        <p className="product-card__price">{priceLabel}</p>
      </div>
    </div>
  );
}
