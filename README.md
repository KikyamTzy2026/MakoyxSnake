# MakoyX Snake and Ladder (Neon + Vercel)

Free multiplayer Snake & Ladder — **no Firebase, no billing required**.

- **Neon** — Postgres database (rooms & game state)
- **Vercel** — static site + `/api` serverless functions
- **Polling** (~1.2s) for live updates

## 1. Neon setup (one time)

1. Open your Neon project → **SQL Editor**
2. Paste and run the contents of `sql/schema.sql`
3. Confirm tables `rooms` and `public_rooms` exist

## 2. Vercel setup

### Option A — Neon integration (recommended)

If your Neon project is already linked to Vercel (`neon-yellow-mirror`):

1. Push this folder to GitHub (or import the ZIP in Vercel)
2. Vercel project → **Settings → Environment Variables**
3. Confirm `DATABASE_URL` or `POSTGRES_URL` is present (Neon integration usually adds it)
4. Deploy

### Option B — Manual

1. Neon → Connection Details → copy the connection string  
   (`postgresql://...@ep-....neon.tech/neondb?sslmode=require`)
2. Vercel → Settings → Environment Variables → add:

```
DATABASE_URL=postgresql://...your neon connection string...
```

3. Redeploy

## 3. Deploy

```bash
# from this folder
npm install
npx vercel --prod
```

Or connect the GitHub repo in the Vercel dashboard (Framework: Other, Root: this folder, Output: leave default — Vercel serves `public` + `api`).

### Vercel project settings

| Setting | Value |
|---------|--------|
| Framework Preset | Other |
| Root Directory | `.` (project root) |
| Build Command | leave empty (or `echo ok`) |
| Output Directory | `public` |
| Install Command | `npm install` |

If Output Directory `public` conflicts with `/api`, use this `vercel.json` approach: keep API at `/api` and static files in `public`. Vercel handles both automatically when both folders exist.

## 4. Test

1. Open your Vercel URL
2. Create a room → join from another browser/incognito
3. Ready → Start → roll dice

## Notes

- Each browser gets a stable anonymous player id in `localStorage`
- Presence uses heartbeats via polling (offline after ~20s)
- Dice & game rules still run only on the server (same engine as before)
- Cold starts on free Vercel may take 1–2s on first action

## Files

```
public/     website (UI unchanged)
api/        Vercel serverless entry
lib/        game engine + Neon helpers
sql/        database schema
```
