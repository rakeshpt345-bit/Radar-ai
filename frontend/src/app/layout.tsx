import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RADAR AI — Market Research & Product Opportunity Intelligence",
  description:
    "Identify city-level product opportunities by analyzing demand, competition, available products, and customer feedback.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased selection:bg-indigo-100 selection:text-indigo-900">
        {children}
      </body>
    </html>
  );
}
