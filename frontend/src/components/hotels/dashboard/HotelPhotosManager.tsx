"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ImageUploader } from "@/components/ui/ImageUploader";
import { useToast } from "@/components/ui/Toast";
import { api, ApiError } from "@/lib/api";
import type { HotelPhoto } from "@/lib/hotel-types";

const MAX_PHOTOS = 5;

/** HTL-01 + GEN-08: upload (JPG/PNG, 5 MB, max 5) and remove hotel photos. */
export function HotelPhotosManager({ hotelId, photos }: { hotelId: string; photos: HotelPhoto[] }) {
  const router = useRouter();
  const toast = useToast();
  const [files, setFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState<HotelPhoto | null>(null);

  const upload = async () => {
    const form = new FormData();
    files.forEach((file) => form.append("photos", file));
    setUploading(true);
    try {
      await api(`/hotels/${hotelId}/photos`, { method: "POST", body: form });
      toast.success(files.length === 1 ? "Photo uploaded" : `${files.length} photos uploaded`);
      setFiles([]);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const remove = async () => {
    if (!removing) return;
    // Errors are shown inside the dialog (it stays open).
    await api(`/hotels/${hotelId}/photos/${removing.id}`, { method: "DELETE" });
    toast.success("Photo removed");
    router.refresh();
  };

  return (
    <div className="space-y-4">
      {photos.length > 0 ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {photos.map((photo, i) => (
            <li key={photo.id} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element -- served by the backend uploads folder */}
              <img src={photo.url} alt={`Hotel photo ${i + 1}`} className="aspect-square w-full rounded-lg object-cover" />
              <button
                type="button"
                onClick={() => setRemoving(photo)}
                aria-label={`Remove photo ${i + 1}`}
                className="absolute right-1 top-1 rounded-full bg-black/60 px-2 py-0.5 text-xs text-white hover:bg-danger"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">No photos yet. Guests see photos on your hotel page.</p>
      )}

      {photos.length < MAX_PHOTOS && (
        <>
          <ImageUploader
            files={files}
            onChange={setFiles}
            max={MAX_PHOTOS}
            existingCount={photos.length}
            label="Add photos"
          />
          {files.length > 0 && (
            <div className="flex justify-end">
              <Button onClick={upload} loading={uploading}>
                Upload {files.length} photo{files.length === 1 ? "" : "s"}
              </Button>
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={removing !== null}
        title="Remove this photo?"
        message="It will no longer be shown on your hotel page."
        confirmLabel="Remove"
        onConfirm={remove}
        onClose={() => setRemoving(null)}
      />
    </div>
  );
}
