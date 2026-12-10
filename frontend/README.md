# Frontend (Next.js)

Milestone 2 frontend for SW-P1. Next.js (App Router, TypeScript) + Tailwind CSS.

## Run it

1. Start the backend first (`cd backend && npm run start:dev`, port 4000).
2. In another terminal:

   ```bash
   cd frontend
   npm install
   cp .env.example .env.local   # BACKEND_URL=http://localhost:4000
   npm run dev                  # http://localhost:3000
   ```

The browser only talks to `http://localhost:3000`. Every `/api/*` request is
forwarded to the backend (`next.config.ts` → `rewrites`), so the httpOnly login
cookies just work and no CORS setup is needed.

## How the app is organised

| Folder | What's there |
|---|---|
| `src/app/` | Pages (one folder per route) |
| `src/components/ui/` | Shared UI: buttons, form fields, dialogs, pagination, toasts… |
| `src/components/auth/` | `AuthProvider` / `useAuth()`, `Protected` route guard |
| `src/components/layout/` | Header (menu per role, notification bell), footer |
| `src/lib/` | API helpers, types, shared routes, validation, formatting |

## Rules for every member

- **Routes:** use `ROUTES` from `src/lib/routes.ts` for links. Add your page paths there.
- **Calling the API:**
  - Client Components: `api()` from `src/lib/api.ts`. It sends the cookies, refreshes an expired session once, and throws `ApiError` with the backend's messages.
  - Server Components (Dynamic SSR pages): `serverApi()` from `src/lib/server-api.ts`, inside a `<Suspense>`. If it fails, render `<ApiErrorState result={result} />`.
  - Never put tokens in `localStorage` / `sessionStorage` (ACC-19).
- **Current user:** `const { user } = useAuth()` in Client Components. For protected pages wrap the content in `<Protected roles={["registeredUser"]}>…</Protected>`. It shows the login page, a "no access" message or your content. The backend still checks everything (GEN-13).
- **Use the shared components** so all pages look and behave the same (GEN-02/03/04/05/16/17):

  | Need | Component |
  |---|---|
  | Form field with its own error message | `TextField`, `SelectField`, `TextAreaField` |
  | Form-level error / success | `ErrorList`, `Alert` |
  | "Are you sure?" before delete / cancel | `ConfirmDialog` |
  | Empty list / no search results | `EmptyState` |
  | Lists longer than 10 | `Pagination` (server pages: `basePath` + `query`; client lists: `onPageChange`) |
  | Loading | `LoadingState`, `TableSkeleton`, `Button loading` |
  | Success / error after an action | `useToast()` |
  | Image upload (JPG/PNG, 5 MB, max 5) | `ImageUploader` (GEN-08) |
  | Report a post/comment/review/itinerary | `ReportButton` (GEN-09) |
  | Page title | `PageHeader`, `Card` |
  | Status pill | `Badge` + `statusTone()` |
  | Admin-style table + URL filters | `DataTable`, `FilterBar` |

- **Colours:** use the theme names in `src/app/globals.css` (`bg-primary`, `text-muted`, `border-border`, `text-danger`, …), not raw colours.
- **Rendering:** pick the strategy from the project description (section 9) and add `export const metadata` to public pages for SEO.

## Member 1 pages

| Route | Requirement | Rendering |
|---|---|---|
| `/login`, `/register` | ACC-01, ACC-04, ACC-05 | Static shell + Client Component form |
| `/change-password` | ACC-08, ACC-07a (forced after admin reset) | Dynamic SSR |
| `/profile` | ACC-09, ACC-12 | Dynamic SSR + Client Component forms |
| `/notifications` + header bell | GEN-01 | Client Components |
| `/admin` | overview | Dynamic SSR |
| `/admin/accounts` | ACC-14, ACC-15, ACC-16, ACC-07a | Dynamic SSR + Client Component actions |
| `/admin/moderators/new` | ACC-13 | Client Component form |
| `/admin/providers` | ACC-15 | Client Component |
| `/admin/bookings` | ACC-17 | Dynamic SSR |
| `/admin/audit-logs` | GEN-07 | Dynamic SSR |

