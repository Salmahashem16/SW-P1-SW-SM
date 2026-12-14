import { formatDate, formatMoney } from "@/lib/format";
import { CATEGORY_LABELS, activityCosts, dayTotals, groupDaysByCity, sumByCurrency, sumTotals, type City, type Itinerary } from "@/lib/itinerary-types";

const cityName = (cities: City[], id: string) => cities.find((c) => c.id === id)?.name ?? id;
const money = (totals: Record<string, number>) =>
  Object.keys(totals).length
    ? Object.entries(totals)
        .map(([c, a]) => formatMoney(a, c))
        .join(" + ")
    : "—";

/** ITN-21: read-only itinerary with days grouped by city, activities and budget. */
export function ItineraryView({ itinerary, cities }: { itinerary: Itinerary; cities: City[] }) {
  const groups = groupDaysByCity(itinerary.days);
  const transport = itinerary.transportCosts ?? [];
  const total = sumByCurrency([...itinerary.days.flatMap((d) => [...d.budgets, ...activityCosts(d)]), ...transport]);

  return (
    <div className="space-y-4">
      {groups.length === 0 && <p className="text-sm text-muted">This itinerary has no days yet.</p>}
      {groups.map((group) => (
        <section key={group.days[0]._id} className="space-y-3 rounded-2xl border border-primary/20 bg-primary/5 p-3 sm:p-4">
          <div>
            <h2 className="text-lg font-semibold">{cityName(cities, group.cityId)}</h2>
            <p className="text-sm text-muted">
              {group.days.length} day{group.days.length === 1 ? "" : "s"} · budget {money(sumTotals(group.days.map((d) => dayTotals(itinerary, d))))}
            </p>
          </div>
          {group.days.map((day) => (
            <article key={day._id} className="rounded-xl border border-border bg-white p-4">
              <h3 className="font-semibold">
                Day {day.dayNumber} <span className="font-normal text-muted">· {formatDate(day.date)}</span>
              </h3>
              {day.activities.length > 0 ? (
                <ul className="mt-2 space-y-2">
                  {day.activities.map((a) => (
                    <li key={a._id}>
                      <p className="font-medium">{a.name}</p>
                      {a.description && <p className="whitespace-pre-line text-sm text-muted">{a.description}</p>}
                      {(a.images?.length ?? 0) > 0 && (
                        <div className="mt-1 flex flex-wrap gap-2">
                          {a.images!.map((img) => (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img key={img._id} src={img.url} alt={`${a.name} photo`} className="h-20 w-28 rounded-md object-cover" />
                          ))}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-muted">No activities planned.</p>
              )}
              {day.budgets.length > 0 && (
                <ul className="mt-3 space-y-0.5 border-t border-border pt-2 text-sm">
                  {day.budgets.map((b) => (
                    <li key={b._id} className="flex justify-between gap-2">
                      <span className="text-muted">
                        {CATEGORY_LABELS[b.category]}
                        {b.description && ` · ${b.description}`}
                      </span>
                      <span>{formatMoney(b.amount, b.currency)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          ))}
        </section>
      ))}

      {transport.length > 0 && (
        <section className="rounded-xl border border-border bg-white p-4">
          <h2 className="font-semibold">Transport between cities</h2>
          <ul className="mt-2 space-y-0.5 text-sm">
            {transport.map((t) => (
              <li key={t._id} className="flex justify-between gap-2">
                <span className="text-muted">
                  {cityName(cities, t.fromCityId)} → {cityName(cities, t.toCityId)}
                  {t.description && ` · ${t.description}`}
                </span>
                <span>{formatMoney(t.amount, t.currency)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="rounded-xl bg-surface p-4 text-sm">
        Total budget: <span className="font-semibold">{money(total)}</span>
      </p>
    </div>
  );
}
