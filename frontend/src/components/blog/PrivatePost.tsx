"use client";

import { useEffect, useState } from "react";

import { api, ApiError } from "@/lib/api";
import type { PostDetail } from "@/lib/blog-types";
import { ROUTES } from "@/lib/routes";
import { useAuth } from "../auth/AuthProvider";
import { ButtonLink } from "../ui/Button";
import { EmptyState } from "../ui/EmptyState";
import { LoadingState } from "../ui/Loading";
import { PostView } from "./PostView";

/**
 * A post that guests can't see: the viewer's own draft, or a post an admin
 * hid (visible to its author and admins only, GEN-10). Loaded with the
 * viewer's login; anyone else gets "not found".
 */
export function PrivatePost({ id }: { id: string }) {
  const { user, loading } = useAuth();
  const [post, setPost] = useState<PostDetail | null>(null);
  const [fetched, setFetched] = useState<"loading" | "ready" | "missing" | "error">("loading");
  // Guests can never see a private post, so there is nothing to load.
  const state = !loading && !user ? "missing" : fetched;

  useEffect(() => {
    if (loading || !user) return;
    let active = true;
    api<PostDetail>(`/posts/${id}`)
      .then((data) => {
        if (!active) return;
        setPost(data);
        setFetched("ready");
      })
      .catch((error) => {
        if (!active) return;
        setFetched(error instanceof ApiError && error.status === 404 ? "missing" : "error");
      });
    return () => {
      active = false;
    };
  }, [id, user, loading]);

  if (state === "loading") return <LoadingState label="Loading post…" />;

  if (state === "ready" && post) {
    const hiddenByAdmin = post.status === "published";
    return (
      <PostView
        post={post}
        notice={
          hiddenByAdmin
            ? post.isAuthor
              ? "An admin has hidden this post after a report. Only you and admins can see it."
              : "This post is hidden from the public after a report."
            : undefined
        }
      />
    );
  }

  return (
    <EmptyState
      icon="📝"
      title={state === "error" ? "Could not load this post" : "Post not found"}
      message={
        state === "error"
          ? "The server is not responding. Please try again."
          : "This post doesn't exist, was removed, or isn't published."
      }
      action={
        <ButtonLink href={ROUTES.blog} variant="secondary">
          Back to the blog
        </ButtonLink>
      }
    />
  );
}
