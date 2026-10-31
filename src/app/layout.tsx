import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Gurkaran",
  description:
    "Portfolio of Gurkaran — AI, automation, games, web, design and 3D.",
  metadataBase: new URL("https://gurkaran.netlify.app"),
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
