"use client";

import { useState } from "react";

import { HotelProfileForm } from "@/components/hotels/HotelProfileForm";
import { Alert } from "@/components/ui/Alert";
import { Button, ButtonLink } from "@/components/ui/Button";
import type { Hotel } from "@/lib/hotel-types";
import { hotelPath, ROUTES } from "@/lib/routes";

/** HTL-01: create form, then the new hotel's id for the moderator form (ACC-13). */
export function CreateHotel() {
  const [created, setCreated] = useState<Hotel | null>(null);

  if (created) {
    return (
      <div className="space-y-4">
        <Alert tone="success" title={`${created.name} was created`}>
          Copy the hotel ID below into the moderator form to assign a hotel moderator.
        </Alert>
        <dl className="grid gap-2 rounded-lg bg-surface p-4 text-sm sm:grid-cols-[8rem_1fr]">
          <dt className="text-muted">Hotel ID</dt>
          <dd className="font-mono break-all">{created.id}</dd>
          <dt className="text-muted">Location</dt>
          <dd>
            {created.city}, {created.country}
          </dd>
        </dl>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href={ROUTES.adminCreateModerator}>Create its moderator</ButtonLink>
          <ButtonLink href={hotelPath(created.id)} variant="secondary">
            View hotel page
          </ButtonLink>
          <Button variant="ghost" onClick={() => setCreated(null)}>
            Create another
          </Button>
        </div>
      </div>
    );
  }

  return <HotelProfileForm onCreated={setCreated} />;
}
