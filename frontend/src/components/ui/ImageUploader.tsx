"use client";

import { useEffect, useMemo, useState } from "react";

/**
 * GEN-08: pick JPG/PNG images, max 5 MB each, up to `max` (5 per post,
 * activity or hotel; 1 for an airline logo). Checks run before upload;
 * the backend checks again.
 *
 *   const [files, setFiles] = useState<File[]>([]);
 *   <ImageUploader files={files} onChange={setFiles} max={5} />
 *   // then: const form = new FormData(); files.forEach(f => form.append("images", f));
 */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ACCEPTED = ["image/jpeg", "image/png"];

export function ImageUploader({
  files,
  onChange,
  max = 5,
  existingCount = 0,
  label = "Images",
}: {
  files: File[];
  onChange: (files: File[]) => void;
  max?: number;
  /** Images the item already has, so the limit covers old + new. */
  existingCount?: number;
  label?: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((url) => URL.revokeObjectURL(url)), [previews]);

  const remaining = max - existingCount - files.length;

  const add = (list: FileList | null) => {
    if (!list) return;
    const picked = Array.from(list);
    const problems: string[] = [];
    const valid = picked.filter((f) => {
      if (!ACCEPTED.includes(f.type)) {
        problems.push(`${f.name} must be a JPG or PNG image`);
        return false;
      }
      if (f.size > MAX_IMAGE_BYTES) {
        problems.push(`${f.name} is larger than 5 MB`);
        return false;
      }
      return true;
    });
    if (valid.length > remaining) {
      problems.push(`You can add at most ${max} image${max === 1 ? "" : "s"}`);
      valid.splice(Math.max(remaining, 0));
    }
    setError(problems.length ? problems.join(". ") : null);
    if (valid.length) onChange([...files, ...valid]);
  };

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{label}</p>
      <label
        className={`flex cursor-pointer flex-col items-center rounded-lg border-2 border-dashed px-4 py-6 text-center text-sm ${remaining <= 0 ? "cursor-not-allowed opacity-50" : "border-border hover:border-primary"}`}
      >
        <span className="font-medium text-primary">Choose image{max === 1 ? "" : "s"}</span>
        <span className="mt-1 text-xs text-muted">
          JPG or PNG, max 5 MB each, {max === 1 ? "1 image" : `up to ${max}`}
        </span>
        <input
          type="file"
          accept="image/jpeg,image/png"
          multiple={max > 1}
          disabled={remaining <= 0}
          className="sr-only"
          onChange={(e) => {
            add(e.target.files);
            e.target.value = "";
          }}
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {files.length > 0 && (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {files.map((file, i) => (
            <li key={`${file.name}-${i}`} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element -- local preview of a picked file */}
              <img src={previews[i]} alt={file.name} className="aspect-square w-full rounded-lg object-cover" />
              <button
                type="button"
                aria-label={`Remove ${file.name}`}
                onClick={() => onChange(files.filter((_, j) => j !== i))}
                className="absolute right-1 top-1 rounded-full bg-black/60 px-1.5 text-xs text-white"
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
