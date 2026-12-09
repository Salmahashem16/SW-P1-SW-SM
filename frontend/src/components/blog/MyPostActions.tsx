"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { refreshBlogCache } from "@/app/blog/actions";
import { api } from "@/lib/api";
import type { MyPostRow } from "@/lib/blog-types";
import { editPostPath } from "@/lib/routes";
import { useAuth } from "../auth/AuthProvider";
import { Button, ButtonLink } from "../ui/Button";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { useToast } from "../ui/Toast";

/** BLG-04: edit or delete one of your posts (with confirmation, GEN-03). */
export function MyPostActions({ post }: { post: MyPostRow }) {
  const router = useRouter();
  const toast = useToast();
  const { user } = useAuth();
  const [confirm, setConfirm] = useState(false);

  return (
    <div className="flex flex-wrap gap-2">
      <ButtonLink href={editPostPath(post.id)} size="sm" variant="secondary">
        Edit
      </ButtonLink>
      <Button size="sm" variant="ghost" className="text-danger" onClick={() => setConfirm(true)}>
        Delete
      </Button>
      <ConfirmDialog
        open={confirm}
        title={`Delete “${post.title}”?`}
        message="The post, its images, comments and likes will be removed permanently. This cannot be undone."
        confirmLabel="Delete post"
        onConfirm={async () => {
          await api(`/posts/${post.id}`, { method: "DELETE" });
          await refreshBlogCache(post.id, user?.id);
          toast.success("Post deleted");
          router.refresh();
        }}
        onClose={() => setConfirm(false)}
      />
    </div>
  );
}
