"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { DataTable, Td } from "@/components/admin/DataTable";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { Card } from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/Toast";
import { api } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import type { ManagedRoom } from "@/lib/hotel-types";
import { HOTEL_CURRENCY } from "@/lib/hotel-types";
import { RoomForm } from "./RoomForm";
import type { RoomInput } from "./RoomForm";

type Pending = { room: ManagedRoom; action: "deactivate" | "activate" | "delete" };

/** HTL-03 add, HTL-05 edit, HTL-06 deactivate / reactivate / delete. */
export function RoomsManager({ hotelId, rooms }: { hotelId: string; rooms: ManagedRoom[] }) {
  const router = useRouter();
  const toast = useToast();
  const [editing, setEditing] = useState<ManagedRoom | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const base = `/hotels/${hotelId}/rooms`;

  const create = async (input: RoomInput) => {
    await api(base, { method: "POST", body: input });
    toast.success(`Room ${input.name} added. Add the dates it can be booked in Availability.`);
    router.refresh();
  };

  const update = async (input: RoomInput) => {
    if (!editing) return;
    const { type, beds, maxOccupancy, pricePerNight } = input;
    await api(`${base}/${editing.id}`, { method: "PATCH", body: { type, beds, maxOccupancy, pricePerNight } });
    toast.success(`Room ${editing.name} updated`);
    setEditing(null);
    router.refresh();
  };

  // Errors (e.g. overlapping reservations) are shown inside the dialog.
  const confirm = async () => {
    if (!pending) return;
    const { room, action } = pending;
    if (action === "delete") {
      await api(`${base}/${room.id}`, { method: "DELETE" });
      toast.success(`Room ${room.name} deleted`);
    } else {
      await api(`${base}/${room.id}`, { method: "PATCH", body: { isActive: action === "activate" } });
      toast.success(`Room ${room.name} ${action === "activate" ? "reactivated" : "deactivated"}`);
    }
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <Card>
        <h2 className="mb-4 text-lg font-semibold">Add a room</h2>
        <RoomForm submitLabel="Add room" onSubmit={create} />
      </Card>

      {rooms.length === 0 ? (
        <EmptyState icon="🛏" title="No rooms yet" message="Add your first room above." />
      ) : (
        <DataTable head={["Room", "Type", "Beds", "Max guests", "Price / night", "Status", "Actions"]} caption="Rooms">
          {rooms.map((room) => (
            <tr key={room.id}>
              <Td className="font-medium">{room.name}</Td>
              <Td>{room.type}</Td>
              <Td>{room.beds}</Td>
              <Td>{room.maxOccupancy}</Td>
              <Td>{formatMoney(room.pricePerNight, HOTEL_CURRENCY)}</Td>
              <Td>
                <Badge tone={room.isActive ? "success" : "neutral"}>{room.isActive ? "Active" : "Deactivated"}</Badge>
              </Td>
              <Td>
                <div className="flex flex-wrap gap-1">
                  <Button size="sm" variant="secondary" onClick={() => setEditing(room)}>
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setPending({ room, action: room.isActive ? "deactivate" : "activate" })}
                  >
                    {room.isActive ? "Deactivate" : "Reactivate"}
                  </Button>
                  <Button size="sm" variant="ghost" className="text-danger" onClick={() => setPending({ room, action: "delete" })}>
                    Delete
                  </Button>
                </div>
              </Td>
            </tr>
          ))}
        </DataTable>
      )}

      <Modal open={editing !== null} title={`Edit room ${editing?.name ?? ""}`} onClose={() => setEditing(null)}>
        {editing && <RoomForm key={editing.id} room={editing} submitLabel="Save changes" onSubmit={update} />}
      </Modal>

      <ConfirmDialog
        open={pending !== null}
        title={
          pending?.action === "delete"
            ? `Delete room ${pending.room.name}?`
            : pending?.action === "deactivate"
              ? `Deactivate room ${pending.room.name}?`
              : `Reactivate room ${pending?.room.name ?? ""}?`
        }
        message={
          pending?.action === "delete"
            ? "Only rooms that have never been reserved can be deleted. This cannot be undone."
            : pending?.action === "deactivate"
              ? "Deactivated rooms are hidden from search and cannot be booked. This is rejected if the room has confirmed or pending reservations."
              : "The room will appear in search again for its available dates."
        }
        confirmLabel={pending?.action === "delete" ? "Delete" : pending?.action === "deactivate" ? "Deactivate" : "Reactivate"}
        tone={pending?.action === "activate" ? "primary" : "danger"}
        onConfirm={confirm}
        onClose={() => setPending(null)}
      />
    </div>
  );
}
