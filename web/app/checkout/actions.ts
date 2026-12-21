"use server";

// Checkout Server Action. It stays thin on purpose:
//   1. read the form,
//   2. call the API's POST /orders (the API prices the items and runs the transaction),
//   3. expire the cached catalog reads, because the order changed the stock.
// No pricing and no SQL here.

import { updateTag } from "next/cache";
import { placeOrder } from "@/lib/api";

export type CheckoutState = { ok: boolean; orderId?: string; totalCents?: number; error?: string };

export async function checkout(_prev: CheckoutState, formData: FormData): Promise<CheckoutState> {
  const productId = String(formData.get("productId") ?? "");
  const quantity = Number(formData.get("quantity") ?? 1);
  if (!productId) return { ok: false, error: "Choose a product." };

  try {
    const order = await placeOrder({ items: [{ productId, quantity }] });
    // Expire every fetch tagged "products" now. updateTag works only in a Server Action, and the
    // next render waits for fresh data, so you see your own order's stock change right away.
    updateTag("products");
    return { ok: true, orderId: order.id, totalCents: order.totalCents };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Order failed." };
  }
}