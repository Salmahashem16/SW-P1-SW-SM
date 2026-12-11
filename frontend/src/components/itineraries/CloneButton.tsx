"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/components/auth/AuthProvider";
import { api, ApiError } from "@/lib/api";
import { itineraryPath } from "@/lib/itinerary-routes";
import type { Itinerary } from "@/lib/itinerary-types";
import { ROUTES } from "@/lib/routes";

/** ITN-21: copy a public itinerary into my own (private, independent) itineraries. */
export function CloneButton({ itineraryId, ownerId }: { itineraryId: string; ownerId: string }) {
  const router = useRouter();
  const toast = useToast();
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!user) {
    return (
      <Button variant="secondary" onClick={() => router.push(`${ROUTES.login}?next=${encodeURIComponent(window.location.pathname)}`)}>
        Log in to copy
      </Button>
    );
  }
  if (user.role !== "registeredUser" || user.id === ownerId) return null;

  const clone = async () => {
    setBusy(true);
    setError(null);
    try {
      const copy = await api<Itinerary>(`/itineraries/${itineraryId}/clone`, { method: "POST" });
      toast.success("Copied to your itineraries. It's private until you make it public.");
      router.push(itineraryPath(copy._id));
    } catch (err) {
      setError(err instanceof ApiError ? err.messages.join(" ") : "Could not copy this itinerary.");
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <Button onClick={clone} loading={busy}>
        Copy to my itineraries
      </Button>
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}
