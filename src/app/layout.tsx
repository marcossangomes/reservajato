import type { Metadata, Viewport } from "next";
import { Manrope } from "next/font/google";
import "./globals.css";

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    template: "%s · Lavajato.app",
    default: "Lavajato.app — agenda online para lava-jatos",
  },
  description:
    "Seu lava-jato com link de reserva próprio: o cliente escolhe serviço e horário pelo celular, sem instalar nada, e você acompanha a agenda do dia.",
  openGraph: {
    images: [{ url: "/brand/og-image.png", width: 1200, height: 630 }],
  },
};

export const viewport: Viewport = {
  themeColor: "#1a5fe5",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${manrope.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
