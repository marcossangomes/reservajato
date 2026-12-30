import type { Metadata, Viewport } from "next";
import { Manrope } from "next/font/google";
import { SITE_NAME, SITE_URL } from "./site";
import "./globals.css";

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    template: "%s · Reservajato",
    default: "Reservajato — agenda online para lava-jatos",
  },
  description:
    "Seu lava-jato com link de reserva próprio: o cliente escolhe serviço e horário pelo celular, sem instalar nada, e você acompanha a agenda do dia.",
  openGraph: {
    type: "website",
    locale: "pt_BR",
    siteName: SITE_NAME,
    images: [
      {
        url: "/brand/og-image.png",
        width: 1200,
        height: 630,
        alt: "Reservajato — agenda online para lava-jatos",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
  },
  icons: { apple: "/brand/pwa/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Reservajato", statusBarStyle: "default" },
  // Next only emits mobile-web-app-capable from appleWebApp.capable; iOS still reads the apple- tag.
  other: { "apple-mobile-web-app-capable": "yes" },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${manrope.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
