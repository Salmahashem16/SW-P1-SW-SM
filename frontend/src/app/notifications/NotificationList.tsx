"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { ErrorList } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { TableSkeleton } from "@/components/ui/Loading";
import { Pagination } from "@/components/ui/Pagination";
import { useToast } from "@/components/ui/Toast";
import { api, ApiError } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import type { NotificationPage } from "@/lib/types";

export function NotificationList() {
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [data, setData] = useState<NotificationPage | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);

  // Called from event handlers: show the loading state, then refetch.
  const go = (next: { page?: number; unreadOnly?: boolean; reload?: boolean }) => {
    setLoading(true);
    setErrors([]);
    if (next.page !== undefined) setPage(next.page);
    if (next.unreadOnly !== undefined) setUnreadOnly(next.unreadOnly);
    if (next.reload) setReloadKey((k) => k + 1);
  };

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({ page: String(page) });
    if (unreadOnly) query.set("unreadOnly", "true");
    api<NotificationPage>(`/notifications?${query}`)
      .then((res) => active && setData(res))
      .catch((e) => active && setErrors(e instanceof ApiError ? e.messages : ["Could not load notifications"]))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [page, unreadOnly, reloadKey]);

  const markRead = async (id: string) => {
    try {
      await api(`/notifications/${id}/read`, { method: "PATCH" });
      setData((d) =>
        d && {
          ...d,
          unreadCount: Math.max(0, d.unreadCount - 1),
          items: d.items.map((n) => (n.id === id ? { ...n, isRead: true } : n)),
        },
      );
    } catch {
      toast.error("Could not mark it as read");
    }
  };

  const markAll = async () => {
    try {
      await api("/notifications/read-all", { method: "PATCH" });
      toast.success("All notifications marked as read");
      go({ reload: true });
    } catch {
      toast.error("Could not mark notifications as read");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-border bg-white p-1 text-sm">
          {[
            { value: false, label: "All" },
            { value: true, label: `Unread${data ? ` (${data.unreadCount})` : ""}` },
          ].map((tab) => (
            <button
              key={String(tab.value)}
              type="button"
              aria-pressed={unreadOnly === tab.value}
              onClick={() => go({ unreadOnly: tab.value, page: 1 })}
              className={`rounded-md px-3 py-1.5 font-medium ${unreadOnly === tab.value ? "bg-primary text-white" : "hover:bg-surface"}`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <Button variant="secondary" size="sm" onClick={markAll} disabled={!data || data.unreadCount === 0}>
          Mark all as read
        </Button>
      </div>

      <ErrorList messages={errors} />

      {loading && !data ? (
        <TableSkeleton />
      ) : data && data.items.length === 0 ? (
        <EmptyState
          icon="🔔"
          title={unreadOnly ? "You're all caught up" : "No notifications yet"}
          message="We'll let you know about bookings, refunds, schedule changes and account updates."
        />
      ) : (
        data && (
          <ul className={`divide-y divide-border overflow-hidden rounded-xl border border-border bg-white ${loading ? "opacity-60" : ""}`}>
            {data.items.map((n) => (
              <li key={n.id} className={`flex gap-3 px-4 py-4 sm:px-5 ${n.isRead ? "" : "bg-primary/5"}`}>
                <span
                  className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${n.isRead ? "bg-transparent" : "bg-primary"}`}
                  aria-label={n.isRead ? undefined : "Unread"}
                />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{n.title}</p>
                  <p className="mt-0.5 text-sm text-muted">{n.message}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
                    <span className="text-muted">{formatDateTime(n.createdAt)}</span>
                    {n.link && (
                      <Link
                        href={n.link}
                        onClick={() => !n.isRead && void markRead(n.id)}
                        className="font-medium text-primary hover:underline"
                      >
                        View details
                      </Link>
                    )}
                    {!n.isRead && (
                      <button type="button" onClick={() => markRead(n.id)} className="font-medium text-muted hover:text-foreground">
                        Mark as read
                      </button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )
      )}

      {data && (
        <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onPageChange={(p) => go({ page: p })} />
      )}
    </div>
  );
}
