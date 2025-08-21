# Insyd Notification System POC

This repository contains a Proof-of-Concept (POC) real-time notification system for Insyd, designed for a bootstrapped startup scale (~100 DAUs), with a pathway to scale to 1M DAUs.

- Backend: Node.js + Express + LowDB (JSON) + Socket.IO
- Frontend: React (Vite) + Socket.IO client
- Database: Embedded JSON (LowDB)

## Monorepo Layout

- `backend/`: Node.js API server with WebSocket real-time notifications
- `frontend/`: React app consuming the API and real-time notifications
- `docs/system-design.md`: System design document

## Quickstart

Prerequisites: Node.js 18+

### 1) Backend

```bash
cd backend
npm install
npm run dev
```

- Server runs at `http://localhost:4000`
- WebSocket (Socket.IO) served from same origin

### 2) Frontend

In a new terminal:

```bash
cd frontend
npm install
npm run dev
```

- App runs at `http://localhost:5173`

### 3) Using the App

- Create users on the left panel
- Select a current user
- Follow another user
- Create a post as the current user — followers receive notifications
- Like or comment on a post — the post author receives a notification
- Notifications appear in real-time via WebSocket, and are also persisted

## API Overview

- `POST /api/users` { username }
- `GET /api/users`
- `POST /api/follow` { followerId, followeeId }
- `POST /api/posts` { authorId, content }
- `GET /api/posts?limit=20`
- `POST /api/engagement` { actorId, postId, type: 'like'|'comment', content? }
- `GET /api/notifications?userId=...&unread=true|false`
- `POST /api/notifications/:id/read`

## System Design Doc

See `docs/system-design.md`.

## Deployment Notes

- Backend can be deployed to any Node host (Render, Railway, Fly.io, etc.)
- Frontend can be deployed to any static host (Vercel, Netlify, etc.) and configured to point to the backend URL
- For single-process deployment, serve the frontend statics from the backend and configure CORS accordingly

## License

MIT
