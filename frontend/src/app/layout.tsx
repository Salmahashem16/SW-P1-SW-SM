import type { Metadata } from "next";
import { Suspense } from "react";
import "./globals.css";

import { Providers } from "@/components/Providers";
import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";

export const metadata: Metadata = {
  title: {
    default: "TripPlanner – flights, hotels and itineraries",
    template: "%s · TripPlanner",
  },
  description:
    "Search and book flights and hotels, plan day-by-day itineraries with budgets, and share travel stories.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2"
        >
          Skip to content
        </a>
        <Providers>
          {/* The header reads the URL (usePathname). Routes with a dynamic
              segment, like /blog/[id], only know it at request time, so it
              must stream inside Suspense (Cache Components). */}
          <Suspense fallback={<div className="h-16 border-b border-border bg-white" aria-hidden />}>
            <Header />
          </Suspense>
          <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
            {children}
          </main>
          <Footer />
        </Providers>
      </body>
    </html>
  );
}
