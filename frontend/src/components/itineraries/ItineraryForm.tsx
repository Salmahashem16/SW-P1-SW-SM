"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Alert, ErrorList } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/FormField";
import { useToast } from "@/components/ui/Toast";
import { api, ApiError } from "@/lib/api";
import { itineraryPath } from "@/lib/itinerary-routes";
import { dayOf, MAX_TITLE, type Itinerary } from "@/lib/itinerary-types";
import { useReferenceData } from "@/lib/reference";

type Errors = Partial<Record<"title" | "countries" | "startDate", string>>;

/**
 * ITN-01: title (max 100), one or more countries from the predefined list
 * and a start date. Used to create an itinerary and to edit its details.
 * ITN-20: Public / Private visibility (private by default).
 */
export function ItineraryForm({ itinerary, onSaved }: { itinerary?: Itinerary; onSaved?: (it: Itinerary) => void }) {
  const router = useRouter();
  const toast = useToast();
  const { countries, loading, error: refError } = useReferenceData();
  const [title, setTitle] = useState(itinerary?.title ?? "");
  const [selected, setSelected] = useState<string[]>(itinerary?.countries ?? []);
  const [startDate, setStartDate] = useState(itinerary ? dayOf(itinerary.startDate) : "");
  const [isPublic, setIsPublic] = useState(itinerary?.isPublic ?? false);
  const [errors, setErrors] = useState<Errors>({});
  const [general, setGeneral] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const toggle = (code: string) =>
    setSelected((s) => (s.includes(code) ? s.filter((c) => c !== code) : [...s, code]));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const next: Errors = {};
    if (!title.trim()) next.title = "Title is required";
    else if (title.trim().length > MAX_TITLE) next.title = `At most ${MAX_TITLE} characters`;
    if (selected.length === 0) next.countries = "Pick at least one country";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) next.startDate = "Start date is required";
    setErrors(next);
    setGeneral([]);
    if (Object.keys(next).length) return;

    setSaving(true);
    try {
      const body = { title: title.trim(), countries: selected, startDate, isPublic };
      const saved = itinerary
        ? await api<Itinerary>(`/itineraries/${itinerary._id}`, { method: "PATCH", body })
        : await api<Itinerary>("/itineraries", { method: "POST", body });
      if (itinerary) {
        toast.success("Itinerary updated");
        onSaved?.(saved);
      } else {
        toast.success("Itinerary created. Now add your days.");
        router.push(itineraryPath(saved._id));
      }
    } catch (err) {
      setGeneral(err instanceof ApiError ? err.messages : ["Something went wrong. Please try again."]);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <TextField
        label="Title"
        required
        value={title}
        maxLength={MAX_TITLE}
        onChange={(e) => setTitle(e.target.value)}
        error={errors.title}
        hint={`${title.length}/${MAX_TITLE}`}
      />

      <fieldset aria-describedby={errors.countries ? "countries-error" : undefined}>
        <legend className="text-sm font-medium">
          Countries <span className="text-danger">*</span>
        </legend>
        {refError && <Alert tone="error">{refError}</Alert>}
        {loading ? (
          <p className="mt-2 text-sm text-muted">Loading countries…</p>
        ) : countries.length === 0 && !refError ? (
          <Alert tone="warning">No countries yet. Import the reference data with the seed script first.</Alert>
        ) : (
          <div className="mt-2 grid max-h-56 gap-1 overflow-y-auto rounded-lg border border-border bg-white p-3 sm:grid-cols-2">
            {countries.map((c) => (
              <label key={c.code} className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="h-4 w-4 accent-primary" checked={selected.includes(c.code)} onChange={() => toggle(c.code)} />
                {c.name}
              </label>
            ))}
          </div>
        )}
        {errors.countries && (
          <p id="countries-error" role="alert" className="mt-1 text-sm text-danger">
            {errors.countries}
          </p>
        )}
      </fieldset>

      <TextField
        label="Start date"
        type="date"
        required
        value={startDate}
        onChange={(e) => setStartDate(e.target.value)}
        error={errors.startDate}
        hint={itinerary ? "Changing it moves every day's date with it." : undefined}
      />

      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-0.5 h-4 w-4 accent-primary" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} />
        <span>
          <span className="font-medium">Public</span>
          <span className="block text-muted">Anyone can find and read it, and registered users can copy it. Private itineraries are only visible to you.</span>
        </span>
      </label>

      <ErrorList messages={general} />
      <Button type="submit" loading={saving}>
        {itinerary ? "Save details" : "Create itinerary"}
      </Button>
    </form>
  );
}
