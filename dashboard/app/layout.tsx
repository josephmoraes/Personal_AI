import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3200"),
  title: "Astra — Sua central pessoal",
  description: "Assistente pessoal para organizar tarefas, agenda, notas e automações.",
  openGraph: {
    title: "Astra",
    description: "Sua central pessoal inteligente",
    images: [{ url: "/astra-og.png", width: 1200, height: 630, alt: "Astra — Sua central pessoal inteligente" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Astra",
    description: "Sua central pessoal inteligente",
    images: ["/astra-og.png"],
  },
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
