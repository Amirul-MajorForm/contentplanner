# MajorForm Content Planner

Internal tool for planning social content: capture ideas, shortlist and confirm them, build shotlists, and link Frame.io cuts. Replaces the content Google Sheet.

Stack: Next.js 16 (App Router) + TypeScript, Postgres + Prisma, Auth.js (Google, `@majorform.co` only), plain CSS variables from `docs/DESIGN.md` (brief and mockups in `docs/`). Deployed as one Railway service.

## Status

| Phase | Scope | State |
|---|---|---|
| 1 | Setup, auth, shell, ideas list, quick capture, idea detail (Brief tab), stage changes | **Done** |
| 2 | Shotlists, votes and comments, "Needs a decision", reference image uploads | Next |
| 3 | Frame.io (OAuth, link sync, thumbnails, cron) | |
| 4 | Desktop table + detail panel, activity log | |

## Local setup

Needs Node 20.9+ and a Postgres database.

```bash
npm install
cp .env.example .env        # then fill in AUTH_SECRET (npx auth secret)
npx prisma migrate dev      # creates tables
npm run db:seed             # sample clients and ideas (skipped if clients exist)
npm run dev
```

Open http://localhost:3000. Without Google credentials, set `AUTH_DEV_LOGIN=1` in `.env` and use the **Dev sign-in** form on `/login` with any `@majorform.co` address. Dev sign-in is always off when `NODE_ENV=production`.

Reseed from scratch locally (deletes all clients and ideas): `SEED_FORCE=1 npm run db:seed`.

Useful scripts: `npm run lint` (type-check), `npm run build`, `npx prisma studio` (browse the database).

## Environment variables

See `.env.example` for the full list with comments.

| Variable | Needed for | Notes |
|---|---|---|
| `DATABASE_URL` | Phase 1 | Railway: `${{Postgres.DATABASE_URL}}` |
| `AUTH_SECRET` | Phase 1 | `npx auth secret` or `openssl rand -base64 32` |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | Phase 1 | Google OAuth web client |
| `ALLOWED_EMAILS` | Optional | Comma-separated exceptions to the `@majorform.co` rule (freelancers) |
| `AUTH_TRUST_HOST` | Phase 1 | `true` on Railway |
| `APP_URL` | Phase 1 | Public URL, e.g. `https://content.majorform.co` |
| `BUCKET`, `ENDPOINT`, `ACCESS_KEY_ID`, `SECRET_ACCESS_KEY` | Phase 2 | Railway Storage Bucket credentials (variable references) |
| `FRAMEIO_CLIENT_ID`, `FRAMEIO_CLIENT_SECRET`, `FRAMEIO_ACCOUNT_ID` | Phase 3 | Adobe Developer Console project with the Frame.io API |
| `CRON_SECRET` | Phase 3 | Header secret for `/api/cron/frameio-sync` |

The first real person to sign in becomes `admin`; everyone after is `member`.

### Google sign-in

1. Google Cloud Console → APIs & Services → Credentials → Create OAuth client ID → Web application.
2. Authorised redirect URI: `{APP_URL}/api/auth/callback/google` (add `http://localhost:3000/api/auth/callback/google` for local).
3. OAuth consent screen: set it to **Internal** if the Google Workspace is majorform.co. The app also checks the email domain on every sign-in.

## Deploy to Railway

1. Create a Railway project and add the **Postgres** template.
2. Add a service from this GitHub repo (`web`). Railway picks up `railway.json`:
   - build: `npm run build` (runs `prisma generate` + `next build`)
   - start: `npm start` (runs `prisma migrate deploy`, seeds only if the database is empty, then `next start`)
   - health check: `/api/health` (checks the database)
3. On the `web` service, set variables: `DATABASE_URL=${{Postgres.DATABASE_URL}}`, `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `AUTH_TRUST_HOST=true`, `APP_URL`, and `ALLOWED_EMAILS` if needed.
4. Generate a Railway domain (Settings → Networking), put it in `APP_URL`, and add its callback URL to the Google OAuth client.
5. Phase 2: add a **Storage Bucket** (region nearest Singapore) and reference its credentials into `web`.
6. Custom domain `content.majorform.co`: to be confirmed before setup.

## Project layout

```
prisma/schema.prisma       data model (includes Shot, Vote, Comment, FrameioLink, Activity for later phases)
prisma/seed.ts             sample data, runs only on an empty database
src/app/globals.css        DESIGN.md tokens, accent themes, components
src/app/actions.ts         server actions (create idea, stage, inline edits, reference links)
src/app/c/[clientId]/      client-scoped pages: ideas list, idea detail, shoots, frame.io
src/components/            shell, quick capture sheet, ideas list, idea detail
src/lib/                   auth, db, date helpers (Asia/Singapore), constants
```

## Keyboard shortcuts

- `n`: new idea
- `/`: search
