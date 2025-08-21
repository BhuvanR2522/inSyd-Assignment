import { join } from 'node:path'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const dataDir = join(process.cwd(), 'data')
if (!existsSync(dataDir)) {
	mkdirSync(dataDir, { recursive: true })
}
const file = join(dataDir, 'db.json')

const defaultData = { users: [], follows: [], posts: [], engagements: [], notifications: [] }

export const db = { data: structuredClone(defaultData) }

export async function initDb() {
	try {
		if (existsSync(file)) {
			const raw = readFileSync(file, 'utf-8')
			const parsed = raw ? JSON.parse(raw) : {}
			db.data = {
				users: Array.isArray(parsed.users) ? parsed.users : [],
				follows: Array.isArray(parsed.follows) ? parsed.follows : [],
				posts: Array.isArray(parsed.posts) ? parsed.posts : [],
				engagements: Array.isArray(parsed.engagements) ? parsed.engagements : [],
				notifications: Array.isArray(parsed.notifications) ? parsed.notifications : []
			}
		} else {
			writeFileSync(file, JSON.stringify(defaultData, null, 2), 'utf-8')
			db.data = structuredClone(defaultData)
		}
	} catch (e) {
		// Fallback to defaults if file is corrupted
		writeFileSync(file, JSON.stringify(defaultData, null, 2), 'utf-8')
		db.data = structuredClone(defaultData)
	}
}

export async function persistDb() {
	writeFileSync(file, JSON.stringify(db.data, null, 2), 'utf-8')
}
