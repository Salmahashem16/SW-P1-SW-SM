"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { api } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import type { NotificationPage } from "@/lib/types";

const POLL_MS = 60 * 1000;

/** GEN-01: bell with the unread count and the latest notifications. */
export function NotificationBell() {
  const router = useRouter();
  const pathname = usePathname();
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<NotificationPage | null>(null);
  const [loading, setLoading] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // Refresh the count on navigation and every minute.
  useEffect(() => {
    let active = true;
    const loadCount = () =>
      api<{ unreadCount: number }>("/notifications/unread-count")
        .then((res) => active && setUnread(res.unreadCount))
        // Keep the last count; the bell is not critical.
        .catch(() => undefined);
    void loadCount();
    const timer = window.setInterval(() => void loadCount(), POLL_MS);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [pathname]);

  // Close when clicking outside.
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (next) {
      setLoading(true);
      try {
        const page = await api<NotificationPage>("/notifications?limit=5");
        setData(page);
        setUnread(page.unreadCount);
      } catch {
        setData(null);
      } finally {
        setLoading(false);
      }
    }
  };

  const openItem = async (id: string, link: string | null, isRead: boolean) => {
    setOpen(false);
    if (!isRead) {
      setUnread((n) => Math.max(0, n - 1));
      void api(`/notifications/${id}/read`, { method: "PATCH" }).catch(() => undefined);
    }
    router.push(link ?? ROUTES.notifications);
  };

  const markAll = async () => {
    await api("/notifications/read-all", { method: "PATCH" });
    setUnread(0);
    setData((d) => d && { ...d, unreadCount: 0, items: d.items.map((n) => ({ ...n, isRead: true })) });
  };

  return (
    <div className="relative" ref={box}>
      <button
        type="button"
        onClick={toggle}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        className="relative rounded-lg p-2 text-foreground hover:bg-surface"
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-danger px-1 text-center text-[11px] font-bold leading-5 text-white">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-40 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-border bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <p className="font-semibold">Notifications</p>
            {unread > 0 && (
              <button type="button" onClick={markAll} className="text-xs font-medium text-primary hover:underline">
                Mark all as read
              </button>
            )}
          </div>
          {loading ? (
            <p className="px-4 py-6 text-center text-sm text-muted">Loading…</p>
          ) : !data || data.items.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted">No notifications yet</p>
          ) : (
            <ul className="max-h-96 divide-y divide-border overflow-y-auto">
              {data.items.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => openItem(n.id, n.link, n.isRead)}
                    className={`block w-full px-4 py-3 text-left hover:bg-surface ${n.isRead ? "" : "bg-primary/5"}`}
                  >
                    <p className="flex items-center gap-2 text-sm font-medium">
                      {!n.isRead && <span className="h-2 w-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
                      {n.title}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-xs text-muted">{n.message}</p>
                    <p className="mt-1 text-[11px] text-muted">{timeAgo(n.createdAt)}</p>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Link
            href={ROUTES.notifications}
            onClick={() => setOpen(false)}
            className="block border-t border-border px-4 py-2.5 text-center text-sm font-medium text-primary hover:bg-surface"
          >
            See all notifications
          </Link>
        </div>
      )}
    </div>
  );
}
