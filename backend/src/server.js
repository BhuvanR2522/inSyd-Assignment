import express from 'express'
import cors from 'cors'
import morgan from 'morgan'
import http from 'http'
import { Server as SocketIOServer } from 'socket.io'
import { v4 as uuid } from 'uuid'
import { db, initDb, persistDb } from './db.js'

const PORT = process.env.PORT || 4000
const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || 'http://localhost:5173'

const app = express()
const server = http.createServer(app)
const io = new SocketIOServer(server, {
	cors: {
		origin: FRONTEND_ORIGIN,
		methods: ['GET', 'POST']
	}
})

app.use(cors({ origin: FRONTEND_ORIGIN }))
app.use(express.json())
app.use(morgan('dev'))

await initDb()

// userId -> Set(socketId)
const userSockets = new Map()

function attachSocket(io) {
	io.on('connection', (socket) => {
		let identifiedUserId = null

		socket.on('identify', (userId) => {
			identifiedUserId = String(userId)
			if (!userSockets.has(identifiedUserId)) {
				userSockets.set(identifiedUserId, new Set())
			}
			userSockets.get(identifiedUserId).add(socket.id)
		})

		socket.on('disconnect', () => {
			if (identifiedUserId && userSockets.has(identifiedUserId)) {
				userSockets.get(identifiedUserId).delete(socket.id)
				if (userSockets.get(identifiedUserId).size === 0) {
					userSockets.delete(identifiedUserId)
				}
			}
		})
	})
}

function emitToUser(userId, event, payload) {
	const sockets = userSockets.get(String(userId))
	if (!sockets) return
	sockets.forEach((sid) => io.to(sid).emit(event, payload))
}

function nowIso() {
	return new Date().toISOString()
}

function requireBody(fields, body) {
	for (const f of fields) {
		if (body[f] === undefined || body[f] === null || body[f] === '') {
			const err = new Error(`Missing field: ${f}`)
			err.status = 400
			throw err
		}
	}
}

function getUser(userId) {
	return db.data.users.find((u) => u.id === userId)
}

// Routes
app.post('/api/users', async (req, res, next) => {
	try {
		requireBody(['username'], req.body)
		const { username } = req.body
		const exists = db.data.users.find(
			(u) => u.username.toLowerCase() === String(username).toLowerCase()
		)
		if (exists) {
			return res.status(409).json({ error: 'Username already exists' })
		}
		const user = { id: uuid(), username: String(username), createdAt: nowIso() }
		db.data.users.push(user)
		await persistDb()
		res.json(user)
	} catch (e) {
		next(e)
	}
})

app.get('/api/users', (req, res) => {
	res.json(db.data.users)
})

app.post('/api/follow', async (req, res, next) => {
	try {
		requireBody(['followerId', 'followeeId'], req.body)
		const { followerId, followeeId } = req.body
		if (followerId === followeeId) return res.status(400).json({ error: 'Cannot follow self' })
		const follower = getUser(followerId)
		const followee = getUser(followeeId)
		if (!follower || !followee) return res.status(404).json({ error: 'User not found' })
		const exists = db.data.follows.find(
			(f) => f.followerId === followerId && f.followeeId === followeeId
		)
		if (exists) return res.json(exists)
		const rel = { followerId, followeeId, createdAt: nowIso() }
		db.data.follows.push(rel)
		await persistDb()
		res.json(rel)
	} catch (e) {
		next(e)
	}
})

app.post('/api/posts', async (req, res, next) => {
	try {
		requireBody(['authorId', 'content'], req.body)
		const { authorId, content } = req.body
		const author = getUser(authorId)
		if (!author) return res.status(404).json({ error: 'Author not found' })

		const post = { id: uuid(), authorId, content: String(content), createdAt: nowIso() }
		db.data.posts.push(post)

		// Fan-out to followers
		const followers = db.data.follows
			.filter((f) => f.followeeId === authorId)
			.map((f) => f.followerId)

		for (const followerId of followers) {
			const notif = {
				id: uuid(),
				userId: followerId,
				type: 'new_post',
				actorId: authorId,
				postId: post.id,
				content: post.content,
				createdAt: nowIso()
			}
			db.data.notifications.push(notif)
			emitToUser(followerId, 'notification', notif)
		}

		await persistDb()
		res.json(post)
	} catch (e) {
		next(e)
	}
})

app.get('/api/posts', (req, res) => {
	const limit = Number(req.query.limit || 20)
	const posts = [...db.data.posts]
		.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
		.slice(0, limit)
	res.json(posts)
})

app.post('/api/engagement', async (req, res, next) => {
	try {
		requireBody(['actorId', 'postId', 'type'], req.body)
		const { actorId, postId, type, content } = req.body
		if (!['like', 'comment'].includes(type)) {
			return res.status(400).json({ error: 'Invalid type' })
		}
		const actor = getUser(actorId)
		if (!actor) return res.status(404).json({ error: 'Actor not found' })
		const post = db.data.posts.find((p) => p.id === postId)
		if (!post) return res.status(404).json({ error: 'Post not found' })

		const engagement = {
			id: uuid(),
			actorId,
			postId,
			type,
			content: type === 'comment' ? String(content || '') : undefined,
			createdAt: nowIso()
		}
		db.data.engagements.push(engagement)

		if (post.authorId !== actorId) {
			const notif = {
				id: uuid(),
				userId: post.authorId,
				type,
				actorId,
				postId,
				engagementId: engagement.id,
				content: engagement.content,
				createdAt: nowIso()
			}
			db.data.notifications.push(notif)
			emitToUser(post.authorId, 'notification', notif)
		}

		await persistDb()
		res.json(engagement)
	} catch (e) {
		next(e)
	}
})

app.get('/api/notifications', (req, res) => {
	const userId = String(req.query.userId || '')
	if (!userId) return res.status(400).json({ error: 'Missing userId' })
	const unread = req.query.unread
	let notifs = db.data.notifications.filter((n) => n.userId === userId)
	if (unread === 'true') notifs = notifs.filter((n) => !n.readAt)
	notifs.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
	res.json(notifs)
})

app.post('/api/notifications/:id/read', async (req, res, next) => {
	try {
		const id = req.params.id
		const n = db.data.notifications.find((x) => x.id === id)
		if (!n) return res.status(404).json({ error: 'Not found' })
		n.readAt = nowIso()
		await persistDb()
		res.json(n)
	} catch (e) {
		next(e)
	}
})

app.use((err, req, res, next) => {
	const status = err.status || 500
	res.status(status).json({ error: err.message || 'Server error' })
})

attachSocket(io)

server.listen(PORT, () => {
	console.log(`API listening on http://localhost:${PORT}`)
})
