import { connection } from "next/server";
import { desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { orders, orderItems, products } from "@/db/schema";
import { formatPrice } from "@/lib/format";

export default async function OrdersPage() {
  await connection();

  const db = getDb();

  const recentOrders = await db
    .select()
    .from(orders)
    .orderBy(desc(orders.createdAt))
    .limit(10);

  if (recentOrders.length === 0) {
    return (
      <section>
        <p className="page-kicker">Orders</p>
        <h1>Recent orders</h1>
        <p>No orders yet.</p>
      </section>
    );
  }

  const orderIds = recentOrders.map((o) => o.id);

  const allLines = await db
    .select({
      orderId: orderItems.orderId,
      productName: products.name,
      quantity: orderItems.quantity,
      unitPriceCents: orderItems.unitPriceCents,
      lineTotalCents: orderItems.lineTotalCents,
    })
    .from(orderItems)
    .innerJoin(products, eq(orderItems.productId, products.id))
    .where(inArray(orderItems.orderId, orderIds))
    .orderBy(products.name);

  const linesByOrder = new Map<string, typeof allLines>();
  for (const line of allLines) {
    const bucket = linesByOrder.get(line.orderId) ?? [];
    bucket.push(line);
    linesByOrder.set(line.orderId, bucket);
  }

  return (
    <section>
      <p className="page-kicker">Orders</p>
      <h1>Recent orders</h1>
      <ul className="order-list">
        {recentOrders.map((order) => {
          const items = linesByOrder.get(order.id) ?? [];
          return (
            <li key={order.id} className="order-card">
              <div className="order-card__header">
                <span className="order-card__id">
                  {order.id.slice(0, 8)}&hellip;
                </span>
                <span className="order-card__date">
                  {new Date(order.createdAt).toLocaleString("en-US", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </span>
                <span className="order-card__total">
                  {formatPrice(order.totalCents, order.currency)}
                </span>
              </div>
              <ul className="order-card__items">
                {items.map((line, i) => (
                  <li key={i} className="order-card__line">
                    <span className="order-card__line-name">{line.productName}</span>
                    <span className="order-card__line-qty">&times;{line.quantity}</span>
                    <span className="order-card__line-price">
                      {formatPrice(line.lineTotalCents, order.currency)}
                    </span>
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
