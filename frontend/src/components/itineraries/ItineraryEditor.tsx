"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";

import { Alert, ErrorList } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { SelectField } from "@/components/ui/FormField";
import { Card } from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/Toast";
import { api, ApiError } from "@/lib/api";
import { formatDate, formatMoney } from "@/lib/format";
import { publicItineraryPath } from "@/lib/itinerary-routes";
import { dayTotals, groupDaysByCity, MAX_DAYS, sumTotals, type Itinerary } from "@/lib/itinerary-types";
import { cityName, countryName, useReferenceData } from "@/lib/reference";
import { ROUTES } from "@/lib/routes";
import { BudgetSummaryPanel } from "./BudgetSummaryPanel";
import { DayCard } from "./DayCard";
import { ItineraryForm } from "./ItineraryForm";
import { TransportCosts } from "./TransportCosts";
import { FlightsForTrip, HotelsForGroup } from "./TripSearch";
import type { EditorContext } from "./types";

/**
 * The owner's itinerary editor: details and visibility (ITN-01, ITN-20),
 * days grouped by city (ITN-05, 07, 08, 09), activities and images (ITN-10,
 * ITN-12), budgets (ITN-14), transport (ITN-16), converted totals (ITN-18)
 * and hotel / flight search for the trip (ITN-25, ITN-26).
 */
