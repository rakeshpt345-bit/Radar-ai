import type { Metadata } from "next";
import { Caveat, Inter, Inter_Tight } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

const interTight = Inter_Tight({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-inter-tight",
  display: "swap",
});

const caveat = Caveat({
  subsets: ["latin"],
  weight: ["600"],
  variable: "--font-caveat",
  display: "swap",
});

export const metadata: Metadata = {
  title: "RADAR AI — Hyperlocal Market & Product Opportunity Intelligence",
  description:
    "Identify city-level product opportunities by analyzing demand, competition, quick-commerce catalogs, satellite locations, and customer reviews.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${interTight.variable} ${caveat.variable}`}
    >
      <body className="min-h-screen bg-[#F5F8EF] font-sans text-[#101410] antialiased selection:bg-[#DAE7C7] selection:text-[#08482D]">
        {children}
      </body>
    </html>
  );
}
