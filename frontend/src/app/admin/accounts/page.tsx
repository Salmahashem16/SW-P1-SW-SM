import Link from "next/link";
import { Suspense } from "react";

import { DataTable, Td } from "@/components/admin/DataTable";
import { FilterBar } from "@/components/admin/FilterBar";
import { ApiErrorState } from "@/components/auth/Protected";
import { Badge, statusTone } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { TableSkeleton } from "@/components/ui/Loading";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { formatDate, ROLE_LABELS, STATUS_LABELS } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import { serverApi, toQuery } from "@/lib/server-api";
import { USER_ROLES, USER_STATUSES } from "@/lib/types";
import type { AccountRow, Paginated } from "@/lib/types";
import { AccountActions } from "./AccountActions";

export const metadata = { title: "Accounts" };

type Search = Record<string, string | string[] | undefined>;

/** ACC-14 list, ACC-15/16 suspend & reactivate, ACC-07a password reset. */
export default function AccountsPage({ searchParams }: { searchParams: Promise<Search> }) {
  return (
    <>
      <PageHeader
        title="Accounts"
        description="Search users and moderators, suspend or reactivate them, and reset passwords."
        actions={<ButtonLink href={ROUTES.adminCreateModerator}>+ New moderator</ButtonLink>}
      />
      <Suspense fallback={<TableSkeleton />}>
        <FilterBar
          filters={[
            { name: "search", label: "Search", type: "text", placeholder: "Name or email" },
            {
              name: "role",
              label: "Role",
              type: "select",
              options: USER_ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] })),
            },
            {
              name: "status",
              label: "Status",
              type: "select",
              options: USER_STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] })),
            },
          ]}
        />
        <AccountsTable searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function AccountsTable({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const result = await serverApi<Paginated<AccountRow>>(
    `/admin/accounts${toQuery(params, ["search", "role", "status", "page"])}`,
  );
  if (!result.ok) return <ApiErrorState result={result} />;
  const { items, page, totalPages, total } = result.data;

  if (items.length === 0) {
    return <EmptyState title="No accounts found" message="Try a different name, email or filter." />;
  }

  return (
    <div className="space-y-4">
      <DataTable head={["Name", "Role", "Status", "Registered", "Actions"]} caption="Accounts">
        {items.map((a) => (
          <tr key={a.id}>
            <Td>
              <p className="font-medium">{a.name}</p>
              <p className="text-xs text-muted">{a.email}</p>
            </Td>
            <Td>
              {ROLE_LABELS[a.role]}
              {a.providerType && a.providerId && (
                <Link
                  href={`${ROUTES.adminProviders}?type=${a.providerType}&id=${a.providerId}`}
                  className="block text-xs text-primary hover:underline"
                >
                  Manage {a.providerType}
                </Link>
              )}
            </Td>
            <Td>
              <Badge tone={statusTone(a.status)}>{STATUS_LABELS[a.status]}</Badge>
            </Td>
            <Td className="whitespace-nowrap">{formatDate(a.registeredAt)}</Td>
            <Td>
              <AccountActions account={a} />
            </Td>
          </tr>
        ))}
      </DataTable>
      <Pagination page={page} totalPages={totalPages} total={total} basePath={ROUTES.adminAccounts} query={params} />
    </div>
  );
}
