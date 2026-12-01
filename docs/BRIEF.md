# Build brief: MajorForm Content Planner

An internal tool for the MajorForm team to plan social media content: capture ideas, confirm them, give each confirmed idea a shotlist, and link its Frame.io cuts. It replaces the Google Sheet we use today. Hosted on Railway.

Read these first:

- `DESIGN.md` (in this folder): the design language. It is the source of truth for colours, type, spacing and components. Do not invent new tokens.
- `reference/*.png`: mockups of the main screens. Match their layout and hierarchy. The copy and data in them are samples.

---

## 1. Users and the job

- **Users:** the MajorForm team (fewer than 15 people), mostly on phones during the day and on laptops for planning sessions. Clients do not log in.
- **The job:** "What are we making for each client, what's confirmed, what do we need to shoot, and where's the latest cut?"
- **Must work well on mobile.** Every flow in this brief has to be usable one-handed on a 390px-wide phone. Build mobile first, then the desktop layout.

## 2. Scope for v1

In:

1. **Ideas board** per client, grouped by stage: Idea → Shortlist → Confirmed → Posted (plus Archived, hidden by default).
2. **Quick capture:** add an idea in a few seconds from a phone (title + client + format is enough).
3. **Voting and comments** on ideas so the team can shortlist.
4. **Idea detail** with three tabs: Brief, Shotlist, Frame.io.
5. **Shotlist** for confirmed ideas: ordered shots you can tick off, reorder and edit.
6. **Frame.io links** on an idea: paste a link, see a preview frame, version label and review status.
7. **Login** limited to the team.

