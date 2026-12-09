# MakoyX Snake and Ladder

Real-time free-for-all Snake & Ladder for 2–12 players.

- `public/` – the website (plain HTML/CSS/ES modules, **no build step**). Vercel hosts this.
- `functions/` – Cloud Functions, the authoritative game server.
- `database.rules.json` – Realtime Database security rules.
- `tests/` – rule tests and a 12-player browser test.

The website alone is not enough: **rooms and dice only work after the Cloud Functions and rules are deployed to Firebase.**

## 1. Firebase console (project `eserve-proof-portal`)

1. **Check the API key.** The key in `public/js/config.js` is exactly the one supplied, but it is 38 characters long and Firebase web keys are normally 39, so a character may have been lost when copying. Open Project settings → General → Your apps, and paste the `apiKey` shown there.
2. Authentication → Sign-in method → enable **Anonymous**.
3. Realtime Database: confirm the instance `eserve-proof-portal-default-rtdb` (asia-southeast1) exists.
4. Upgrade to the **Blaze** (pay-as-you-go) plan. Cloud Functions cannot be deployed on the free Spark plan. Set a budget alert.

## 2. Deploy the game server and rules

Needs Node 22 on your computer. From the project folder:

```bash
npm install -g firebase-tools
firebase login
cd functions && npm install && cd ..
firebase deploy --only database,functions
```

This **replaces** the database rules currently in the project. If the first functions deploy fails with a permissions or Eventarc message, wait a few minutes and run it again.

## 3. Deploy the website to Vercel

Either:

- Push this folder to GitHub → Vercel → **Add New Project** → import it. Framework preset **Other**; leave build and install commands empty. `vercel.json` already sets the output folder to `public`.
- Or from the project folder: `npx vercel --prod`

## 4. Check it live

One browser profile is one player (the anonymous login is shared between its tabs). To test alone, use a normal window plus a private window, or two different browsers or devices.

1. Create a room, join it from the second browser with the code, press Ready, Start.
2. Roll on both. Positions and dice should match.
3. Close one browser: it shows OFFLINE, host moves if needed, and its turn is skipped after 15 s. Reopen the site: it returns to the same seat.
4. Console → Realtime Database → Rules playground: an unauthenticated read of `/rooms` must be denied; an authenticated write to `/rooms/<code>/players/<uid>/position` must be denied.

## How it plays

- Each character has its own colour. No two players in a room can share a character or colour.
- First to exactly 100 wins (the host can switch exact-roll off).
- Ladders: 3→22, 8→29, 20→41, 28→55, 36→57, 51→72, 63→81, 71→92
- Snakes: 17→4, 32→10, 48→26, 62→39, 74→53, 88→67, 95→76, 98→79
- The host can start once 2 players are ready (the host begins as ready). Everyone in the room plays.
- A turn is skipped after 15 s offline or 45 s idle.
- Leaving a running match gives up your seat; if one player remains, they win.
- Space bar also rolls.

## Security model

Dice, positions, turns, winners, room creation, joining, character choice, settings and host transfer are written **only by Cloud Functions** (dice come from `crypto.randomInt`). Clients may write only:

| Path | Condition |
|---|---|
| own `players/{uid}/connected` | must already be in the room |
| own `players/{uid}/ready`, `name` | in the room and status is `waiting` |
| `chat/{id}` | member, new message, own uid and name, 1–200 characters |

Only members of a room can read it, so private rooms cannot be listed. This is stricter than "any signed-in user may read", and the host cannot write game state directly: host controls go through functions.

Database layout is `rooms/{code}/…` as specified, plus a server-only `publicRooms/` index for Quick Match.

## Known limits

- The first action after a quiet period can take a few seconds (function cold start).
- Abandoned private rooms stay in the database until deleted by hand. Stale public rooms are removed during Quick Match.
- No App Check or server-side chat rate limit. Add App Check before opening it to a wide public.

## Tests

```bash
node --test tests/*.test.js     # rules + Cloud Function handlers
node tests/browser.e2e.js       # needs Playwright and Chromium
```

Both use an in-memory **stand-in** for Firebase (`tests/fake-firebase.js`, never shipped). They do not exercise the real database, security rules, auth, `onDisconnect()` or deployment.
