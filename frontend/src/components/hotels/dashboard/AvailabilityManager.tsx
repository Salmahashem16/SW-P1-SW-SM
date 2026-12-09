"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { FormEvent } from "react";

import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorList } from "@/components/ui/Alert";
import { SelectField, TextField } from "@/components/ui/FormField";
import { Card } from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/Toast";
import { api, ApiError } from "@/lib/api";
import { formatDate } from "@/lib/format";
import type { DateRange, ManagedRoom } from "@/lib/hotel-types";

/** `to` is exclusive, so the last night shown is the day before it. */
function describeRange(range: { from: string; to: string }) {
  const last = new Date(`${range.to}T00:00:00Z`);
  last.setUTCDate(last.getUTCDate() - 1);
  return `${formatDate(range.from)} → night of ${formatDate(last)} (out ${formatDate(range.to)})`;
}

function rangeError(from: string, to: string): string | null {
  if (!from || !to) return "Choose both dates";
  if (to <= from) return "The end date must be after the start date";
  return null;
}

/**
 * HTL-04 bookable date ranges (no overlaps), HTL-05 edit / remove them,
 * HTL-06 block / unblock dates. The backend rejects changes that clash with
 * Confirmed or Pending Payment reservations; its message is shown as is.
 */
export function AvailabilityManager({ hotelId, rooms }: { hotelId: string; rooms: ManagedRoom[] }) {
  const [roomId, setRoomId] = useState(rooms[0]?.id ?? "");
  const room = rooms.find((r) => r.id === roomId) ?? rooms[0];

  if (!room) {
    return <EmptyState icon="📅" title="No rooms yet" message="Add a room in the Rooms tab first." />;
  }

  return (
    <div className="space-y-6">
      <div className="max-w-sm">
        <SelectField label="Room" value={room.id} onChange={(e) => setRoomId(e.target.value)}>
          {rooms.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name} · {r.type}
              {r.isActive ? "" : " (deactivated)"}
            </option>
          ))}
        </SelectField>
      </div>
      {/* key: reset the forms when switching rooms */}
      <RoomAvailability key={room.id} hotelId={hotelId} room={room} />
    </div>
  );
}

function RoomAvailability({ hotelId, room }: { hotelId: string; room: ManagedRoom }) {
  const router = useRouter();
  const toast = useToast();
  const base = `/hotels/${hotelId}/rooms/${room.id}/availability`;
  const [removing, setRemoving] = useState<{ kind: "range" | "block"; range: DateRange } | null>(null);

  const patch = (body: Record<string, unknown>) => api(base, { method: "PATCH", body });

  const remove = async () => {
    if (!removing) return;
    if (removing.kind === "range") {
      await patch({ action: "removeRange", rangeId: removing.range.id });
      toast.success("Availability range removed");
    } else {
      await patch({ action: "unblock", rangeId: removing.range.id });
      toast.success("Dates unblocked");
    }
    router.refresh();
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <h2 className="text-lg font-semibold">Bookable dates</h2>
        <p className="mb-4 text-sm text-muted">Guests can only book room {room.name} inside these ranges. Ranges cannot overlap.</p>
        <ul className="mb-4 space-y-2">
          {room.availability.length === 0 && <li className="text-sm text-muted">No bookable dates yet.</li>}
          {room.availability.map((range) => (
            <RangeRow
              key={range.id}
              range={range}
              onSave={async (from, to) => {
                await patch({ action: "updateRange", rangeId: range.id, from, to });
                toast.success("Availability range updated");
                router.refresh();
              }}
              onRemove={() => setRemoving({ kind: "range", range })}
            />
          ))}
        </ul>
        <RangeForm
          submitLabel="Add range"
          onSubmit={async (from, to) => {
            await api(base, { method: "POST", body: { from, to } });
            toast.success("Bookable dates added");
            router.refresh();
          }}
        />
      </Card>

      <Card>
        <h2 className="text-lg font-semibold">Blocked dates</h2>
        <p className="mb-4 text-sm text-muted">Blocked nights cannot be booked (e.g. maintenance).</p>
        <ul className="mb-4 space-y-2">
          {room.blocks.length === 0 && <li className="text-sm text-muted">No blocked dates.</li>}
          {room.blocks.map((block) => (
            <li key={block.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface px-3 py-2 text-sm">
              <span>
                <Badge tone="warning">Blocked</Badge> {describeRange(block)}
                {block.reason && <span className="text-muted"> · {block.reason}</span>}
              </span>
              <Button size="sm" variant="ghost" onClick={() => setRemoving({ kind: "block", range: block })}>
                Unblock
              </Button>
            </li>
          ))}
        </ul>
        <RangeForm
          submitLabel="Block dates"
          withReason
          onSubmit={async (from, to, reason) => {
            await patch({ action: "block", from, to, ...(reason ? { reason } : {}) });
            toast.success("Dates blocked");
            router.refresh();
          }}
        />
      </Card>

      <ConfirmDialog
        open={removing !== null}
        title={removing?.kind === "range" ? "Remove these bookable dates?" : "Unblock these dates?"}
        message={
          removing
            ? removing.kind === "range"
              ? `${describeRange(removing.range)}. Not allowed if confirmed reservations fall in these dates.`
              : `${describeRange(removing.range)} will be bookable again if inside a bookable range.`
            : ""
        }
        confirmLabel={removing?.kind === "range" ? "Remove" : "Unblock"}
        tone={removing?.kind === "range" ? "danger" : "primary"}
        onConfirm={remove}
        onClose={() => setRemoving(null)}
      />
    </div>
  );
}

function RangeRow({
  range,
  onSave,
  onRemove,
}: {
  range: DateRange;
  onSave: (from: string, to: string) => Promise<void>;
  onRemove: () => void;
}) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <li className="rounded-lg border border-border p-3">
        <RangeForm
          initial={range}
          submitLabel="Save"
          onCancel={() => setEditing(false)}
          onSubmit={async (from, to) => {
            await onSave(from, to);
            setEditing(false);
          }}
        />
      </li>
    );
  }
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface px-3 py-2 text-sm">
      <span>
        <Badge tone="success">Bookable</Badge> {describeRange(range)}
      </span>
      <span className="flex gap-1">
        <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
          Edit
        </Button>
        <Button size="sm" variant="ghost" className="text-danger" onClick={onRemove}>
          Remove
        </Button>
      </span>
    </li>
  );
}

function RangeForm({
  initial,
  submitLabel,
  withReason = false,
  onSubmit,
  onCancel,
}: {
  initial?: { from: string; to: string };
  submitLabel: string;
  withReason?: boolean;
  onSubmit: (from: string, to: string, reason: string) => Promise<void>;
  onCancel?: () => void;
}) {
  const [from, setFrom] = useState(initial?.from ?? "");
  const [to, setTo] = useState(initial?.to ?? "");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const error = rangeError(from, to);
    if (error) {
      setErrors([error]);
      return;
    }
    setErrors([]);
    setBusy(true);
    try {
      await onSubmit(from, to, reason.trim());
      if (!initial) {
        setFrom("");
        setTo("");
        setReason("");
      }
    } catch (err) {
      setErrors(err instanceof ApiError ? err.messages : ["Something went wrong. Please try again."]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <ErrorList messages={errors} />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="From (first night)" type="date" required value={from} onChange={(e) => setFrom(e.target.value)} />
        <TextField
          label="To (check-out day, not included)"
          type="date"
          required
          min={from || undefined}
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
        {withReason && (
          <div className="sm:col-span-2">
            <TextField label="Reason (optional)" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Maintenance" />
          </div>
        )}
      </div>
      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" size="sm" loading={busy}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
