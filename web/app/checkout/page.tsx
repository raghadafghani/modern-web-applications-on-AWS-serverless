// Checkout page. A one-line cart keeps the write path easy to follow:
// form -> Server Action -> API POST /orders -> one database transaction.

import { connection } from "next/server";
import { listProducts } from "@/lib/api";
import { formatPrice } from "@/lib/format";
import { CheckoutForm } from "@/app/components/CheckoutForm";

export default async function CheckoutPage() {
  await connection();
  const products = await listProducts();
  const options = products.map((p) => ({
    id: p.id,
    label: `${p.name} - ${formatPrice(p.priceCents, p.currency)} (${p.stock} in stock)`,
  }));

  return (
    <section>
      <h1>Checkout</h1>
      <p className="lede">
        The Server Action calls the API&apos;s <code>POST /orders</code>, which prices the order
        and writes it in one transaction.
      </p>
      <CheckoutForm options={options} />
    </section>
  );
}
