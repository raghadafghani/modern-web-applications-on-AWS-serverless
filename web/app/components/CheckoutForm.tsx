"use client";

// Client Component for the checkout form. useActionState tracks pending, success, and error
// while the Server Action runs on the server.

import { useActionState } from "react";
import { checkout, type CheckoutState } from "@/app/checkout/actions";
import { formatPrice } from "@/lib/format";

const initial: CheckoutState = { ok: false };

export function CheckoutForm({ options }: { options: { id: string; label: string }[] }) {
  const [state, formAction, pending] = useActionState(checkout, initial);

  return (
    <form action={formAction} className="checkout-form">
      <label>
        Product
        <select name="productId" defaultValue={options[0]?.id}>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Quantity
        <input type="number" name="quantity" min={1} max={10} defaultValue={1} />
      </label>
      <button type="submit" disabled={pending}>
        {pending ? "Placing order..." : "Place order"}
      </button>
      {state.ok && (
        <p className="ok">
          Order {state.orderId} placed. Total {formatPrice(state.totalCents ?? 0)}.
        </p>
      )}
      {state.error && <p className="err">{state.error}</p>}
    </form>
  );
}
