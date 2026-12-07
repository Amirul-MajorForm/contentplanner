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

Open http://localhost:3000. With `AUTH_GOOGLE_ID` empty the app runs in **open preview mode** (no sign-in).

Add clients from the client switcher in the sidebar ("+ Add client…"), or list them in `prisma/seed.ts`, which adds missing names on the next deploy.

Useful scripts: `npm run lint` (type-check), `npm run build`, `npx prisma studio` (browse the database).

## Environment variables

See `.env.example` for the full list with comments.

| Variable | Needed for | Notes |
|---|---|---|
| `DATABASE_URL` | Phase 1 | Railway: `${{Postgres.DATABASE_URL}}` |
| `ANTHROPIC_API_KEY` | Strategy | Turns on generation in the Strategy tab (Claude). Without it, discovery and the evidence bank still work |
| `AUTH_SECRET` | Phase 1 | `npx auth secret` or `openssl rand -base64 32` |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | Optional | Google OAuth web client. When set, sign-in is required |
| `ALLOWED_EMAILS` | Optional | Comma-separated exceptions to the `@majorform.co` rule (freelancers) |
| `AUTH_TRUST_HOST` | Phase 1 | `true` on Railway |
| `APP_URL` | Phase 1 | Public URL, e.g. `https://content.majorform.co` |
| `BUCKET`, `ENDPOINT`, `ACCESS_KEY_ID`, `SECRET_ACCESS_KEY`, `REGION` | Edits | Railway Storage Bucket credentials (variable references). Turns on video uploads |
| `S3_FORCE_PATH_STYLE` | Optional | `true` only if the bucket host needs path-style URLs |
| `LOCAL_STORAGE_DIR` | Dev only | Store uploads on disk instead of a bucket, e.g. `./.uploads` |

The first real person to sign in becomes `admin`; everyone after is `member`.

### Sign-in modes

**Open preview mode (current):** while `AUTH_GOOGLE_ID` is empty there is no sign-in. Anyone with the URL can view and edit, and everything is attributed to one shared "MajorForm team" user. Don't put real client plans in until Google sign-in is on.

**Google mode:** set `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` (plus `AUTH_SECRET`) and the app requires a `@majorform.co` Google account (or one listed in `ALLOWED_EMAILS`).

### Google sign-in (later)

1. Google Cloud Console → APIs & Services → Credentials → Create OAuth client ID → Web application.
2. Authorised redirect URI: `{APP_URL}/api/auth/callback/google` (add `http://localhost:3000/api/auth/callback/google` for local).
3. OAuth consent screen: set it to **Internal** if the Google Workspace is majorform.co. The app also checks the email domain on every sign-in.

## Deploy to Railway

1. Create a Railway project and add the **Postgres** template.
2. Add a service from this GitHub repo (`web`). Railway picks up `railway.json`:
   - build: `npm run build` (runs `prisma generate` + `next build`)
   - start: `npm start` (runs `prisma migrate deploy`, adds any client from `prisma/seed.ts` that is missing, then `next start`)
   - health check: `/api/health` (checks the database)
3. On the `web` service, set `DATABASE_URL=${{Postgres.DATABASE_URL}}`. That's enough for open preview mode. To require sign-in later, add `AUTH_SECRET`, `AUTH_TRUST_HOST=true`, `APP_URL`, `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`.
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
