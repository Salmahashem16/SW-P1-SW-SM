"use client";

import { useEffect, useState } from "react";

import { ErrorList } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { SelectField, TextAreaField, TextField } from "@/components/ui/FormField";
import { ImageUploader } from "@/components/ui/ImageUploader";
import { api, ApiError } from "@/lib/api";
import type { Activity, Attraction, ItineraryDay } from "@/lib/itinerary-types";
import { fetchAttractions } from "@/lib/reference";
import type { EditorContext } from "./types";

const MAX_IMAGES = 5;

/** ITN-10 activities for one day, with ITN-12 images. */
export function ActivityList({ day, ctx }: { day: ItineraryDay; ctx: EditorContext }) {
  const [attractions, setAttractions] = useState<Attraction[]>([]);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    let active = true;
    fetchAttractions(day.cityId)
      .then((list) => active && setAttractions(list))
      .catch(() => active && setAttractions([]));
    return () => {
      active = false;
    };
  }, [day.cityId]);

  return (
    <div className="space-y-2">
      <h4 className="text-sm font-semibold">Activities</h4>
      {day.activities.length === 0 && !adding && <p className="text-sm text-muted">No activities yet.</p>}
      <ul className="space-y-2">
        {day.activities.map((a) => (
          <ActivityItem key={a._id} activity={a} attractions={attractions} ctx={ctx} />
        ))}
      </ul>
      {adding ? (
        <ActivityForm
          attractions={attractions}
          onCancel={() => setAdding(false)}
          onSubmit={async (body) => {
            await ctx.mutate(
              () => api(`/itineraries/${ctx.itineraryId}/days/${day._id}/activities`, { method: "POST", body }),
              "Activity added",
            );
            setAdding(false);
          }}
        />
      ) : (
        <Button variant="secondary" size="sm" onClick={() => setAdding(true)}>
          Add activity
        </Button>
      )}
    </div>
  );
}

function ActivityItem({ activity, attractions, ctx }: { activity: Activity; attractions: Attraction[]; ctx: EditorContext }) {
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const attraction = attractions.find((x) => x.id === activity.attractionId);

  if (editing) {
    return (
      <li>
        <ActivityForm
          activity={activity}
          attractions={attractions}
          onCancel={() => setEditing(false)}
          onSubmit={async (body) => {
            await ctx.mutate(() => api(`/activities/${activity._id}`, { method: "PATCH", body }), "Activity updated");
            setEditing(false);
          }}
        />
      </li>
    );
  }

  return (
    <li className="rounded-lg border border-border bg-surface/50 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-medium">{activity.name}</p>
          {attraction && <p className="text-xs text-primary">📍 {attraction.name}</p>}
          {activity.description && <p className="mt-1 whitespace-pre-line text-sm text-muted">{activity.description}</p>}
        </div>
        <div className="flex gap-1">
          <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
            Edit
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setDeleting(true)}>
            Delete
          </Button>
        </div>
      </div>
      <ActivityImages activity={activity} ctx={ctx} />
      <ConfirmDialog
        open={deleting}
        title="Delete activity?"
        message={`"${activity.name}" and its images will be removed from this day.`}
        confirmLabel="Delete"
        tone="danger"
        onConfirm={() => ctx.mutate(() => api(`/activities/${activity._id}`, { method: "DELETE" }), "Activity deleted")}
        onClose={() => setDeleting(false)}
      />
    </li>
  );
}

function ActivityImages({ activity, ctx }: { activity: Activity; ctx: EditorContext }) {
  const images = activity.images ?? [];
  const [files, setFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [removing, setRemoving] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const upload = async () => {
    setUploading(true);
    setErrors([]);
    try {
      await ctx.mutate(async () => {
        for (const file of files) {
          const form = new FormData();
          form.append("file", file);
          await api(`/activities/${activity._id}/images`, { method: "POST", body: form });
        }
      }, files.length === 1 ? "Image added" : "Images added");
      setFiles([]);
      setOpen(false);
    } catch (err) {
      setErrors(err instanceof ApiError ? err.messages : ["Upload failed. Please try again."]);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="mt-2 space-y-2">
      {images.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {images.map((img) => (
            <li key={img._id} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img.url} alt={`${activity.name} photo`} className="h-20 w-28 rounded-md object-cover" />
              <button
                type="button"
                onClick={() => setRemoving(img._id)}
                className="absolute right-1 top-1 rounded bg-black/60 px-1.5 text-xs text-white hover:bg-black/80"
                aria-label="Remove image"
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      {images.length < MAX_IMAGES &&
        (open ? (
          <div className="space-y-2 rounded-lg border border-dashed border-border p-3">
            <ImageUploader files={files} onChange={setFiles} max={MAX_IMAGES} existingCount={images.length} label="Activity photos" />
            <ErrorList messages={errors} />
            <div className="flex gap-2">
              <Button size="sm" onClick={upload} loading={uploading} disabled={files.length === 0}>
                Upload
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setOpen(true)} className="text-sm font-medium text-primary hover:underline">
            + Add photos
          </button>
        ))}
      <ConfirmDialog
        open={removing !== null}
        title="Remove image?"
        message="The photo will be removed from this activity."
        confirmLabel="Remove"
        tone="danger"
        onConfirm={() => ctx.mutate(() => api(`/activities/${activity._id}/images/${removing}`, { method: "DELETE" }), "Image removed")}
        onClose={() => setRemoving(null)}
      />
    </div>
  );
}

function ActivityForm({
  activity,
  attractions,
  onSubmit,
  onCancel,
}: {
  activity?: Activity;
  attractions: Attraction[];
  onSubmit: (body: { name: string; description: string; attractionId?: string }) => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(activity?.name ?? "");
  const [description, setDescription] = useState(activity?.description ?? "");
  const [attractionId, setAttractionId] = useState(activity?.attractionId ?? "");
  const [error, setError] = useState<string | null>(null);
  const [general, setGeneral] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setError("Name is required");
      return;
    }
    setSaving(true);
    setGeneral([]);
    try {
      await onSubmit({ name: name.trim(), description: description.trim(), ...(attractionId ? { attractionId } : {}) });
    } catch (err) {
      setGeneral(err instanceof ApiError ? err.messages : ["Something went wrong. Please try again."]);
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-3 rounded-lg border border-primary/30 bg-white p-3">
      <TextField
        label="Activity name"
        required
        value={name}
        maxLength={200}
        onChange={(e) => {
          setName(e.target.value);
          setError(null);
        }}
        error={error ?? undefined}
      />
      {attractions.length > 0 && (
        <SelectField
          label="Attraction (optional)"
          value={attractionId}
          onChange={(e) => {
            setAttractionId(e.target.value);
            const picked = attractions.find((a) => a.id === e.target.value);
            if (picked && !name.trim()) setName(picked.name);
          }}
        >
          <option value="">None</option>
          {attractions.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </SelectField>
      )}
      <TextAreaField label="Description (optional)" rows={2} value={description} maxLength={1000} onChange={(e) => setDescription(e.target.value)} />
      <ErrorList messages={general} />
      <div className="flex gap-2">
        <Button type="submit" size="sm" loading={saving}>
          {activity ? "Save" : "Add"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
