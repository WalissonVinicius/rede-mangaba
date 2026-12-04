import type { Metadata } from "next";
import "./globals.css";
import "./loading-states.css";
import "./showcase.css";
import "./home-motion.css";
import "./navigation.css";
import { SiteFooter, SiteHeader } from "./site-frame";
import { SiteArrival } from "./site-arrival";

export const viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export const metadata: Metadata = {
  title: "Rede de conexões · Mangaba AI",
  description: "Encontre pessoas por nome, área de atuação ou tecnologia e apresente seu trabalho à comunidade Mangaba AI.",
  icons: { icon: "/brand/mangaba-icon.png" },
  robots: { index: false, follow: false }
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="pt-BR"><body>
    <SiteArrival />
    <div id="site-content"><SiteHeader />{children}<SiteFooter /></div>
  </body></html>;
}

