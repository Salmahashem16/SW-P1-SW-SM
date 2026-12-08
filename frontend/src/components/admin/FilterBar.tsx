"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import type { FormEvent, ReactNode } from "react";

import { Button } from "../ui/Button";
import { SelectField, TextField } from "../ui/FormField";

export type FilterDef =
  | { name: string; label: string; type: "text" | "date"; placeholder?: string }
  | { name: string; label: string; type: "select"; options: { value: string; label: string }[] };

/**
 * Filters for server-rendered lists: writes them to the URL, which makes
 * the page re-render on the server (Dynamic SSR). Resets to page 1.
 */
export function FilterBar({ filters, extra }: { filters: FilterDef[]; extra?: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(filters.map((f) => [f.name, params.get(f.name) ?? ""])),
  );

  const apply = (next: Record<string, string>) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(next)) {
      if (value.trim()) query.set(key, value.trim());
    }
    const qs = query.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    apply(values);
  };

  const clear = () => {
    const empty = Object.fromEntries(filters.map((f) => [f.name, ""]));
    setValues(empty);
    apply(empty);
  };

  const active = filters.some((f) => params.get(f.name));

  return (
    <form onSubmit={submit} className="mb-4 rounded-xl border border-border bg-white p-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {filters.map((f) =>
          f.type === "select" ? (
            <SelectField
              key={f.name}
              label={f.label}
              value={values[f.name]}
              onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}
            >
              <option value="">All</option>
              {f.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </SelectField>
          ) : (
            <TextField
              key={f.name}
              label={f.label}
              type={f.type === "date" ? "date" : "search"}
              placeholder={f.type === "text" ? f.placeholder : undefined}
              value={values[f.name]}
              onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}
            />
          ),
        )}
      </div>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        {extra}
        {active && (
          <Button variant="ghost" onClick={clear}>
            Clear filters
          </Button>
        )}
        <Button type="submit">Apply</Button>
      </div>
    </form>
  );
}
