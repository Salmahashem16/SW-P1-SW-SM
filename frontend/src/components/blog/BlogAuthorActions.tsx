"use client";

import { usePathname } from "next/navigation";

import { useAuth } from "../auth/AuthProvider";
import { ButtonLink } from "../ui/Button";
import { ROUTES } from "@/lib/routes";

/**
 * "Write a post" / "My posts" for registered users. Guests get a link to
 * log in that comes back here afterwards (ACC-10).
 */
export function BlogAuthorActions() {
  const { user, loading } = useAuth();
  const pathname = usePathname();

  if (loading) return <span className="h-10 w-32 animate-pulse rounded-lg bg-surface" aria-hidden />;

  if (!user) {
    return (
      <ButtonLink href={`${ROUTES.login}?next=${encodeURIComponent(ROUTES.blogNew)}`} variant="secondary">
        Log in to write a post
      </ButtonLink>
    );
  }
  if (user.role !== "registeredUser") return null;

  return (
    <>
      {pathname !== ROUTES.myPosts && (
        <ButtonLink href={ROUTES.myPosts} variant="secondary">
          My posts
        </ButtonLink>
      )}
      <ButtonLink href={ROUTES.blogNew}>+ Write a post</ButtonLink>
    </>
  );
}
