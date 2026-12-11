import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ROUTES } from "@/lib/routes";

export default function NotFound() {
  return (
    <EmptyState
      icon="🧭"
      title="Page not found"
      message="This page doesn't exist or has moved."
      action={<ButtonLink href={ROUTES.home}>Go to home</ButtonLink>}
    />
  );
}
