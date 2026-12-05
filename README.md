# PYTHAGORAS Learning Platform — Phase 1

Next.js 15 (App Router) · React 19 · TypeScript · Tailwind v4 · Prisma 6 + PostgreSQL 16 · Auth.js v5 · Razorpay (with a mock provider for demos).

> **Status**
> Typecheck and lint pass (0 errors) and all 179 unit tests pass. The app builds and is deployed on Vercel at https://pythagoras-lms.vercel.app (Neon Postgres, Vercel Blob for uploads).
> The integration tests (`pnpm test:integration`) and end-to-end tests (`pnpm test:e2e`) need a local Postgres. Start one with `docker compose up -d`; see Setup below.
> `pnpm build` needs a reachable database, because some pages read it while building.

## Prerequisites
Node.js 20.11+ (22 recommended), pnpm 9+, Docker (for Postgres).

## Setup
```bash
cp .env.example .env            # then set NEXTAUTH_SECRET (openssl rand -base64 32)
docker compose up -d            # Postgres 16 on :5434 (dev) and :5433 (tests); 5434 avoids clashing with a local PostgreSQL on 5432
pnpm install
pnpm db:init                    # creates the migration, applies the raw SQL (sequence, partial index, CHECKs, CourseStats view)
pnpm db:seed                    # categories, 13 courses, content; demo accounts when SEED_DEMO_ACCOUNTS=true
pnpm dev                        # http://localhost:3000
```
New users who register receive a **6-digit email verification code**; they must enter it before the account is activated. SMTP must be configured first (Admin → Settings → SMTP).

**Remove all demo accounts before launch.**

## Admin console (`/admin`)
Log in as an ADMIN user (`/admin-login`). Sections: Dashboard (revenue, KPIs), Courses (add/edit any number of courses with sections and lessons, publish/unpublish, categories, coupons), Enrolment (history, enrol a student), Report (admin / instructor revenue), Users (admins, instructors, students), Message (contact inbox + reply), Settings (system, website, instructor share, SMTP, payment/Google status, About and policy pages, home page content), Manage profile.
* Run `pnpm install` again (new dependency: nodemailer) before starting.
* Course images are uploaded to `public/uploads/media` (local disk; use S3/R2 on serverless hosts). Lesson PDFs are private and served by signed URL.
* Lesson videos: paste a YouTube/Vimeo link (watch links are converted to embeds). Unlisted embeds are not content protection.
* Not included yet: instructor "applications" and payout mark-as-paid (needs new tables), real video hosting.

## Learning flow: lesson quizzes and locks

- **Lessons unlock in order.** A student opens a lesson only after the previous video is watched (90% of the playing time; skipping ahead does not count) and, where that video has a quiz, the quiz is passed. Slides never block anything. Admins and instructors skip all locks.
- **Quizzes.** After the video, a "Take quiz" button opens all questions on one page. Nothing is marked until Submit. The student then sees the score and the correct answers. **80% or more passes** and unlocks the next video; below that, the quiz can be retaken. The pass mark is stored per quiz (`Quiz.passPercent`, default 80).
- **Server-side enforcement.** A locked lesson's signed video/file URL is refused. A student cannot mark a video complete by hand, and typing a locked lesson's address sends them back to the video they still have to finish.
- **Admin.** In Admin → Courses → lesson, instructors and admins add or edit a lesson's quiz. Lesson duration is unrestricted. Bulk quiz import: `pnpm exec tsx scripts/import-quizzes.ts scripts/quizzes.part9.json` (dry run), then add `--apply`.
- **Tests.** `tests/unit/part9-rules.test.ts` and `tests/unit/lesson-quiz.test.ts` cover the lock sequence, the 90% rule and the pass marks. `tests/integration/part9-student-flow.test.ts` checks the same rules against a real database.

## Lesson videos: Cloudflare Stream

Videos for a video lesson can live in **Cloudflare Stream** instead of Vercel Blob. It turns on by itself when `CF_ACCOUNT_ID`, `CF_STREAM_API_TOKEN`, `CF_STREAM_SIGNING_KEY_ID` and `CF_STREAM_SIGNING_KEY_JWK` are set (see `.env.example`). Nothing else needs to change; YouTube / Vimeo links, PDFs, audio and videos already in Blob keep working.

- **Upload (admin).** In the course editor, "Upload video / audio file" on a video lesson sends the video straight from the browser to Cloudflare (resumable tus upload, any size up to 30 GB). The video never passes through our server, so hosting size and time limits do not apply. The API token stays on the server (`POST /api/admin/upload/stream`).
- **Processing.** Cloudflare needs a few minutes after the upload. The editor shows "Processing on Cloudflare…", then fills in the lesson length when it is ready (`GET /api/admin/upload/stream/status`). Save the course afterwards. The lesson stores `cfstream:<video id>` in `videoUrl`.
- **Protection.** Every video is created with "require signed URLs". For each play, `GET /api/courses/:slug/lessons/:id/url` first checks login, enrolment and the previous-lesson / quiz lock, and only then signs a short-lived token (RS256, default 4 hours). A copied address stops working when it expires. Locked lessons never get an address.
- **Player.** `HlsVideo` plays the stream in a normal `<video>` element with hls.js, so the 90 % watch rule and the quiz lock keep working (an iframe player would not report watch time).
- **Limits.** Deleting a lesson or replacing its video does not delete the old video in Cloudflare; remove it in the Stream dashboard to stop paying for it. Cloudflare bills stored and delivered minutes only. The existing videos in Blob are not moved automatically: re-upload them in the editor.

