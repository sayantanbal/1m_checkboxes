# 1 Million Checkboxes

Real-time full-stack demo for the Web Dev Cohort 2026 assignment.

## Project Overview

This app renders a large, virtualized checkbox grid backed by Redis. Users authenticate with Google OAuth 2.0, connect over WebSockets, and see checkbox updates propagate in real time across browser tabs and server instances.

The implementation is intentionally compact but demonstrates the full flow expected in the assignment:

- Redis bitmap storage for 1,000,000 checkbox states
- Redis Pub/Sub for cross-instance fan-out
- Session-backed OAuth login
- WebSocket updates for checkbox changes
- Custom rate limiting for HTTP and socket events
- Virtualized frontend rendering so the DOM stays manageable

## Tech Stack

- Node.js
- Express
- ws
- Redis
- Passport Google OAuth 2.0
- express-session + connect-redis
- HTML, CSS, JavaScript

## Features Implemented

- Login via Google OAuth 2.0
- Anonymous read-only browsing
- 1,000 x 1,000 checkbox grid
- Windowed/virtualized rendering of visible cells only
- Redis bitmap state storage
- Atomic checkbox updates in Redis
- WebSocket broadcast updates
- Redis Pub/Sub for multi-instance coordination
- Manual rate limiting for API and socket actions
- Session/user presence tracking in Redis

## How It Works

### Checkbox State

Checkbox state is stored in a Redis bitmap under `checkbox:state:v1`. That keeps the footprint compact for 1,000,000 cells. The checked count is tracked separately in `checkbox:count:v1` so the UI can show live totals without scanning the bitmap.

### WebSocket Flow

1. The browser loads the current visible window over HTTP.
2. The browser opens a WebSocket connection.
3. Authenticated users can send `checkbox:toggle` events with an index and desired state.
4. The server applies the change atomically in Redis.
5. The update is published over Redis Pub/Sub and broadcast to all connected sockets.

### Auth Flow

Google OAuth is handled with Passport. On successful login, the user profile is stored in the session. Anonymous users can view the grid, but toggle actions require authentication.

### Rate Limiting

The app uses a manual Redis-backed fixed-window limiter.

- HTTP requests are limited per IP/user per route
- WebSocket toggle events are limited per user or socket
- The logic uses Redis `INCR` plus `PEXPIRE`

## Local Development

### 1. Install dependencies

```bash
pnpm install
```

### 2. Configure environment

Copy `.env.example` to `.env` and fill in the values.

### 3. Start Redis

Use a local Redis server or a managed instance.

Example with Docker:

```bash
docker run --rm -p 6379:6379 redis:7-alpine
```

### 4. Start the app

```bash
pnpm start
```

Open `http://localhost:3000`.

## Environment Variables

- `PORT` - HTTP port
- `BASE_URL` - Public app URL
- `SESSION_SECRET` - Express session secret
- `REDIS_URL` - Redis connection string
- `GOOGLE_CLIENT_ID` - Google OAuth client ID
- `GOOGLE_CLIENT_SECRET` - Google OAuth client secret
- `GOOGLE_CALLBACK_URL` - OAuth callback URL
- `ENABLE_DEV_LOGIN` - Optional local bypass for development only
- `DEV_LOGIN_NAME` - Local dev user name
- `DEV_LOGIN_EMAIL` - Local dev user email
- `DEV_LOGIN_AVATAR` - Local dev avatar URL

## Redis Setup

The app expects a Redis instance that supports:

- String keys
- Bitmaps via `GETBIT`/`SETBIT`
- Pub/Sub via `PUBLISH`/`SUBSCRIBE`
- Session storage through `connect-redis`

Suggested key names:

- `checkbox:state:v1`
- `checkbox:count:v1`
- `rate:http:*`
- `rate:ws:*`
- `socket:*`
- `sockets:online:v1`

## Demo Notes

The submission should include an unlisted YouTube demo video showing:

- Login flow
- Grid loading
- Checkbox toggling
- Real-time updates across two browser windows

## Screenshots / Demo Link

- Demo video: add your unlisted YouTube link here
- Live link: add your deployment link here

## Repo Structure

- `client/` - Static frontend
- `server/` - Express, Redis, WebSocket, and auth logic
- `.env.example` - Required environment variables

## Notes

This is built to be practical for evaluation, not production-hard. The architecture is intentionally simple, explicit, and easy to explain in a demo.