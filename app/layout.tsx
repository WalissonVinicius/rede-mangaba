import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Rede de conexões · Mangaba AI",
  description: "Encontre pessoas por nome, área de atuação ou tecnologia e apresente seu trabalho à comunidade Mangaba AI.",
  icons: { icon: "/brand/mangaba-icon.png" },
  robots: { index: false, follow: false }
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="pt-BR"><body>{children}</body></html>;
}