Out of v1 (keep the data model ready for these, don't build them):

- Calendar / week view (see `reference/07-mobile-week.png`)
- On-set mode (see `reference/06-mobile-on-set-mode.png`)
- Client-facing approval links
- Posting to Instagram or TikTok
- Notifications

## 3. Screens

### 3.1 Ideas list (mobile): `reference/01-mobile-idea-pipeline.png`

- Header: menu button (opens the sidebar as a drawer), client name, subtitle, search button.
- Segmented control for stage, with counts ("Ideas 12", "Shortlist 4"…). Hide stages with no items.
- Filter chips for format: All, Reel, TikTok, Carousel, Static, with counts.
- A "Needs a decision" group at the top for ideas whose vote closes today or that are waiting on a confirm. Give these the amber left edge from DESIGN.md (alert row).
- Idea rows: format pill, platforms, title (one line on desktop, up to two on mobile), "Owner · age · votes/comments" line, a short tag on the right.
- Floating "New idea" button (the only primary button on the screen) above the bottom nav.
- Bottom nav on mobile: Ideas, Calendar (disabled for v1, or hide it), Shoots, Frame.io.

### 3.2 Quick capture: `reference/04-mobile-quick-capture.png`

Take the "Drop an idea" box from this screen, not the whole feed layout. Tapping "New idea" opens a bottom sheet on mobile (side drawer on desktop) with:

- Title (required, autofocus)
- Client (defaults to the client you're viewing)
- Format: Reel / TikTok / Carousel / Static (chips)
- Platforms: IG, TikTok, FB, YouTube Shorts (multi-select chips)
- Reference link (optional; any URL, such as a TikTok trend)
- Notes (optional)

Save with one tap. Everything else can be filled in later.

### 3.3 Idea detail (mobile): `reference/02-mobile-idea-shotlist.png`

Header: back button, title, status pill, "Format · Platforms · Owner".
Segmented tabs: **Brief / Shotlist (n) / Frame.io (n)**. Keep the selected tab in the URL (`?tab=shots`).

**Brief tab**: hook (first 2 seconds), key message, CTA, reference links, shoot date, post date, owner. Each field is editable inline.

**Shotlist tab**:

- Progress card: "3 of 8 shots done", shoot date and location, a green progress bar.
- Table: checkbox, `n. Shot title`, a muted meta line (shot type · camera/rig · notes), length on the right.
- Tapping the checkbox toggles done immediately (optimistic update). Done rows grey out.
- Tapping a row opens an edit sheet: title, shot type (Wide, Mid, Close-up, Macro, Top-down, POV, Graphic), framing/notes, duration (seconds), location, done.
- Drag handle to reorder (long-press on mobile).
- "Add shot" at the bottom. Duplicate and delete in the edit sheet.
- The shotlist only shows once an idea is Confirmed. Before that, show one sentence: "Confirm this idea to start a shotlist."

**Frame.io tab** (`reference/05-mobile-latest-cut.png` shows the "latest cut" treatment we also like):

- The newest link appears at the top as a large "Latest cut" card: preview frame, version label, review status, comment count, "Open in Frame.io".
- Older versions are listed below as compact rows: 96×60 thumbnail with duration, version pill, status pill, name, "date · n comments".
- "Paste a Frame.io link" button. On paste, create the link right away with a placeholder thumbnail, then fill in the details in the background (see section 6).
- Muted footer note: "Thumbnails and comment counts are pulled from Frame.io."

### 3.4 Desktop: `reference/03-desktop-ideas.png`

- MajorView shell: dark 240px sidebar (logo, client switcher, main menu, dark-mode toggle at the bottom), sticky white header bar.
- Header: page title + subtitle on the left; stage segmented control, search, and "+ New idea" on the right.
- Body: ideas table on the left (sortable columns, sticky header, the selected row tinted with an accent left edge), the selected idea's detail panel on the right (latest cut card, then the Brief / Shotlist / All cuts tabs).
- Below 768px this collapses into the mobile screens above.

## 4. Tech stack

Use this stack unless you have a strong reason not to (if you do, tell me before you start):

- **Next.js (App Router) + TypeScript**, deployed as one Railway service.
- **Postgres** on Railway, with **Prisma** for schema and migrations.
- **Railway Storage Bucket** (S3-compatible) for uploaded reference images and cached Frame.io thumbnails. Use the AWS S3 SDK with the bucket's injected credentials.
- **Auth.js** with Google sign-in, limited to `@majorform.co` emails (plus an `ALLOWED_EMAILS` env var for exceptions).
- Plain CSS variables from `DESIGN.md` (or CSS modules). Don't add a component library whose look we'd have to fight. Fonts: DM Sans + Space Grotesk.
- **PWA basics:** manifest + icons so the team can "Add to Home Screen". Offline support isn't needed.

## 5. Data model (starting point)

```
User        id, name, email, avatarUrl, role (admin | member), createdAt
Client      id, name, accent (blue | plum | green | teal), archived, createdAt
Idea        id, clientId, title, format (reel | tiktok | carousel | static),
            platforms[], stage (idea | shortlist | confirmed | posted | archived),
            ownerId, createdById, hook, keyMessage, cta, notes,
            voteClosesAt?, shootDate?, shootLocation?, postDate?,
            createdAt, updatedAt
IdeaRef     id, ideaId, url, label?, imageKey?            (reference links / images)
Vote        id, ideaId, userId, value (keep | pass), createdAt   unique(ideaId, userId)
Comment     id, ideaId, userId, body, createdAt
Shot        id, ideaId, position, title, shotType, notes, durationSec?,
            location?, done, doneAt?, doneById?, frameioLinkId?  (per-shot clip, later)
FrameioLink id, ideaId, url, frameioFileId?, versionLabel, name?,
            durationSec?, reviewStatus?, commentCount?, thumbnailKey?,
            syncStatus (pending | ok | no_access | error), lastSyncedAt?, createdAt
Activity    id, ideaId, userId, type, payload json, createdAt  (for "who did what")
```

Notes:

- Store `position` on Shot as a number with gaps (1000, 2000…) so reordering only updates one row.
- Client `accent` drives the accent theme from DESIGN.md section 4.3.
- An empty or unknown value shows as "—", never 0 (DESIGN.md principle 5).

## 6. Frame.io integration

Goal: paste a Frame.io link, get a preview frame plus basic info, without anyone leaving the app.

1. **Set up access.** The Frame.io V4 API is managed in the Adobe Developer Console. Create a project there, add the Frame.io API, and use OAuth (user auth) so the app acts as the MajorForm Frame.io account. Store tokens server-side (encrypted) and refresh them automatically. Env vars: `FRAMEIO_CLIENT_ID`, `FRAMEIO_CLIENT_SECRET`, `FRAMEIO_ACCOUNT_ID`.
2. **Use the official docs.** Connect the Frame.io MCP server (`https://next.developer.frame.io/_mcp/server`) in Claude Code before writing this part, and check the current endpoints instead of guessing.
3. **Resolve the link to a file.** Parse the file ID from the pasted URL. If the link is a share or review link that doesn't contain a file ID, find the current way to resolve it in the docs. If that isn't possible, keep the link and set `syncStatus = no_access`.
4. **Fetch details.** Get the file with `include=media_links.thumbnail` (plus name, duration, status and comment count if the API returns them).
5. **Cache the thumbnail.** Frame.io media URLs are signed and expire, so download the thumbnail and save it to the Railway Bucket (`frameio/{linkId}.png`). Serve it from our app, never by hotlinking Frame.io.
6. **Keep it fresh.** Re-sync a link when someone opens the Frame.io tab and it's more than 15 minutes old, plus a "Refresh" icon button. A scheduled job (Railway cron, every few hours) re-syncs links on ideas that aren't Posted. Optional later: Frame.io webhooks for new versions and comments.
7. **Fail gracefully.** If the file belongs to a workspace we can't access, still show the link with a neutral placeholder and a muted note: "No access in Frame.io, showing link only." Never block saving the link.
8. **Higher-res frame (nice to have).** The API thumbnail is small (around 400px wide). If it looks soft on the large "Latest cut" card, add a background job that downloads the efficient proxy and uses ffmpeg to grab a frame at about 1s. Only do this if the small thumbnail isn't good enough.

## 7. File uploads

- Reference images upload **directly from the browser to the Railway Bucket** using presigned PUT URLs. Our server only signs the URL and saves the key. Don't pass files through the server: Railway charges egress on service traffic, and large files can crash the instance.
- Buckets are private, so serve images through presigned GET URLs (short expiry) or a small proxy route with caching.
- Resize images client-side to max 2000px before upload. Accept jpg, png, webp, max 10 MB.
- No video uploads in v1. Video lives in Frame.io.

## 8. Railway setup

One Railway project, with these services:

1. **web**: the Next.js app. `npm run build` / `npm start`. Run `prisma migrate deploy` on start.
2. **Postgres**: Railway's Postgres template. `DATABASE_URL` comes in through variable references.
3. **Bucket**: a Railway Storage Bucket in the region nearest Singapore. Inject its credentials into `web` with variable references.
4. **cron** (phase 3): a small service or Railway cron job that calls `/api/cron/frameio-sync` with a `CRON_SECRET` header.

Env vars to document in `.env.example`: `DATABASE_URL`, `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `ALLOWED_EMAILS`, `BUCKET`, `ENDPOINT`, `ACCESS_KEY_ID`, `SECRET_ACCESS_KEY`, `FRAMEIO_*`, `CRON_SECRET`, `APP_URL`.

Add a health check route (`/api/health`) and a custom domain: `content.majorform.co` (confirm with me before setting it up).

## 9. Build order

Do these in order, and stop after each phase so I can test on my phone.

**Phase 1: Core planner**
- Project setup, Prisma schema, Auth.js with domain restriction, Railway deploy working end to end.
- App shell (sidebar / mobile drawer / bottom nav), client switcher, DESIGN.md tokens and both themes.
- Ideas list with stage tabs, format chips, search. Quick capture sheet. Idea detail with the Brief tab. Change stage.
- Done when: I can sign in on my phone, add an idea for Oatside in under 10 seconds, and move it to Confirmed.

**Phase 2: Shotlists and collaboration**
- Shotlist tab: add, edit, reorder, tick off, progress bar.
- Votes (keep / pass) and comments. The "Needs a decision" group.
- Reference links and image uploads to the Bucket.
- Done when: two people can vote on and comment on the same idea, and a confirmed idea's shotlist works smoothly on a phone.

**Phase 3: Frame.io**
- Adobe Developer Console setup, OAuth, link parsing, thumbnail caching, Frame.io tab, latest-cut card, re-sync and cron.
- Done when: pasting a link to one of our Frame.io files shows its preview frame within a few seconds, and a file we can't access still saves with a clear note.

**Phase 4: Desktop polish**
- Desktop ideas table + detail panel (reference 03), sortable columns, keyboard shortcuts (`n` new idea, `/` search).
- Activity log on the idea ("Aisyah ticked shot 3", "v3 added").

## 10. Quality bar

- Follow the do / don't list at the end of `DESIGN.md`.
- Skeleton loaders shaped like the content, never full-screen spinners. Keep the old data visible while refreshing.
- All touch targets at least 44px on mobile. Real `<button>`s, visible focus states, `aria-selected` on tabs.
- Optimistic updates for ticks, votes and stage changes, with a rollback and a small error toast if the save fails.
- Dates shown in Singapore time (`Asia/Singapore`), formatted like "Thu 4 Dec".
- Seed script with 2 to 3 clients and a few sample ideas so the app isn't empty on first deploy.
- A `README.md` covering local setup, env vars, and how to deploy to Railway.

## 11. Questions to ask me before you start (if they're unclear)

- The client list to seed, and which accent each one gets.
- Whether anyone outside `@majorform.co` (freelancers) needs access.
- Which Frame.io account and workspace the API should connect to.
