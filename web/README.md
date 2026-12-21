# ShopLite storefront (web/)

Next.js 16 App Router. Every data page is a Server Component rendered per request. The file
`../CHECKPOINT` says which module this copy of the code matches.

| Concern | Where |
|---|---|
| Catalog reads | `lib/api.ts`: you implement `listProducts()` and `getProduct()` in Module 03 |
| Slow section | Module 03 adds `app/components/Recommended.tsx` behind `<Suspense>` |
| Caching and checkout | Module 04 tags the reads `products` and builds the checkout Server Action |
| Order history | Module 05 adds `app/orders/page.tsx`, reading Aurora DSQL with Drizzle |

## Local development

```bash
npm install
PRODUCTS_API_URL=http://localhost:3001 npm run dev
```

`PRODUCTS_API_URL` defaults to `http://localhost:3001`, the API dev server.
