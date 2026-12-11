"use client";

import { useState } from "react";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
// The "pure" entry doesn't inject Stripe's script on import, so Stripe only
// loads once the user reaches the payment step (not on every bookings visit).
import { loadStripe } from "@stripe/stripe-js/pure";
import type { Stripe } from "@stripe/stripe-js";

import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";

const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? "";
let stripePromise: Promise<Stripe | null> | null = null;
function getStripe() {
  stripePromise ??= loadStripe(publishableKey);
  return stripePromise;
}

export const stripeConfigured = publishableKey.startsWith("pk_test_");

/**
 * PAY-01: Stripe's hosted card field. Card details never touch our servers.
 * A successful result here is not a confirmation: the backend confirms the
 * booking when Stripe's webhook arrives, which the confirmation page waits for.
 */
export default function StripeCardForm({
  clientSecret,
  returnUrl,
  amountLabel,
  disabled,
  onSucceeded,
}: {
  clientSecret: string;
  returnUrl: string;
  amountLabel: string;
  disabled?: boolean;
  onSucceeded: () => void;
}) {
  if (!stripeConfigured) {
    return (
      <Alert tone="error" title="Payments are not configured">
        Set NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_… in frontend/.env.local and restart Next.js.
      </Alert>
    );
  }
  return (
    <Elements key={clientSecret} stripe={getStripe()} options={{ clientSecret }}>
      <CardForm returnUrl={returnUrl} amountLabel={amountLabel} disabled={disabled} onSucceeded={onSucceeded} />
    </Elements>
  );
}

function CardForm({
  returnUrl,
  amountLabel,
  disabled,
  onSucceeded,
}: {
  returnUrl: string;
  amountLabel: string;
  disabled?: boolean;
  onSucceeded: () => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!stripe || !elements || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await stripe.confirmPayment({
        elements,
        confirmParams: { return_url: returnUrl },
        redirect: "if_required",
      });
      if (result.error) {
        setError(result.error.message ?? "The payment didn't go through. You can try again while the hold lasts.");
      } else {
        onSucceeded();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "The payment could not be submitted.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <PaymentElement />
      {error && <Alert tone="error">{error}</Alert>}
      <Button type="submit" className="w-full" loading={submitting} disabled={!stripe || !elements || disabled}>
        Pay {amountLabel}
      </Button>
      <p className="text-xs text-muted">Test mode: use a Stripe test card such as 4242 4242 4242 4242 with any future date and CVC.</p>
    </form>
  );
}
