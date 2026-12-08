import Link from "next/link";

import { ROUTES } from "@/lib/routes";

/** Public landing page (static). Other members' sections link from here. */
export default function HomePage() {
  const sections = [
    { href: ROUTES.flights, icon: "✈", title: "Flights", text: "Search one-way and round-trip flights and book seats." },
    { href: ROUTES.hotels, icon: "🏨", title: "Hotels", text: "Find hotels by city and dates, compare rooms and reviews." },
    { href: ROUTES.publicItineraries, icon: "🗺", title: "Itineraries", text: "Browse public trip plans and clone them as your own." },
    { href: ROUTES.blog, icon: "✍", title: "Blog", text: "Read travel stories and share your own experiences." },
  ];

  return (
    <div className="space-y-10">
      <section className="rounded-2xl bg-gradient-to-br from-primary to-primary-dark px-6 py-12 text-white sm:px-10">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Plan your whole trip in one place</h1>
        <p className="mt-3 max-w-2xl text-white/90">
          Book flights and hotels, build a day-by-day itinerary with a budget, and share it with other travellers.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href={ROUTES.flights} className="rounded-lg bg-white px-4 py-2 text-sm font-semibold text-primary hover:bg-white/90">
            Search flights
          </Link>
          <Link href={ROUTES.hotels} className="rounded-lg border border-white/60 px-4 py-2 text-sm font-semibold hover:bg-white/10">
            Search hotels
          </Link>
        </div>
      </section>

      <section aria-labelledby="explore" className="space-y-4">
        <h2 id="explore" className="text-xl font-semibold">Explore</h2>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {sections.map((s) => (
            <li key={s.href}>
              <Link
                href={s.href}
                className="block h-full rounded-xl border border-border bg-white p-5 shadow-sm transition hover:border-primary hover:shadow-md"
              >
                <span className="text-2xl" aria-hidden>{s.icon}</span>
                <h3 className="mt-2 font-semibold">{s.title}</h3>
                <p className="mt-1 text-sm text-muted">{s.text}</p>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
