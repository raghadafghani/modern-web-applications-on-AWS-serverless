"use client";

// "Buy now" on the product page: a one-item order through the same checkout Server Action.

import { useActionState } from "react";
import { checkout, type CheckoutState } from "@/app/checkout/actions";

const initial: CheckoutState = { ok: false };

export function AddToCartButton({ productId }: { productId: string }) {
  const [state, formAction, pending] = useActionState(checkout, initial);

  return (
    <form action={formAction} className="buy-form">
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="quantity" value={1} />
      <button type="submit" disabled={pending}>
        {pending ? "Placing order..." : "Buy now"}
      </button>
      {state.ok && <p className="ok">Order {state.orderId} placed.</p>}
      {state.error && <p className="err">{state.error}</p>}
    </form>
  );
}
