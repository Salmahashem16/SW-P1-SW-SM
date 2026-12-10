"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import type { FormEvent } from "react";

import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/FormField";
import { useToday } from "@/components/hotels/useToday";
import { addDaysIso, stayDatesError } from "@/lib/hotel-types";

/** HTL-02 / HTL-15: choose the stay on the hotel page; the URL holds it. */
export function StayDatesForm({ checkIn, checkOut }: { checkIn?: string; checkOut?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [from, setFrom] = useState(checkIn ?? "");
  const [to, setTo] = useState(checkOut ?? "");
  const [error, setError] = useState<string | null>(null);
  const today = useToday();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const problem = stayDatesError(from, to);
    setError(problem);
    if (problem) return;
    router.push(`${pathname}?checkIn=${from}&checkOut=${to}`, { scroll: false });
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-wrap items-end gap-3">
      <div className="w-44">
        <TextField label="Check-in" type="date" required min={today || undefined} value={from} onChange={(e) => setFrom(e.target.value)} />
      </div>
      <div className="w-44">
        <TextField
          label="Check-out"
          type="date"
          required
          min={(from ? addDaysIso(from, 1) : today) || undefined}
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
      </div>
      <Button type="submit" className="mb-6">
        Check availability
      </Button>
      {error && (
        <p role="alert" className="w-full text-sm text-danger">
          {error}
        </p>
      )}
    </form>
  );
}
