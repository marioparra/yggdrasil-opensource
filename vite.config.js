import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// The changes API, a tiny middleware living inside the Vite dev server.
// Browser JS can't write files, and I didn't want to run a separate backend
// just to save edits, so the dev server itself persists the change log to
// disk. One hard-won detail: the log lives OUTSIDE public/ on purpose,
// because Vite full-reloads the page whenever anything in public/ changes,
// which meant the app reloaded on every single save.
const CHANGES_PATH = path.join(
  path.dirname(fileURLToPath(import.meta.url)), 'changes.json',
)

function readChanges() {
  try { return JSON.parse(fs.readFileSync(CHANGES_PATH, 'utf8')) }
  catch { return [] }
}

function writeChanges(list) {
  // Write to a temp file and rename it into place, so a crash mid-write
  // can't leave a half-written (and unparseable) log behind.
  const tmp = CHANGES_PATH + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(list, null, 1), 'utf8')
  fs.renameSync(tmp, CHANGES_PATH)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = ''
    req.on('data', (c) => { data += c })
    req.on('end', () => {
      try { resolve(data ? JSON.parse(data) : null) }
      catch (e) { reject(e) }
    })
    req.on('error', reject)
  })
}

function changesApi() {
  const handler = async (req, res, next) => {
    if (!req.url || !req.url.startsWith('/api/changes')) return next()
    res.setHeader('Content-Type', 'application/json')
    try {
      if (req.method === 'GET') {
        res.end(JSON.stringify(readChanges()))
        return
      }
      if (req.method === 'POST') {
        const body = await readBody(req)
        const entries = Array.isArray(body) ? body : [body]
        const list = readChanges()
        for (const e of entries) {
          if (!e || typeof e !== 'object') continue
          e.id = e.id || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
          e.timestamp = e.timestamp || new Date().toISOString()
          e.author = e.author ?? null
          e.undone = !!e.undone
          list.push(e)
        }
        writeChanges(list)
        res.end(JSON.stringify(list))
        return
      }
      if (req.method === 'PATCH') {
        // PATCH /api/changes/{id} with body {undone: true|false}
        const id = decodeURIComponent(req.url.split('/').pop().split('?')[0])
        const body = await readBody(req)
        const list = readChanges()
        const entry = list.find((c) => c.id === id)
        if (!entry) {
          res.statusCode = 404
          res.end(JSON.stringify({ error: `no change with id ${id}` }))
          return
        }
        entry.undone = !!body.undone
        writeChanges(list)
        res.end(JSON.stringify(list))
        return
      }
      res.statusCode = 405
      res.end(JSON.stringify({ error: 'method not allowed' }))
    } catch (err) {
      res.statusCode = 500
      res.end(JSON.stringify({ error: String(err) }))
    }
  }

  return {
    name: 'changes-api',
    configureServer(server) { server.middlewares.use(handler) },
    configurePreviewServer(server) { server.middlewares.use(handler) },
    // A static deploy has no server and no middleware, so read-only builds
    // fetch /changes.json as a plain file instead. This emits the current
    // log into dist/ at build time, which keeps the source log out of
    // public/ (see the note at the top about full reloads).
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'changes.json',
        source: JSON.stringify(readChanges()),
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), changesApi()],
})
