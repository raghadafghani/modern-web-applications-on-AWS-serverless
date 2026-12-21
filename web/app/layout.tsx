import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "ShopLite",
  description: "ShopLite, the SVS402 workshop store.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="site-header">
          <Link href="/" className="brand">
            ShopLite
          </Link>
          <nav>
            <Link href="/">Catalog</Link>
            <Link href="/checkout">Checkout</Link>
            <Link href="/orders">Orders</Link>
          </nav>
        </header>
        <main className="site-main">{children}</main>
        <footer className="site-footer">ShopLite - SVS402 workshop</footer>
      </body>
    </html>
  );
}
