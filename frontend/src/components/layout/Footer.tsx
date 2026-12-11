import Link from "next/link";

import { ROUTES } from "@/lib/routes";

export function Footer() {
  return (
    <footer className="mt-auto print:hidden border-t border-border bg-white">
      <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-sm text-muted sm:flex-row sm:items-center sm:justify-between">
        <p>TripPlanner · SW-P1 project</p>
        <nav aria-label="Footer" className="flex gap-4">
          <Link href={ROUTES.flights} className="hover:text-foreground">Flights</Link>
          <Link href={ROUTES.hotels} className="hover:text-foreground">Hotels</Link>
          <Link href={ROUTES.blog} className="hover:text-foreground">Blog</Link>
        </nav>
      </div>
    </footer>
  );
}
