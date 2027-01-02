import type { Metadata, Viewport } from "next";
import { sessionScript } from "@/lib/session";
import { themeScript } from "@/lib/theme";
import { Providers } from "./providers";
import "./fonts.css";
import "./globals.css";

const description = "Notebooks, tasks and a calendar in one quiet place, on a server you own.";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL || "http://localhost:3000"),
  title: { default: "Hollow", template: "%s · Hollow" },
  description,
  applicationName: "Hollow",
  appleWebApp: { capable: true, title: "Hollow", statusBarStyle: "default" },
  formatDetection: { telephone: false },
  openGraph: { title: "Hollow", description, siteName: "Hollow", type: "website" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // The keyboard shrinks the layout, so toolbars stay above it.
  interactiveWidget: "resizes-content",
  themeColor: "#dcf0e5",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preload" href="/fonts/sora-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <script dangerouslySetInnerHTML={{ __html: sessionScript + ";" + themeScript }} />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
