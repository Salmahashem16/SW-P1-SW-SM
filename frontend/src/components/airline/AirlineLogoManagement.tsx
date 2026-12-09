"use client";

import { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";

import { api, ApiError } from "@/lib/api";
import { useToast } from "@/components/ui/Toast";
import { ImageUploader } from "@/components/ui/ImageUploader";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

import type { AirlineDetails } from "@/lib/flight-types";

function errorMessage(error: unknown) {
  return error instanceof ApiError
    ? error.messages.join(". ")
    : error instanceof Error
      ? error.message
      : "Something went wrong.";
}

function validLogo(value: string) {
  if (value.startsWith("/") && !value.startsWith("//")) {
    return true;
  }

  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol);
  } catch {
    return false;
  }
}

export default function AirlineLogoManagement({
  airline,
}: {
  airline: AirlineDetails;
}) {
  const router = useRouter();
  const toast = useToast();

  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);

  async function uploadLogo() {
    if (busy || files.length !== 1) {
      return;
    }

    setBusy(true);
    setError("");

    try {
      const form = new FormData();

      form.append("logo", files[0]);

      await api(`/airlines/${airline._id}/logo`, {
        method: "POST",
        body: form,
      });

      setFiles([]);

      toast.success("Airline logo uploaded successfully.");

      router.refresh();
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function removeLogo() {
    await api(`/airlines/${airline._id}/logo`, {
      method: "DELETE",
    });

    toast.success("Airline logo removed successfully.");

    setFiles([]);
    setError("");

    router.refresh();
  }

  return (
    <section className="space-y-5 rounded-xl border border-border bg-white p-6 shadow-sm">
      <div>
        <h2 className="text-2xl font-bold">
          Airline logo
        </h2>

        <p className="mt-1 text-sm text-slate-500">
          Upload, replace or remove your airline logo.
        </p>
      </div>

      {airline.logo && validLogo(airline.logo) ? (
        <div className="flex flex-wrap items-center gap-5 rounded-lg border border-border p-4">
          <Image
            src={airline.logo}
            alt={`${airline.name} logo`}
            width={112}
            height={112}
            unoptimized
            className="h-28 w-28 rounded-lg object-contain"
          />

          <div className="space-y-2">
            <p className="font-medium">
              Current logo
            </p>

            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmRemove(true)}
              className="rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
            >
              Remove logo
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-lg bg-slate-50 p-5 text-sm text-slate-500">
          No airline logo has been uploaded.
        </div>
      )}

      <fieldset disabled={busy} className="space-y-4">
        <ImageUploader
          files={files}
          onChange={setFiles}
          max={1}
          label="Select airline logo"
        />

        <p className="text-xs text-slate-500">
          Uploading a new logo will replace the current one.
        </p>

        {error && (
          <p
            role="alert"
            className="rounded-lg bg-red-50 p-3 text-sm text-red-700"
          >
            {error}
          </p>
        )}

        <button
          type="button"
          disabled={busy || files.length !== 1}
          onClick={() => void uploadLogo()}
          className="rounded-lg bg-primary px-5 py-3 font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy
            ? "Uploading..."
            : airline.logo
              ? "Replace logo"
              : "Upload logo"}
        </button>
      </fieldset>

      <ConfirmDialog
        open={confirmRemove}
        title="Remove airline logo?"
        message="This will remove the current logo from your airline profile and public flight details."
        confirmLabel="Remove logo"
        tone="danger"
        onConfirm={removeLogo}
        onClose={() => setConfirmRemove(false)}
      />
    </section>
  );
}