export function ItineraryEditor({ initial }: { initial: Itinerary }) {
  const router = useRouter();
  const toast = useToast();
  const { countries, cities, error: refError } = useReferenceData();
  const [itinerary, setItinerary] = useState(initial);
  const [editingDetails, setEditingDetails] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [newCity, setNewCity] = useState("");
  const [addingDay, setAddingDay] = useState(false);
  const [dayErrors, setDayErrors] = useState<string[]>([]);
  const [toggling, setToggling] = useState(false);

  const id = itinerary._id;

  const reload = useCallback(async () => {
    setItinerary(await api<Itinerary>(`/itineraries/${id}`));
  }, [id]);

  const mutate = useCallback<EditorContext["mutate"]>(
    async (request, success) => {
      try {
        await request();
        await reload();
        toast.success(success);
      } catch (err) {
        const message = err instanceof ApiError ? err.messages.join(" ") : "Something went wrong. Please try again.";
        toast.error(message);
        throw err instanceof Error ? err : new Error(message);
      }
    },
    [reload, toast],
  );

  // Day cities come from the itinerary's countries (ITN-05); all cities if none match.
  const tripCities = useMemo(() => {
    const inTrip = cities.filter((c) => itinerary.countries.includes(c.countryCode));
    return inTrip.length ? inTrip : cities;
  }, [cities, itinerary.countries]);

  const ctx: EditorContext = { itineraryId: id, cities, mutate };
  const groups = groupDaysByCity(itinerary.days);
  const city = newCity || tripCities[0]?.id || "";

  const addDay = async () => {
    if (!city) {
      setDayErrors(["Pick a city for the day"]);
      return;
    }
    setAddingDay(true);
    setDayErrors([]);
    try {
      await mutate(() => api(`/itineraries/${id}/days`, { method: "POST", body: { cityId: city } }), "Day added");
    } catch (err) {
      setDayErrors(err instanceof ApiError ? err.messages : []);
    } finally {
      setAddingDay(false);
    }
  };

  const moveDay = async (from: number, to: number) => {
    const ids = itinerary.days.map((d) => d._id);
    const [moved] = ids.splice(from, 1);
    ids.splice(to, 0, moved);
    await mutate(() => api(`/itineraries/${id}/days/reorder`, { method: "PATCH", body: { dayIds: ids } }), "Day moved");
  };

  const toggleVisibility = async () => {
    setToggling(true);
    try {
      await mutate(
        () => api(`/itineraries/${id}`, { method: "PATCH", body: { isPublic: !itinerary.isPublic } }),
        itinerary.isPublic ? "Itinerary is now private" : "Itinerary is now public",
      );
    } catch {
      // toast shown by mutate
    } finally {
      setToggling(false);
    }
  };

  return (
    <div className="space-y-6">
      <Link href={ROUTES.itineraries} className="text-sm font-medium text-primary hover:underline">
        ← My itineraries
      </Link>

      {refError && <Alert tone="error">{refError}</Alert>}

      <Card>
        {editingDetails ? (
          <div className="space-y-3">
            <h2 className="text-lg font-semibold">Edit details</h2>
            <ItineraryForm
              itinerary={itinerary}
              onSaved={(saved) => {
                setItinerary(saved);
                setEditingDetails(false);
              }}
            />
            <Button variant="ghost" onClick={() => setEditingDetails(false)}>
              Cancel
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold">{itinerary.title}</h1>
                <Badge tone={itinerary.isPublic ? "success" : "neutral"}>{itinerary.isPublic ? "Public" : "Private"}</Badge>
              </div>
              <p className="mt-1 text-sm text-muted">
                {itinerary.countries.map((c) => countryName(countries, c)).join(", ")} · starts {formatDate(itinerary.startDate)} ·{" "}
                {itinerary.days.length} day{itinerary.days.length === 1 ? "" : "s"}
              </p>
              {itinerary.isPublic && (
                <Link href={publicItineraryPath(id)} className="mt-1 inline-block text-sm font-medium text-primary hover:underline">
                  View public page
                </Link>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setEditingDetails(true)}>
                Edit details
              </Button>
              <Button variant="secondary" onClick={toggleVisibility} loading={toggling}>
                {itinerary.isPublic ? "Make private" : "Make public"}
              </Button>
              <Button variant="danger" onClick={() => setDeleting(true)}>
                Delete
              </Button>
            </div>
          </div>
        )}
      </Card>

      <section className="space-y-4" aria-labelledby="days-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="days-heading" className="text-xl font-semibold">
            Days
          </h2>
          {itinerary.days.length < MAX_DAYS ? (
            <div className="flex items-end gap-2">
              <div className="w-48">
                <SelectField label="City for the new day" value={city} onChange={(e) => setNewCity(e.target.value)}>
                  {tripCities.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </SelectField>
              </div>
              <Button onClick={addDay} loading={addingDay} disabled={tripCities.length === 0}>
                Add day
              </Button>
            </div>
          ) : (
            <p className="text-sm text-muted">An itinerary can have at most {MAX_DAYS} days.</p>
          )}
        </div>
        <ErrorList messages={dayErrors} />

        {itinerary.days.length === 0 ? (
          <EmptyState icon="📅" title="No days yet" message="Add your first day and pick the city you'll be in." />
        ) : (
          groups.map((group) => {
            const subtotal = sumTotals(group.days.map((d) => dayTotals(itinerary, d)));
            const start = itinerary.days.indexOf(group.days[0]);
            return (
              <div key={group.days[0]._id} className="space-y-3 rounded-2xl border border-primary/20 bg-primary/5 p-3 sm:p-4">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold">{cityName(cities, group.cityId)}</h3>
                    <p className="text-sm text-muted">
                      {group.days.length} day{group.days.length === 1 ? "" : "s"} · {formatDate(group.firstDay)}
                      {group.days.length > 1 && ` – ${formatDate(group.lastDay)}`} · budget{" "}
                      {Object.keys(subtotal).length
                        ? Object.entries(subtotal)
                            .map(([c, a]) => formatMoney(a, c))
                            .join(" + ")
                        : "—"}
                    </p>
                  </div>
                  <HotelsForGroup group={group} cities={cities} />
                </div>
                {group.days.map((day, i) => (
                  <DayCard
                    key={day._id}
                    day={day}
                    index={start + i}
                    total={itinerary.days.length}
                    ctx={ctx}
                    tripCities={tripCities}
                    onMove={moveDay}
                  />
                ))}
              </div>
            );
          })
        )}
      </section>

      <TransportCosts costs={itinerary.transportCosts ?? []} ctx={ctx} tripCities={tripCities} dayCount={itinerary.days.length} />
      <BudgetSummaryPanel itinerary={itinerary} />
      <FlightsForTrip itinerary={itinerary} cities={cities} />

      <ConfirmDialog
        open={deleting}
        title="Delete this itinerary?"
        message="All its days, activities and budgets are deleted, and it disappears from public search. Copies other people made stay as they are."
        confirmLabel="Delete itinerary"
        tone="danger"
        onConfirm={async () => {
          await api(`/itineraries/${id}`, { method: "DELETE" });
          toast.success("Itinerary deleted");
          router.push(ROUTES.itineraries);
          router.refresh();
        }}
        onClose={() => setDeleting(false)}
      />
    </div>
  );
}
