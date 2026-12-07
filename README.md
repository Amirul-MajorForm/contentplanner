# ContentLab

Internal tool for planning social content: capture ideas, shortlist and confirm them, build shotlists, and review edits with time-stamped comments and approvals. Replaces the content Google Sheet.

Stack: Next.js 16 (App Router) + TypeScript, Postgres + Prisma, Auth.js (Google, `@majorform.co` only), plain CSS variables from `docs/DESIGN.md` (brief and mockups in `docs/`). Deployed as one Railway service.

## Status

| Phase | Scope | State |
|---|---|---|
| 1 | Setup, auth, shell, ideas list, quick capture, idea detail (Brief tab), stage changes | **Done** |
| S | Strategy tab (MCIF): discovery, evidence bank, audience, positioning, pillars, premise board with critic, send to Ideas | **Done** |
| 2 | Shotlists, votes and comments, "Needs a decision", reference image uploads | Next |
| E | Edits & Approvals: direct video uploads, versions, time-stamped comments and replies, status, approvals (replaces Frame.io) | **Done** |
| 4 | Desktop table + detail panel, activity log | |

## Local setup

Needs Node 20.9+ and a Postgres database.

```bash
npm install
cp .env.example .env        # then fill in AUTH_SECRET (npx auth secret)
npx prisma migrate dev      # creates tables
npm run db:seed             # client list, no ideas (adds only missing clients)
npm run dev
```

Open the setup link that `npm run db:seed` prints ("First-time setup") to create the first admin, then sign in at http://localhost:3000/login.

Add clients from the client switcher in the sidebar ("+ Add client…"), or list them in `prisma/seed.ts`, which adds missing names on the next deploy.

Useful scripts: `npm run lint` (type-check), `npm run build`, `npx prisma studio` (browse the database).

## Environment variables

See `.env.example` for the full list with comments.

| Variable | Needed for | Notes |
|---|---|---|
| `DATABASE_URL` | Phase 1 | Railway: `${{Postgres.DATABASE_URL}}` |
| `ANTHROPIC_API_KEY` | Strategy | Turns on generation in the Strategy tab (Claude). Without it, discovery and the evidence bank still work |
| `AUTH_SECRET` | Recommended | `npx auth secret` or `openssl rand -base64 32`. Signs sessions and the setup code. If empty, derived from `DATABASE_URL` |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | Optional | Adds "Continue with Google" for team members who already have an account |
| `APP_URL` | Phase 1 | Public URL, e.g. `https://content.majorform.co`. Used in invite links |
| `BUCKET`, `ENDPOINT`, `ACCESS_KEY_ID`, `SECRET_ACCESS_KEY`, `REGION` | Edits | Railway Storage Bucket credentials (variable references). Turns on video uploads |
| `S3_FORCE_PATH_STYLE` | Optional | `true` only if the bucket host needs path-style URLs |
| `LOCAL_STORAGE_DIR` | Dev only | Store uploads on disk instead of a bucket, e.g. `./.uploads` |

### Accounts and roles

Everyone has their own login (email + password). There is no public access.

| Role | Sees | Can |
|---|---|---|
| **Admin** | Every brand and tab, plus People | Everything, including inviting team members and changing roles |
| **Team member** | Every brand and tab, plus People | Everything except managing team accounts. Can invite and manage client logins |
| **Client** | Their own brand only: Edits & Approvals, Ideas, Shoots | Comment, approve or request changes on edits and shared ideas |

- **First admin:** on start, while no admin exists, the server logs print a "First-time setup" link (`/setup?code=...`). Open it to create the admin account. The link stops working once an admin exists.
- **Inviting:** People (sidebar) → Invite. The app makes a sign-in link (valid 14 days) for you to send by email or chat; the person opens it and chooses a password. Use Manage → "New sign-in link" for forgotten passwords, and "Turn off access" to lock someone out.
- **What clients see:** ideas only when "Share with client" is on (off by default); edits unless "Visible to the client" is turned off in the edit's Details (on by default). Comments marked "Team only", notes and owners are never shown to clients. A client approving an idea moves it to Confirmed; asking for changes posts their note as a comment.
- **Google (optional):** with `AUTH_GOOGLE_ID`/`AUTH_GOOGLE_SECRET` set, team members can also sign in with Google, but only with an email that already has an account. Callback URL: `{APP_URL}/api/auth/callback/google`.

## Deploy to Railway

1. Create a Railway project and add the **Postgres** template.
2. Add a service from this GitHub repo (`web`). Railway picks up `railway.json`:
   - build: `npm run build` (runs `prisma generate` + `next build`)
   - start: `npm start` (runs `prisma migrate deploy`, adds any client from `prisma/seed.ts` that is missing, then `next start`)
   - health check: `/api/health` (checks the database)
3. On the `web` service, set `DATABASE_URL=${{Postgres.DATABASE_URL}}`. Also add `AUTH_SECRET` and `APP_URL`. After the first deploy, open the service logs, find "First-time setup" and open that link to create the admin.
4. Generate a Railway domain (Settings → Networking) and put it in `APP_URL` (with Google: also add its callback URL to the OAuth client).
5. Edits & Approvals: add a **Storage Bucket** (region nearest Singapore) and on `web` add variable references for `BUCKET`, `ENDPOINT`, `ACCESS_KEY_ID`, `SECRET_ACCESS_KEY` and `REGION`. Set `APP_URL` so the app can allow browser uploads to the bucket (CORS is set automatically on first upload). If direct upload is blocked, the browser falls back to uploading through the app. Ask editors for MP4 (H.264) so every phone can play it.
6. Custom domain `content.majorform.co`: to be confirmed before setup.

## Project layout

```
prisma/schema.prisma       data model (includes Shot, Vote, Comment, Activity; Edit, EditVersion, EditComment for reviews)
prisma/seed.ts             client list, adds any that are missing on every start
src/app/globals.css        DESIGN.md tokens, accent themes, components
src/app/actions.ts         server actions (create idea, stage, inline edits, reference links)
src/app/c/[clientId]/      client-scoped pages: ideas list, idea detail, shoots, strategy, edits
src/app/api/files/         local-storage playback and upload fallback
src/components/edits/      upload sheet, edits grid, review player and comments
src/lib/storage.ts         S3 bucket or local disk, signed URLs
src/components/            shell, quick capture sheet, ideas list, idea detail
src/lib/                   auth, db, date helpers (Asia/Singapore), constants
```

## Keyboard shortcuts

- `n`: new idea
- `/`: search
- Review player: `Space`/`k` play or pause, `←`/`→` 5s (`Shift` for 1s), `,`/`.` frame step, `m` mute, `f` fullscreen, `Ctrl`/`Cmd`+`Enter` post comment
