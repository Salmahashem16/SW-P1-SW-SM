"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { Alert, ErrorList } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { SelectField, TextField } from "@/components/ui/FormField";
import { useToast } from "@/components/ui/Toast";
import { formatDateTime } from "@/lib/format";
import { api } from "@/lib/api";
import type { ProviderType } from "@/lib/types";
import { rules } from "@/lib/validation";

interface ProviderResult {
  message: string;
  provider: { id: string; type: ProviderType; name: string; isActive: boolean; deactivatedAt: string | null };
}

export function ProviderStatusForm() {
  const params = useSearchParams();
  const toast = useToast();
  const [type, setType] = useState<ProviderType>(params.get("type") === "airline" ? "airline" : "hotel");
  const [id, setId] = useState(params.get("id") ?? "");
  const [idError, setIdError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"deactivate" | "reactivate" | null>(null);
  const [result, setResult] = useState<ProviderResult | null>(null);
  const [general, setGeneral] = useState<string[]>([]);

  const label = type === "hotel" ? "Hotel" : "Airline";

  const open = (action: "deactivate" | "reactivate") => {
    const problem = rules.objectId(id, `${label} ID`);
    setIdError(problem);
    setGeneral([]);
    if (!problem) setDialog(action);
  };

  const run = async (action: "deactivate" | "reactivate", reason: string) => {
    const res = await api<ProviderResult>(`/admin/providers/${type}/${id.trim()}/${action}`, {
      method: "PATCH",
      body: action === "deactivate" && reason ? { reason } : {},
    });
    setResult(res);
    toast.success(res.message);
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
        <SelectField label="Type" value={type} onChange={(e) => setType(e.target.value as ProviderType)}>
          <option value="hotel">Hotel</option>
          <option value="airline">Airline</option>
        </SelectField>
        <TextField
          label={`${label} ID`}
          required
          value={id}
          onChange={(e) => setId(e.target.value)}
          error={idError ?? undefined}
          hint="Tip: open a moderator in Accounts and click “Manage hotel/airline” to fill this in."
        />
      </div>
      <ErrorList messages={general} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={() => open("reactivate")}>
          Reactivate
        </Button>
        <Button variant="danger" onClick={() => open("deactivate")}>
          Deactivate
        </Button>
      </div>

      {result && (
        <Alert tone={result.provider.isActive ? "success" : "warning"} title={result.provider.name}>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={result.provider.isActive ? "success" : "danger"}>
              {result.provider.isActive ? "Active" : "Deactivated"}
            </Badge>
            {result.provider.deactivatedAt && !result.provider.isActive && (
              <span className="text-xs">since {formatDateTime(result.provider.deactivatedAt)}</span>
            )}
          </div>
        </Alert>
      )}

      <ConfirmDialog
        open={dialog === "deactivate"}
        title={`Deactivate this ${type}?`}
        message="It will be hidden from search and can't be booked. Existing confirmed bookings remain valid. Its moderators will be notified."
        confirmLabel="Deactivate"
        reasonLabel="Reason"
        onConfirm={(reason) => run("deactivate", reason)}
        onClose={() => setDialog(null)}
      />
      <ConfirmDialog
        open={dialog === "reactivate"}
        title={`Reactivate this ${type}?`}
        message="It will appear in search and can be booked again."
        confirmLabel="Reactivate"
        tone="primary"
        onConfirm={(reason) => run("reactivate", reason)}
        onClose={() => setDialog(null)}
      />
    </div>
  );
}
