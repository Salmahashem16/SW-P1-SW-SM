"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";

import { api, ApiError } from "@/lib/api";
import { MAX_COMMENT_LENGTH } from "@/lib/blog-types";
import type { CommentView } from "@/lib/blog-types";
import { timeAgo } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import type { Paginated } from "@/lib/types";
import { useAuth } from "../auth/AuthProvider";
import { ErrorList } from "../ui/Alert";
import { Button, ButtonLink } from "../ui/Button";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { EmptyState } from "../ui/EmptyState";
import { TextAreaField } from "../ui/FormField";
import { Spinner } from "../ui/Loading";
import { Pagination } from "../ui/Pagination";
import { ReportButton } from "../ui/ReportButton";
import { useToast } from "../ui/Toast";
import { AuthorLink } from "./PostCard";

function commentError(body: string): string | null {
  const text = body.trim();
  if (!text) return "Comment cannot be empty";
  if (text.length > MAX_COMMENT_LENGTH) return `Comment must be at most ${MAX_COMMENT_LENGTH} characters`;
  return null;
}

/**
 * BLG-05: comments in chronological order, 10 per page (GEN-05).
 * BLG-07: edit or delete your own comments. GEN-09: report others'.
 */
export function Comments({ postId, onCountChange }: { postId: string; onCountChange: (delta: number) => void }) {
  const { user } = useAuth();
  const pathname = usePathname();
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paginated<CommentView> | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Bumped to re-read the current page after adding, editing or deleting.
  const [version, setVersion] = useState(0);
  const load = useCallback((target: number) => {
    if (target === page) setVersion((v) => v + 1);
    else setPage(target);
  }, [page]);

  const viewerId = user?.id;
  useEffect(() => {
    let active = true;
    api<Paginated<CommentView>>(`/posts/${postId}/comments?page=${page}`)
      .then((result) => {
        if (!active) return;
        // A deleted last comment can leave an empty page: step back.
        if (result.items.length === 0 && page > 1) {
          setPage(page - 1);
          return;
        }
        setLoadError(null);
        setData(result);
      })
      .catch((error) => {
        if (active) setLoadError(error instanceof ApiError ? error.message : "Could not load comments");
      });
    return () => {
      active = false;
    };
  }, [postId, page, version, viewerId]);

  return (
    <section aria-labelledby="comments-title" className="space-y-4">
      <h2 id="comments-title" className="text-xl font-semibold">
        Comments
      </h2>

      {user?.role === "registeredUser" ? (
        <NewComment
          postId={postId}
          onAdded={() => {
            onCountChange(1);
            // New comments go last (oldest first): jump to the last page.
            const last = data ? Math.max(1, Math.ceil((data.total + 1) / data.limit)) : 1;
            if (last === page) void load(page);
            else setPage(last);
          }}
        />
      ) : !user ? (
        <div className="rounded-xl border border-dashed border-border bg-white p-4 text-sm text-muted">
          <ButtonLink href={`${ROUTES.login}?next=${encodeURIComponent(pathname)}`} size="sm" variant="secondary">
            Log in to comment
          </ButtonLink>
        </div>
      ) : null}

      {loadError ? (
        <ErrorList messages={[loadError]} />
      ) : !data ? (
        <div className="flex justify-center py-6">
          <Spinner />
        </div>
      ) : data.items.length === 0 ? (
        <EmptyState icon="💬" title="No comments yet" message="Start the conversation." />
      ) : (
        <>
          <ul className="space-y-3">
            {data.items.map((comment) => (
              <CommentItem
                key={comment.id}
                comment={comment}
                onChanged={() => void load(page)}
                onDeleted={() => {
                  onCountChange(-1);
                  void load(page);
                }}
              />
            ))}
          </ul>
          <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onPageChange={setPage} />
        </>
      )}
    </section>
  );
}

function NewComment({ postId, onAdded }: { postId: string; onAdded: () => void }) {
  const toast = useToast();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const problem = commentError(body);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      await api(`/posts/${postId}/comments`, { method: "POST", body: { body: body.trim() } });
      setBody("");
      toast.success("Comment added");
      onAdded();
    } catch (err) {
      setError(err instanceof ApiError ? err.messages.join(". ") : "Could not add your comment");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-2 rounded-xl border border-border bg-white p-4" noValidate>
      <TextAreaField
        label="Add a comment"
        value={body}
        onChange={(e) => {
          setBody(e.target.value);
          if (error) setError(null);
        }}
        maxLength={MAX_COMMENT_LENGTH}
        error={error ?? undefined}
        hint={`${body.trim().length}/${MAX_COMMENT_LENGTH} characters`}
      />
      <div className="flex justify-end">
        <Button type="submit" loading={busy} size="sm">
          Post comment
        </Button>
      </div>
    </form>
  );
}

function CommentItem({
  comment,
  onChanged,
  onDeleted,
}: {
  comment: CommentView;
  onChanged: () => void;
  onDeleted: () => void;
}) {
  const { user } = useAuth();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(comment.body);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const mine = !!user && comment.author.id === user.id;
  const edited = new Date(comment.updatedAt).getTime() - new Date(comment.createdAt).getTime() > 1000;

  const save = async () => {
    const problem = commentError(draft);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      await api(`/comments/${comment.id}`, { method: "PATCH", body: { body: draft.trim() } });
      setEditing(false);
      toast.success("Comment updated");
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.messages.join(". ") : "Could not save your comment");
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="rounded-xl border border-border bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="text-sm">
          <AuthorLink author={comment.author} />
          <span className="text-muted">
            {" "}
            · <time dateTime={comment.createdAt}>{timeAgo(comment.createdAt)}</time>
            {edited && " · edited"}
          </span>
        </p>
        {!editing && (
          <div className="flex gap-1">
            {mine ? (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setDraft(comment.body);
                    setEditing(true);
                  }}
                >
                  Edit
                </Button>
                <Button variant="ghost" size="sm" className="text-danger" onClick={() => setConfirmDelete(true)}>
                  Delete
                </Button>
              </>
            ) : (
              <ReportButton targetType="comment" targetId={comment.id} authorId={comment.author.id} />
            )}
          </div>
        )}
      </div>

      {editing ? (
        <div className="mt-2 space-y-2">
          <TextAreaField
            label="Edit comment"
            value={draft}
            maxLength={MAX_COMMENT_LENGTH}
            onChange={(e) => {
              setDraft(e.target.value);
              if (error) setError(null);
            }}
            error={error ?? undefined}
            hint={`${draft.trim().length}/${MAX_COMMENT_LENGTH} characters`}
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setEditing(false)} disabled={busy}>
              Cancel
            </Button>
            <Button size="sm" onClick={save} loading={busy}>
              Save
            </Button>
          </div>
        </div>
      ) : (
        <p className="mt-2 whitespace-pre-line break-words text-sm">{comment.body}</p>
      )}

      <ConfirmDialog
        open={confirmDelete}
        title="Delete your comment?"
        message="This cannot be undone."
        confirmLabel="Delete comment"
        onConfirm={async () => {
          await api(`/comments/${comment.id}`, { method: "DELETE" });
          toast.success("Comment deleted");
          onDeleted();
        }}
        onClose={() => setConfirmDelete(false)}
      />
    </li>
  );
}