## Access period and trainer profile

- **"6 months access".** The site text says courses are available for 6 months from enrolment. This is wording only: **access is not yet expired automatically** (there is no enrolment end date in the schema). Add one before relying on it.
- **Trainer.** The instructor's name, bio and LinkedIn link are stored on the instructor profile (`InstructorProfile.socialLinkedIn`) and shown on the course pages and on the trainee-details page.
- **Brand.** The logo is `public/brand/pecs-logo-mark.png`. It is used in the header, footer, admin header, certificates and the browser-tab icon (`src/app/icon.png`).

## Speed: use `pnpm demo` for client demos
`pnpm dev` compiles each page the first time you open it, which feels slow (several seconds, worse on Windows with antivirus scanning). For a snappy demo run a production build instead:
```bash
pnpm demo        # next build && next start  -> http://localhost:3000, every page pre-built
```
This needs `ALLOW_MOCK_IN_PRODUCTION="true"` in `.env` (local use only) so the mock payment still works. Stop `pnpm dev` first (both use port 3000).

## Scripts
| Command | What it does |
|---|---|
| `pnpm lint` / `pnpm typecheck` | ESLint / `tsc --noEmit` |
| `pnpm test:unit` | Vitest, pure functions |
| `pnpm test:integration` | Vitest against `DATABASE_URL_TEST` (port 5433); applies migrations, truncates between tests |
| `pnpm test:e2e` | Playwright against `pnpm dev` with the mock provider (seed the dev DB first) |

### Utility scripts

**`scripts/remove-demo-data.ts`** — removes demo accounts and all data seeded under `SEED_DEMO_ACCOUNTS=true`.
Runs as a **dry run by default** (prints what would be deleted without touching the database).
Pass `--apply` to execute the deletes:
```bash
pnpm tsx scripts/remove-demo-data.ts          # dry run — safe to inspect
pnpm tsx scripts/remove-demo-data.ts --apply  # actually deletes
```

**`scripts/set-admin.ts`** — promotes an existing user to the ADMIN role.
The new password is read from the `ADMIN_PASSWORD` environment variable; it is **never stored in a file** or printed to stdout.
```bash
ADMIN_PASSWORD='str0ngP@ss!' pnpm tsx scripts/set-admin.ts --email user@example.com
```

### Regenerating screenshot baselines
```bash
docker run --rm --ipc=host -v ${PWD}:/work -w /work mcr.microsoft.com/playwright:v1.49.0-jammy \
  sh -c "corepack enable && pnpm install && pnpm test:e2e --project=layout --update-snapshots"
```
(Use the Playwright version that matches `@playwright/test` in `package.json`.) Commit the generated images.

## Local vs hosted demo
* **Local:** `PAYMENT_PROVIDER=mock`, `NODE_ENV=development`.
* **Hosted (e.g. Vercel):** the mock provider **throws when `NODE_ENV=production`** on purpose. Use `PAYMENT_PROVIDER=razorpay` with Razorpay **TEST** keys, set `SEED_DEMO_ACCOUNTS=true` only for the demo database, and set `NEXTAUTH_URL`, `NEXT_PUBLIC_SITE_URL`, `CRON_SECRET`.
* Video: lessons use placeholders. If you point lessons at YouTube/Vimeo embeds, remember **unlisted embeds are not content protection**. Allowed embed origins are set in `VIDEO_ORIGINS`.
* Local file storage is for development only; it does not work on serverless hosts.
* `pnpm build` needs a reachable database (static params and cached pages read it).

