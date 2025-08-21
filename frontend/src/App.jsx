import React, { useEffect, useMemo, useState } from 'react'
import { io } from 'socket.io-client'

const socket = io('http://localhost:4000', { autoConnect: true })

function useSocketIdentify(currentUserId) {
	useEffect(() => {
		if (!currentUserId) return
		socket.emit('identify', currentUserId)
	}, [currentUserId])
}

async function api(path, opts = {}) {
	const res = await fetch(path, {
		method: opts.method || 'GET',
		headers: { 'Content-Type': 'application/json' },
		body: opts.body ? JSON.stringify(opts.body) : undefined
	})
	if (!res.ok) throw new Error(await res.text())
	return res.json()
}

export default function App() {
	const [users, setUsers] = useState([])
	const [currentUserId, setCurrentUserId] = useState('')
	const [username, setUsername] = useState('')
	const [postContent, setPostContent] = useState('')
	const [posts, setPosts] = useState([])
	const [followTargetId, setFollowTargetId] = useState('')
	const [notifications, setNotifications] = useState([])
	const [highlightMap, setHighlightMap] = useState({})
	const [commentText, setCommentText] = useState('')
	const [engagePostId, setEngagePostId] = useState('')

	useSocketIdentify(currentUserId)

	useEffect(() => {
		api('/api/users').then(setUsers)
		api('/api/posts').then(setPosts)
	}, [])

	useEffect(() => {
		if (!currentUserId) return
		api(`/api/notifications?userId=${currentUserId}`).then(setNotifications)
	}, [currentUserId])

	useEffect(() => {
		function onNotif(n) {
			if (n.userId === currentUserId) {
				setNotifications((prev) => [n, ...prev])
				setHighlightMap((prev) => ({ ...prev, [n.id]: true }))
				setTimeout(() => setHighlightMap((prev) => ({ ...prev, [n.id]: false })), 1400)
			}
		}
		socket.on('notification', onNotif)
		return () => socket.off('notification', onNotif)
	}, [currentUserId])

	const currentUser = useMemo(
		() => users.find((u) => u.id === currentUserId) || null,
		[users, currentUserId]
	)

	async function createUser(e) {
		e.preventDefault()
		if (!username.trim()) return
		const u = await api('/api/users', { method: 'POST', body: { username } })
		setUsers((prev) => [...prev, u])
		setUsername('')
	}

	async function follow() {
		if (!currentUserId || !followTargetId || currentUserId === followTargetId) return
		await api('/api/follow', { method: 'POST', body: { followerId: currentUserId, followeeId: followTargetId } })
		alert('Followed!')
	}

	async function createPost(e) {
		e.preventDefault()
		if (!currentUserId || !postContent.trim()) return
		const p = await api('/api/posts', { method: 'POST', body: { authorId: currentUserId, content: postContent } })
		setPosts((prev) => [p, ...prev])
		setPostContent('')
	}

	async function like(postId) {
		if (!currentUserId) return
		await api('/api/engagement', { method: 'POST', body: { actorId: currentUserId, postId, type: 'like' } })
	}

	async function comment(postId) {
		if (!currentUserId || !commentText.trim()) return
		await api('/api/engagement', { method: 'POST', body: { actorId: currentUserId, postId, type: 'comment', content: commentText } })
		setCommentText('')
	}

	async function markRead(id) {
		await api(`/api/notifications/${id}/read`, { method: 'POST' })
		setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n)))
	}

	return (
		<div className="layout">
			<div className="panel">
				<h3>Users</h3>
				<form onSubmit={createUser} className="row">
					<input className="input" placeholder="username" value={username} onChange={(e) => setUsername(e.target.value)} />
					<button className="btn" type="submit">Create</button>
				</form>
				<select className="select space-top" value={currentUserId} onChange={(e) => setCurrentUserId(e.target.value)}>
					<option value="">Select current user</option>
					{users.map((u) => (
						<option key={u.id} value={u.id}>{u.username}</option>
					))}
				</select>
				<div className="space-top">
					<select className="select" value={followTargetId} onChange={(e) => setFollowTargetId(e.target.value)}>
						<option value="">Follow user</option>
						{users.filter(u => u.id !== currentUserId).map((u) => (
							<option key={u.id} value={u.id}>{u.username}</option>
						))}
					</select>
					<button className="btn space-top" onClick={follow}>Follow</button>
				</div>
			</div>
			<div className="panel">
				<h3>Feed</h3>
				<form onSubmit={createPost} className="row">
					<input className="input" placeholder="what's happening?" value={postContent} onChange={(e) => setPostContent(e.target.value)} />
					<button className="btn" type="submit">Post</button>
				</form>
				<div className="row space-top">
					<select className="select" value={engagePostId} onChange={(e) => setEngagePostId(e.target.value)}>
						<option value="">Select post</option>
						{posts.map((p) => (
							<option key={p.id} value={p.id}>{p.content.slice(0, 20)}...</option>
						))}
					</select>
					<button className="btn" disabled={!engagePostId} onClick={() => like(engagePostId)}>Like</button>
					<input className="input" placeholder="comment" value={commentText} onChange={(e) => setCommentText(e.target.value)} />
					<button className="btn" disabled={!engagePostId || !commentText.trim()} onClick={() => comment(engagePostId)}>Comment</button>
				</div>
				<ul className="list space-top">
					{posts.map((p) => (
						<li key={p.id} className="card">
							<div style={{ fontWeight: 600 }}>{users.find(u => u.id === p.authorId)?.username || p.authorId}</div>
							<div>{p.content}</div>
							<small>{new Date(p.createdAt).toLocaleString()}</small>
						</li>
					))}
				</ul>
			</div>
			<div className="panel">
				<h3>Notifications</h3>
				{!currentUser && <div>Select a user to view notifications.</div>}
				<ul className="list space-top">
					{notifications.map((n) => (
						<li key={n.id} className={`notif-item ${!n.readAt ? 'unread' : ''} ${highlightMap[n.id] ? 'highlight' : ''}`}>
							<div className="header-row">
								<span>
									{n.type === 'new_post' && (
										<span><b>{users.find(u => u.id === n.actorId)?.username || n.actorId}</b> posted: {n.content}</span>
									)}
									{n.type === 'like' && (
										<span><b>{users.find(u => u.id === n.actorId)?.username || n.actorId}</b> liked your post</span>
									)}
									{n.type === 'comment' && (
										<span><b>{users.find(u => u.id === n.actorId)?.username || n.actorId}</b> commented: {n.content}</span>
									)}
								</span>
								<small>{new Date(n.createdAt).toLocaleString()}</small>
							</div>
							{!n.readAt && <button className="btn space-top" onClick={() => markRead(n.id)}>Mark as read</button>}
						</li>
					))}
				</ul>
			</div>
		</div>
	)
}
