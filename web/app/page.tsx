// Product listing page: a Server Component, rendered on the server for every request.
//
// The catalog arrives in the first HTML chunk (view the page source to see it). The
// "Recommended for you" section is slower, so it sits behind a Suspense boundary: the server
// sends a skeleton first and streams the real section into the same response when it is ready.

import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { listProducts } from "@/lib/api";
import { formatPrice } from "@/lib/format";
import { ProductCard } from "./components/ProductCard";
import { Recommended, RecommendedSkeleton } from "./components/Recommended";

export default async function HomePage() {
  // Render on every request.
  await connection();

  // TODO(module-03): load the products with listProducts() and render the grid,
  // then add <Recommended /> inside <Suspense fallback={<RecommendedSkeleton />}>.
  const products = await listProducts();

  return (
    <section>
      <p className="page-kicker">Catalog</p>
      <h1>ShopLite catalog</h1>
      <p className="lede">{products.length} products for a quieter, better desk.</p>
      <ul className="product-grid">
        {products.map((product) => (
          <li key={product.id}>
            <Link href={`/products/${product.id}`}>
              <ProductCard
                product={product}
                priceLabel={formatPrice(product.priceCents, product.currency)}
              />
            </Link>
          </li>
        ))}
      </ul>

      <Suspense fallback={<RecommendedSkeleton />}>
        <Recommended />
      </Suspense>
    </section>
  );}
