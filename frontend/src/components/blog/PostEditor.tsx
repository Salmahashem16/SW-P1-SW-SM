"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { FormEvent } from "react";

import { refreshBlogCache } from "@/app/blog/actions";
import { api, splitFieldErrors } from "@/lib/api";
import { MAX_TAG_LENGTH, MAX_TAGS, MAX_TITLE_LENGTH } from "@/lib/blog-types";
import type { PostDetail, PostImage, PostStatus } from "@/lib/blog-types";
import { postPath } from "@/lib/routes";
import { rules, validate } from "@/lib/validation";
import { ErrorList } from "../ui/Alert";
import { Button } from "../ui/Button";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { TextAreaField, TextField } from "../ui/FormField";
import { ImageUploader } from "../ui/ImageUploader";
import { Card } from "../ui/PageHeader";
import { useToast } from "../ui/Toast";
import { TagInput } from "./TagInput";

const FIELDS = ["title", "body", "tags"] as const;
type Field = (typeof FIELDS)[number];

/**
 * BLG-01 create (Draft or Publish), BLG-04 edit, BLG-08 tags, BLG-10 images.
 * Pass `post` to edit an existing post.
 */
export function PostEditor({ post }: { post?: PostDetail }) {
  const router = useRouter();
  const toast = useToast();
  const editing = !!post;

  const [title, setTitle] = useState(post?.title ?? "");
  const [body, setBody] = useState(post?.body ?? "");
  const [tags, setTags] = useState<string[]>(post?.tags ?? []);
  const [status, setStatus] = useState<PostStatus>(post?.status ?? "draft");
  const [existing, setExisting] = useState<PostImage[]>(post?.images ?? []);
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [general, setGeneral] = useState<string[]>([]);
  const [saving, setSaving] = useState<PostStatus | null>(null);
  const [removing, setRemoving] = useState<PostImage | null>(null);

  const check = () =>
    validate<Field>({
      title: rules.required(title, "Title") ?? rules.maxLength(title.trim(), MAX_TITLE_LENGTH, "Title"),
      body: rules.required(body, "Body"),
      tags:
        tags.length > MAX_TAGS
          ? `A post can have at most ${MAX_TAGS} tags`
          : tags.some((t) => t.length > MAX_TAG_LENGTH)
            ? `Each tag must be at most ${MAX_TAG_LENGTH} characters`
            : null,
    });

  const save = async (nextStatus: PostStatus) => {
    const found = check();
    setErrors(found);
    setGeneral([]);
    if (Object.keys(found).length) return;

    setSaving(nextStatus);
    try {
      let saved: PostDetail;
      if (!editing) {
        // One multipart request: fields + images (GEN-08).
        const form = new FormData();
        form.append("title", title.trim());
        form.append("body", body.trim());
        form.append("status", nextStatus);
        tags.forEach((tag) => form.append("tags", tag));
        files.forEach((file) => form.append("images", file));
        saved = await api<PostDetail>("/posts", { method: "POST", body: form });
      } else {
        saved = await api<PostDetail>(`/posts/${post.id}`, {
          method: "PATCH",
          body: { title: title.trim(), body: body.trim(), tags, status: nextStatus },
        });
        if (files.length) {
          const form = new FormData();
          files.forEach((file) => form.append("images", file));
          await api(`/posts/${post.id}/images`, { method: "POST", body: form });
        }
      }

      await refreshBlogCache(saved.id, saved.author.id);
      toast.success(
        nextStatus === "published"
          ? editing && post.status === "published"
            ? "Post updated"
            : "Post published"
          : "Draft saved",
      );
      router.push(postPath(saved.id));
      router.refresh();
    } catch (error) {
      const { fieldErrors, general: rest } = splitFieldErrors(error, FIELDS, {
        tags: /tag/i,
      });
      setErrors(fieldErrors);
      setGeneral(rest);
    } finally {
      setSaving(null);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void save(editing ? status : "published");
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      <Card className="space-y-5">
        <TextField
          label="Title"
          required
          value={title}
          maxLength={MAX_TITLE_LENGTH}
          onChange={(e) => setTitle(e.target.value)}
          error={errors.title}
          hint={`${title.trim().length}/${MAX_TITLE_LENGTH} characters`}
        />
        <TextAreaField
          label="Story"
          required
          rows={12}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          error={errors.body}
          placeholder="Where did you go? What should other travellers know?"
        />
        <TagInput tags={tags} onChange={setTags} error={errors.tags} />
      </Card>

      <Card className="space-y-4">
        {existing.length > 0 && (
          <div className="space-y-2">
            <p className="text-sm font-medium">Current images</p>
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {existing.map((image, i) => (
                <li key={image.id} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element -- served by the backend through /api/uploads */}
                  <img src={image.url} alt={`Image ${i + 1}`} className="aspect-square w-full rounded-lg object-cover" />
                  <button
                    type="button"
                    onClick={() => setRemoving(image)}
                    aria-label={`Remove image ${i + 1}`}
                    className="absolute right-1 top-1 rounded-full bg-black/60 px-1.5 text-xs text-white hover:bg-black/80"
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <ImageUploader
          files={files}
          onChange={setFiles}
          max={5}
          existingCount={existing.length}
          label={existing.length ? "Add images" : "Images (optional)"}
        />
      </Card>

      {editing && (
        <Card>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Visibility</legend>
            <div className="flex flex-wrap gap-4 text-sm">
              {(["draft", "published"] as const).map((value) => (
                <label key={value} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="status"
                    value={value}
                    checked={status === value}
                    onChange={() => setStatus(value)}
                  />
                  {value === "draft" ? "Draft (only you can see it)" : "Published (public)"}
                </label>
              ))}
            </div>
          </fieldset>
        </Card>
      )}

      <ErrorList messages={general} />

      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={() => router.back()} disabled={saving !== null}>
          Cancel
        </Button>
        {editing ? (
          <Button type="submit" loading={saving !== null}>
            Save changes
          </Button>
        ) : (
          <>
            <Button variant="secondary" onClick={() => void save("draft")} loading={saving === "draft"} disabled={saving !== null}>
              Save as draft
            </Button>
            <Button type="submit" loading={saving === "published"} disabled={saving !== null}>
              Publish
            </Button>
          </>
        )}
      </div>

      {post && (
        <ConfirmDialog
          open={removing !== null}
          title="Remove this image?"
          message="It will be deleted from the post right away. This cannot be undone."
          confirmLabel="Remove image"
          onConfirm={async () => {
            if (!removing) return;
            const result = await api<{ images: PostImage[] }>(`/posts/${post.id}/images/${removing.id}`, {
              method: "DELETE",
            });
            setExisting(result.images);
            await refreshBlogCache(post.id, post.author.id);
            toast.success("Image removed");
          }}
          onClose={() => setRemoving(null)}
        />
      )}
    </form>
  );
}