Session timeout (ACC-06): the backend ends sessions idle for 30 minutes; the
`AuthProvider` also logs the user out after 30 minutes without activity.

## Member 2 pages (blog & moderation)

| Route | Requirement | Rendering |
|---|---|---|
| `/blog` | BLG-02 list, BLG-08 tag filter, BLG-09 search | Dynamic SSR (filters in the URL) |
| `/blog/[id]` | BLG-02 post page; BLG-05/06/07 comments & likes; GEN-09 report | ISR (cached article) + Client Components (likes, comments, report) |
| `/blog/new`, `/blog/[id]/edit` | BLG-01, BLG-04, BLG-08 tags, BLG-10 images | Dynamic SSR + Client Component editor |
| `/blog/mine` | BLG-03, BLG-04 | Dynamic SSR |
| `/blog/authors/[id]` | BLG-12 | ISR |
| `/admin/reports` | GEN-09, GEN-10 | Dynamic SSR + Client Component actions |

**How the ISR pages work (Cache Components):** `src/lib/blog-cache.ts` fetches the
public post / author page *without cookies* inside `'use cache'` with
`cacheLife('hours')` and a `cacheTag`. After an edit, delete or moderation
action the client calls the `refreshBlogCache()` Server Action
(`src/app/blog/actions.ts`), which runs `updateTag`, so the change shows at once.
Drafts and hidden posts aren't public, so the post page falls back to
`PrivatePost`, which loads them with the viewer's login (author / admin only).

**For every member — dynamic routes (`[id]`):**
- The root layout wraps `<Header />` in `<Suspense>`: it reads `usePathname()`,
  which is only known at request time on dynamic routes.
- `useAuth()` reports `loading: true` until the calling component has hydrated.
  Streamed content can hydrate after `/auth/me` has answered; without this the
  HTML wouldn't match (React error #418). Nothing to change in your code.

## Member 4 pages (hotels)

| Route | Requirement | Rendering |
|---|---|---|
| `/hotels` | HTL-11 search, HTL-12 price/rating filters and sorting | Dynamic SSR (section 9: Hotel Search). The search lives in the URL. |
| `/hotels/[id]` | HTL-02 hotel page, HTL-15 free rooms for the dates, HTL-24 reviews, HTL-23 rate / edit / delete your review | Dynamic SSR + Client Components (room picker, reviews) |
| `/moderator/hotel` (+ `/rooms`, `/availability`, `/calendar`, `/policies`, `/reservations`) | HTL-01 profile and photos, HTL-03/05/06 rooms, HTL-04/05/06 availability and blocks, HTL-08 room calendar, HTL-09/10 times and cancellation tiers, HTL-22 reservations | Dynamic SSR (section 9: Moderator Dashboards) + Client Component forms |
| `/admin/hotels/new` | HTL-01 admin creates a hotel | Dynamic SSR (admin layout guard) + Client Component form |

**Why these strategies:**
- **`/hotels/[id]` is Dynamic SSR, not ISR.** Section 9 doesn't list it. Its free rooms depend on the dates in the URL and on live bookings and holds, so a cached page could offer rooms that are already taken. Only the SEO title and description use a short `'use cache'` read (`lib/hotel-cache.ts`).
- **Each dashboard tab is its own server-rendered route.** That way `FilterBar` and `Pagination` work unchanged, and every form calls `router.refresh()` after saving.

**For Member 5 (hotel booking, HTL-16):** the hotel page keeps the chosen rooms in its URL: `/hotels/<id>?checkIn=YYYY-MM-DD&checkOut=YYYY-MM-DD&rooms=<roomId>,<roomId>`. Replace the disabled "Book selected rooms" button in `components/hotels/RoomPicker.tsx` (marked with a comment) with a link to your booking page. `components/hotels/ReviewForm.tsx` can be reused on My bookings for Completed stays. It needs `GET /api/hotel-bookings/:id/review`, which returns the user's own review or `null`.

Prices are shown in the platform currency (USD). Converting to the user's currency is Member 5's task.
