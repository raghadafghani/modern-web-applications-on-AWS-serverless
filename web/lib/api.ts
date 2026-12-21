// ShopLite API client: the boundary between the storefront and the ShopLite API.
//
// Server-side only. Server Components and the checkout Server Action call these functions;
// the browser never talks to the API directly. Because every read goes through fetch(), the
// Next.js data cache sits exactly on this boundary (Module 04).
//
// PRODUCTS_API_URL is the API endpoint URL, or the CloudFront URL after Module 06. Locally it
// defaults to the api/ dev server on port 3001.

const API_URL = process.env.PRODUCTS_API_URL ?? "http://localhost:3001";

export type Product = {
  id: string;
  slug: string;
  name: string;
  description: string;
  priceCents: number;
  currency: string;
  imageUrl: string | null;
  stock: number;
};

export type OrderItem = {
  productId: string;
  name: string;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
};

export type Order = {
  id: string;
  currency: string;
  totalCents: number;
  createdAt: string;
  items: OrderItem[];
};

export async function listProducts(): Promise<Product[]> {
  const res = await fetch(`${API_URL}/products`, {
    next: { tags: ["products"], revalidate: 60 },
  });
  if (!res.ok) throw new Error(`GET /products failed: ${res.status}`);
  const data = (await res.json()) as { products: Product[] };
  return data.products;
}

export async function getProduct(id: string): Promise<Product | null> {
  const res = await fetch(`${API_URL}/products/${encodeURIComponent(id)}`, {
    next: { tags: ["products"], revalidate: 60 },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GET /products/${id} failed: ${res.status}`);
  const data = (await res.json()) as { product: Product };
  return data.product;
}

export type PlaceOrderInput = { items: { productId: string; quantity: number }[] };

// The write goes to the API, which owns validation, pricing, and the transaction.
// Never cached.
export async function placeOrder(input: PlaceOrderInput): Promise<Order> {
  const res = await fetch(`${API_URL}/orders`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
    cache: "no-store",
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? `POST /orders failed: ${res.status}`);
  return (data as { order: Order }).order;
}