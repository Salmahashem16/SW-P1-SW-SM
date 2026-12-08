import Link from "next/link";

/**
 * GEN-05: page links for lists of 10. Works in Server and Client
 * Components; it keeps the other query parameters (filters) in the URL.
 *
 *   <Pagination page={data.page} totalPages={data.totalPages}
 *     basePath="/admin/accounts" query={searchParams} />
 *
 * For client-side lists, pass onPageChange instead of basePath.
 */
export function Pagination({
  page,
  totalPages,
  total,
  basePath,
  query = {},
  onPageChange,
}: {
  page: number;
  totalPages: number;
  total?: number;
  basePath?: string;
  query?: Record<string, string | string[] | undefined>;
  onPageChange?: (page: number) => void;
}) {
  if (totalPages <= 1) return null;

  const href = (target: number) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      const single = Array.isArray(value) ? value[0] : value;
      if (single && key !== "page") params.set(key, single);
    }
    params.set("page", String(target));
    return `${basePath}?${params.toString()}`;
  };

  const pages = pageWindow(page, totalPages);
  const item =
    "inline-flex h-9 min-w-9 items-center justify-center rounded-lg border px-3 text-sm";

  const renderTarget = (target: number, label: string, disabled: boolean, current = false) => {
    const cls = `${item} ${current ? "border-primary bg-primary text-white" : "border-border bg-white hover:bg-surface"} ${disabled ? "pointer-events-none opacity-40" : ""}`;
    if (onPageChange) {
      return (
        <button
          key={label}
          type="button"
          className={cls}
          disabled={disabled}
          aria-current={current ? "page" : undefined}
          onClick={() => onPageChange(target)}
        >
          {label}
        </button>
      );
    }
    return (
      <Link
        key={label}
        href={href(target)}
        className={cls}
        aria-current={current ? "page" : undefined}
        aria-disabled={disabled || undefined}
      >
        {label}
      </Link>
    );
  };

  return (
    <nav aria-label="Pagination" className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted">
        Page {page} of {totalPages}
        {total !== undefined && ` · ${total} results`}
      </p>
      <div className="flex flex-wrap gap-1">
        {renderTarget(page - 1, "‹ Prev", page <= 1)}
        {pages.map((p, i) =>
          p === "…" ? (
            <span key={`gap-${i}`} className="px-2 py-2 text-sm text-muted">
              …
            </span>
          ) : (
            renderTarget(p, String(p), false, p === page)
          ),
        )}
        {renderTarget(page + 1, "Next ›", page >= totalPages)}
      </div>
    </nav>
  );
}

function pageWindow(page: number, total: number): (number | "…")[] {
  const set = new Set([1, total, page - 1, page, page + 1]);
  const pages = [...set].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const result: (number | "…")[] = [];
  pages.forEach((p, i) => {
    if (i > 0 && p - pages[i - 1] > 1) result.push("…");
    result.push(p);
  });
  return result;
}