## Manual Razorpay test-mode checklist
1. Set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` (test) and `RAZORPAY_WEBHOOK_SECRET`; `PAYMENT_PROVIDER=razorpay`.
2. Add a course to the cart and go to checkout.
3. Click **Pay now** — the Razorpay modal opens.
4. Test card `4111 1111 1111 1111`, any future expiry, CVV `123`.
5. Confirm `/checkout/success` and `/my-courses`.
6. Open `/orders/{orderId}/receipt`.
7. In the Razorpay dashboard point the webhook to `/api/payments/webhook` (events `payment.captured`, `payment.failed`).

## Pre-launch checklist
* Remove demo accounts and demo students; set `SEED_DEMO_ACCOUNTS` unset/false.
* Replace seed stat figures (`stats_*`) with verified numbers: **CLIENT MUST SUPPLY VERIFIED FIGURES BEFORE LAUNCH**.
* Replace placeholder legal pages (about, refund, privacy, terms, cookies), GSTIN and invoice prefix (site settings).
* Add real testimonials, client logos, images and videos.
* Live Razorpay keys, webhook secret, strong `NEXTAUTH_SECRET`, `CRON_SECRET`.
* Configure an email provider (the default only logs to the console).
* Switch the CSP from Report-Only to enforcing once violations are reviewed.

## Scheduled cleanup
`GET /api/orders/cleanup` and `GET /api/cart/cleanup` expect `Authorization: Bearer $CRON_SECRET` (this is how Vercel Cron calls them; see `vercel.json`). They use GET to match that behaviour.

## Known limitations
* Coupon `usedCount` is reserved at order creation. A very late `payment.captured` on an order already released by the 24 h cleanup can leave it under by one.
* "Remember me" is UI-only.
* `User.image` is used as the avatar.
* Google sign-in is optional and automatic account linking by email is **not** enabled.
* Admin is a shell only (Phase 2).
* Integration tests do not cover the "other user → 403" verify case at route level (needs a session); it is enforced in the route and worth a manual check.

## Prisma drift workaround
The partial unique index, CHECK constraints, `order_number_seq` and the `CourseStats` view are raw SQL (`prisma/raw/raw_constraints.sql`) that Prisma does not model. `prisma migrate dev` may report drift for them; if it offers to reset, check that the diff is only those objects and keep the raw migration. Never `migrate reset` a database you care about.

## Structure
`src/app` routes · `src/components` UI · `src/lib/data` cached DB reads · `src/lib/orders` + `src/lib/payments` commerce · `src/lib/security` Origin/CSP helpers · `prisma/` schema, raw SQL, seed · `tests/` unit, integration, e2e.

## Enrolment automation, admin login, content (round 3)

- **Automatic enrolment.** Payment success → `completeOrder` creates the enrolment in the same database
  transaction → the course is available immediately. Three independent triggers, none needing an admin:
  1. `/api/payments/verify` (browser, instant), 2. the Razorpay webhook (`payment.captured`), 3. self-healing
  `reconcileOrder` (src/lib/orders/reconcile.ts) which asks the gateway whether a PENDING order was paid; it runs
  while the confirmation page polls and in the nightly `/api/orders/cleanup` cron. The success page shows
  **Start learning** and opens a single-course order automatically after 4 s.
  For real payments set `PAYMENT_PROVIDER=razorpay`, the keys, and register the webhook
  `https://<your-domain>/api/payments/webhook` with event `payment.captured` and `RAZORPAY_WEBHOOK_SECRET`.
- **No course limit.** There is no cap anywhere in the admin or public code; the admin list is a searchable table,
  the public catalogue is paginated, the home page only features the courses flagged "featured".
- **Admin login.** `/admin-login` (also linked in the footer). Only ADMIN accounts get through; anything under
  `/admin` redirects there when not signed in.
- **Content.** `prisma/course-content.ts` holds the full course write-ups; `pnpm seed` (or `pnpm db:seed`) refreshes
  them on an existing database, and replaces the old placeholder address/email/phone only if still unchanged.
  Courses an admin has edited keep their edits only for non-seeded slugs: seeded slugs are overwritten by the seed.

## Real pictures from the existing site (round 4)

`pnpm import:fea` downloads the hero, course posters, client logos and testimonial photos/text from
fea-training.com into `public/imported/**` and writes `prisma/site-content.json`; `pnpm db:seed` then uses them.
Commit `public/imported` and `prisma/site-content.json`. Matching is heuristic: read the printed report and fix
anything unmatched by editing the JSON. The "Fatigue Analysis for Pressure Vessels" block on the home page is the
page `featured-programme`, editable in Admin → Settings → pages.


## Lesson files of any type (round 5)

Admin -> course editor -> lesson: **Video** lessons accept a YouTube/Vimeo link *or* an uploaded video/audio file;
**Document / file** lessons accept *any* file (PDF, Word, Excel, PowerPoint, ANSYS Workbench `.wbpz`/`.zip`, CAD, text …).
Students get video/audio players, inline PDFs/images, or a download button for everything else.

* On Vercel create a **Blob** store (Project -> Storage). `BLOB_READ_WRITE_TOKEN` is added automatically; files then upload
  straight from the browser (up to 5 GB, no 4.5 MB serverless limit). Redeploy after creating it.
* Without the token (local dev) files go through `/api/admin/upload` and are stored under `public/uploads`.
* Blob URLs are unguessable but public; use a private store / signed delivery before selling sensitive content.

## Payment methods

Admin -> Settings -> System -> *Payment methods shown at checkout*: **Credit + Debit card** (default), **+ UPI**, or **all**.
Razorpay shows credit and debit cards under one "Card" option. Keys: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`,
`RAZORPAY_WEBHOOK_SECRET`, and set `PAYMENT_PROVIDER=razorpay` (remove `ALLOW_MOCK_IN_PRODUCTION`).

## Instructor

Put the real instructor in `prisma/site-content.json` as `"instructor": {"name","title","bio","linkedin","image"}` and re-seed,
or edit it in Admin -> Instructor profile. Without it the demo LinkedIn link and bio are cleared.
