"use client";

import { useEffect } from "react";

import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";

/** GEN-16: unexpected errors get a message and a way to recover. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto max-w-lg space-y-4 py-12">
      <Alert tone="error" title="Something went wrong">
        The page could not be loaded. Please try again.
      </Alert>
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}
