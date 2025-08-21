## Insyd Notifications System Design (POC-first)

### Goals
- Deliver a minimal, reliable POC for ~100 DAUs.
- Provide a clear path to scale to 1M DAUs with incremental evolution.

### Scope (POC)
- Actors: users, followers, authors, readers.
- Events: follows, new posts, likes, comments.
- Channels: in-app real-time (WebSocket) + persisted notifications.
- Read model: list notifications, mark-as-read.

### Components
- API + Realtime Gateway: Node.js/Express + Socket.IO
- Persistence: JSON file (LowDB) for simplicity; durable across restarts
- Frontend: React (Vite) SPA with Socket.IO client

### Data Model (POC)
- users: { id, username, createdAt }
- follows: { followerId, followeeId, createdAt }
- posts: { id, authorId, content, createdAt }
- engagements: { id, actorId, postId, type: 'like'|'comment', content?, createdAt }
- notifications: { id, userId, type, actorId, postId?, engagementId?, content?, createdAt, readAt? }

### Core Flows
- Follow: creates a directed relation (follower → followee)
- New Post: author creates a post → fan-out-on-write to all followers → create notifications and emit real-time events to online followers
- Engagement (like/comment): actor engages with a post → notify post author if actor != author
- Read: user lists notifications, can mark as read

### Execution Flow
1) Client authenticates implicitly via user selection in POC, then identifies over WebSocket (`identify` event with `userId`)
2) On write events (post, like, comment), server:
   - Validates input
   - Persists entities
   - Derives recipients
   - Creates notifications per recipient (fan-out-on-write)
   - Emits to currently connected recipients (`notification` event)
3) Clients update UI in real time and can retrieve historical notifications via REST

### Scale Considerations (Path to 1M DAUs)
- Transport:
  - POC: Socket.IO (WebSocket) single instance
  - Scale: Multiple stateless gateway replicas behind LB; sticky sessions optional; socket presence backed by Redis (socket.io-redis adapter)
- Persistence:
  - POC: LowDB JSON file
  - Scale: Relational DB (Postgres/MySQL) for users/follows/posts with indexes:
    - follows: (followeeId) for fan-out, (followerId, followeeId) unique
    - posts: (authorId, createdAt)
    - notifications: (userId, createdAt, readAt)
  - For very large fan-out, consider write-optimized store (Cassandra/Scylla) or materialized views per user
- Fan-out Strategy:
  - POC: fan-out-on-write synchronously
  - Scale: enqueue notification jobs to a queue (Kafka/Pulsar/SQS) → worker pool performs fan-out and writes notifications
  - For megafans (users with very large follower counts), fallback to fan-out-on-read (store activity once; hydrate per user at read time) or hybrid approach
- Delivery:
  - In-app: WebSocket
  - Push: Add FCM/APNs via a Push service; respect user preferences and rate limits
  - Email: optional async channel
- Caching & Read Path:
  - POC: direct DB reads
  - Scale: Redis cache for notification lists (unread counts, recent N), write-through or write-behind
- Idempotency & Dedup:
  - Use deterministic IDs or idempotency keys per event to avoid duplicates in at-least-once delivery
- Backpressure & Throttling:
  - Rate limit engagement events; collapse similar notifications (e.g., N users liked your post) with time windows
- Observability:
  - Metrics: notifications created/emitted/delivered, socket connections, queue lag, DB latencies
  - Tracing: correlate write → fan-out → delivery

### Performance (POC)
- Single-process Node server comfortably handles ~100 DAUs
- LowDB (sync) is safe for low RPS; writes are small and batched implicitly
- Realtime latency: sub-100ms on localhost; sub-500ms over internet

### Failure Modes & Limitations (POC)
- Single point of failure (SPoF): one server instance, one storage file
- No auth: POC identifies by `userId` only
- No retries/queue: write path fails if process restarts
- No delivery guarantees: best-effort real-time; notifications are persisted though

### Evolution Steps
1) Swap LowDB → Postgres with the same schema; add unique constraints and indexes
2) Introduce Kafka/SQS and workers for fan-out processing
3) Add Redis for socket presence and pub/sub across gateway replicas
4) Implement auth (JWT); bind sockets to authenticated users
5) Add push channels (FCM/APNs) and notification aggregation
6) Partitioning/sharding for follows and notifications if required

### API (POC)
- POST /api/users { username }
- GET /api/users
- POST /api/follow { followerId, followeeId }
- POST /api/posts { authorId, content }
- GET /api/posts?limit=20
- POST /api/engagement { actorId, postId, type: 'like'|'comment', content? }
- GET /api/notifications?userId=...&unread=true|false
- POST /api/notifications/:id/read

### Security & Privacy (Future)
- AuthN/Z, privacy controls, notification preferences, GDPR deletion flows

### Conclusion
This POC focuses on correctness and developer velocity for ~100 DAUs, while laying a clear migration path to a robust, scalable notification platform.
