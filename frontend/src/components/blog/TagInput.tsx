"use client";

import { useId, useState } from "react";
import type { KeyboardEvent } from "react";

import { MAX_TAG_LENGTH, MAX_TAGS } from "@/lib/blog-types";

/**
 * BLG-08: up to 5 tags, max 30 characters each. Type a tag and press Enter
 * or a comma. Tags are stored lower-case and without duplicates, like the
 * backend does.
 */
export function TagInput({
  tags,
  onChange,
  error,
}: {
  tags: string[];
  onChange: (tags: string[]) => void;
  error?: string;
}) {
  const id = useId();
  const [draft, setDraft] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const full = tags.length >= MAX_TAGS;

  const add = (raw: string) => {
    const tag = raw.trim().toLowerCase().replace(/^#/, "");
    if (!tag) return;
    if (tag.length > MAX_TAG_LENGTH) {
      setLocalError(`Each tag must be at most ${MAX_TAG_LENGTH} characters`);
      return;
    }
    if (tags.includes(tag)) {
      setLocalError(`"${tag}" is already added`);
      setDraft("");
      return;
    }
    if (full) {
      setLocalError(`A post can have at most ${MAX_TAGS} tags`);
      return;
    }
    onChange([...tags, tag]);
    setDraft("");
    setLocalError(null);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      add(draft);
    } else if (e.key === "Backspace" && !draft && tags.length) {
      onChange(tags.slice(0, -1));
    }
  };

  const message = localError ?? error;

  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium">
        Tags <span className="font-normal text-muted">(optional)</span>
      </label>
      <div
        className={`flex flex-wrap items-center gap-1.5 rounded-lg border bg-white px-2 py-1.5 focus-within:ring-2 ${message ? "border-danger focus-within:ring-danger/30" : "border-border focus-within:border-primary focus-within:ring-primary/30"}`}
      >
        {tags.map((tag) => (
          <span key={tag} className="inline-flex items-center gap-1 rounded-full bg-primary/10 py-0.5 pl-2.5 pr-1 text-xs font-medium text-primary-dark">
            #{tag}
            <button
              type="button"
              onClick={() => onChange(tags.filter((t) => t !== tag))}
              aria-label={`Remove tag ${tag}`}
              className="rounded-full px-1 hover:bg-primary/20"
            >
              ✕
            </button>
          </span>
        ))}
        <input
          id={id}
          value={draft}
          disabled={full}
          maxLength={MAX_TAG_LENGTH + 1}
          onChange={(e) => {
            setDraft(e.target.value.replace(",", ""));
            setLocalError(null);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => add(draft)}
          placeholder={full ? "Tag limit reached" : tags.length ? "Add another…" : "e.g. egypt, food"}
          aria-invalid={message ? true : undefined}
          aria-describedby={`${id}-help`}
          className="min-w-32 flex-1 border-0 bg-transparent px-1 py-1 text-sm outline-none placeholder:text-muted disabled:cursor-not-allowed"
        />
      </div>
      <p id={`${id}-help`} role={message ? "alert" : undefined} className={`text-xs ${message ? "text-danger" : "text-muted"}`}>
        {message ?? `Press Enter or comma to add. ${tags.length}/${MAX_TAGS} tags, max ${MAX_TAG_LENGTH} characters each.`}
      </p>
    </div>
  );
}
