import type { Metadata } from "next";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";

import "./globals.css";
import { AppNav } from "@/components/app-nav";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { APP } from "@/config/app";

export const metadata: Metadata = {
  title: {
    default: `${APP.name} — ${APP.tagline}`,
    template: `%s · ${APP.name}`,
  },
  description: APP.summary,
  applicationName: APP.name,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:bg-accent focus:px-4 focus:py-2 focus:text-sm focus:text-accent-ink"
        >
          Skip to content
        </a>
        <SiteHeader />
        <div className="shell flex w-full flex-1 flex-col lg:grid lg:grid-cols-[216px_minmax(0,1fr)] lg:gap-8">
          <AppNav />
          <main id="main" className="min-w-0 py-6 lg:py-8">
            {children}
          </main>
        </div>
        <SiteFooter />
      </body>
    </html>
  );
}
