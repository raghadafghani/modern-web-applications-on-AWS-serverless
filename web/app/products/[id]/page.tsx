// Product detail page: a dynamic Server Component route.
//
// It loads one product from the ShopLite API on the server. The "Buy now" button posts to the
// checkout Server Action, which calls the API's POST /orders.

import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getProduct } from "@/lib/api";
import { formatPrice } from "@/lib/format";
import { AddToCartButton } from "@/app/components/AddToCartButton";

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const product = await getProduct(id);
  if (!product) notFound();

  return (
    <article className="product-detail">
      <div className="product-detail__img">
        {product.imageUrl ? (
          <img src={product.imageUrl} alt={product.name} />
        ) : null}
      </div>
      <div>
        <p className="page-kicker">Product</p>
        <h1>{product.name}</h1>
        <p className="price">{formatPrice(product.priceCents, product.currency)}</p>
        <p className="description">{product.description}</p>
        <p className="stock">{product.stock > 0 ? `${product.stock} in stock` : "Out of stock"}</p>
        <AddToCartButton productId={product.id} />
      </div>
    </article>
  );
}
