// "Recommended for you": a deliberately slow Server Component.
//
// The delay stands in for a slower downstream call, such as a recommendations service.
// page.tsx wraps this component in <Suspense>, so the rest of the page does not wait for it.

import Link from "next/link";
import { listProducts } from "@/lib/api";
import { formatPrice } from "@/lib/format";

const DELAY_MS = 1500;

export async function Recommended() {
  await new Promise((resolve) => setTimeout(resolve, DELAY_MS));
  const products = await listProducts();
  const picks = [...products].sort((a, b) => b.priceCents - a.priceCents).slice(0, 3);

  return (
    <section className="recommended">
      <h2>Recommended for you</h2>
      <ul>
        {picks.map((p) => (
          <li key={p.id}>
            <Link href={`/products/${p.id}`}>{p.name}</Link>
            <span>{formatPrice(p.priceCents, p.currency)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function RecommendedSkeleton() {
  return (
    <section className="recommended recommended--loading" aria-busy="true">
      <h2>Recommended for you</h2>
      <p className="lede">Loading recommendations...</p>
    </section>
  );
}
