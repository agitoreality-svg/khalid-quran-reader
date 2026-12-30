// A stand-in for Firebase that obeys the real firestore.rules. It reads that file and runs it: accounts, tokens, documents, batches.
// Run by check_join.py. Not Google's own emulator: the language is read by the small interpreter below.
import http from 'node:http'; import fs from 'node:fs'; import crypto from 'node:crypto'
const SRC = fs.readFileSync(process.argv[2], 'utf8').replace(/\/\/.*$/gm, '')
// ---------------------------------------------------------------- the language
const T = SRC.match(/'(?:[^'\\]|\\.)*'|\$\(|[A-Za-z_]\w*|\d+|\|\||&&|[=!<>]=|[{}()[\],;:.?<>!=+\-*/]/g); let p = 0
const peek = (n = 0) => T[p + n], take = x => { if (x && T[p] !== x) throw new Error(`rules: expected ${x}, got ${T.slice(p, p + 6).join(' ')}`); return T[p++] }
const LEVEL = [['||'], ['&&'], ['==', '!='], ['<', '<=', '>', '>=', 'in', 'is'], ['+', '-']]
function expr() { const c = bin(0); if (peek() !== '?') return c; take(); const a = expr(); take(':'); return ['if', c, a, expr()] }
function bin(l) { if (l === LEVEL.length) return unary(); let a = bin(l + 1); while (LEVEL[l].includes(peek())) { const o = take(); a = [o, a, o === 'is' ? ['str', take()] : bin(l + 1)] } return a }
function unary() { if (peek() === '!') { take(); return ['!', unary()] } return post(prim()) }
function args(end) { const out = []; while (peek() !== end) { out.push(expr()); if (peek() === ',') take() } take(end); return out }
function post(a) { for (;;) { if (peek() === '.') { take(); const k = take(); if (peek() === '(') { take(); a = ['method', a, k, args(')')] } else a = ['dot', a, k] } else if (peek() === '(' && a[0] === 'name') { take(); a = ['call', a[1], args(')')] } else return a } }
function prim() {
  const t = take()
  if (t === '(') { const e = expr(); take(')'); return e }
  if (t === '[') return ['list', args(']')]
  if (t[0] === "'") return ['str', t.slice(1, -1).replace(/\\(.)/g, '$1')]
  if (/^\d/.test(t)) return ['num', +t]
  if (t === '/') { const out = []; for (;;) { if (peek() === '$(') { take(); out.push(expr()); take(')') } else out.push(['str', take()]); if (peek() !== '/') return ['path', out]; take() } }
  return ['name', t]
}
function block() {
  const b = {fns: {}, allow: [], kids: []}; take('{')
  while (peek() !== '}') {
    const t = take()
    if (t === 'function') { const n = take(), ps = []; take('('); while (peek() !== ')') { ps.push(take()); if (peek() === ',') take() } take(')'); take('{'); take('return'); b.fns[n] = {ps, e: expr()}; take(';'); take('}') }
    else if (t === 'allow') { const ops = [take()]; while (peek() === ',') { take(); ops.push(take()) } take(':'); take('if'); b.allow.push({ops: ops.flatMap(o => ({write: ['create', 'update', 'delete'], read: ['get', 'list']})[o] || [o]), e: expr()}); take(';') }
    else if (t === 'match') { const segs = []; while (peek() === '/') { take(); if (peek() === '{') { take(); segs.push({v: take()}); take('}') } else segs.push(take()) } b.kids.push({segs, ...block()}) }
    else throw new Error('rules: ' + t)
  }
  take('}'); return b
}
take('rules_version'); take('='); take(); take(';'); take('service'); take('cloud'); take('.'); take('firestore'); const ROOT = block()
const TS = ms => ({ts: ms}), same = (a, b) => a?.ts != null && b?.ts != null ? a.ts === b.ts : JSON.stringify(a) === JSON.stringify(b), num = x => { const v = x?.ts ?? x; if (typeof v !== 'number') throw new Error('type'); return v }
const bool = x => { if (typeof x !== 'boolean') throw new Error('not a boolean'); return x }
function run(e, s) {
  const [k, a, b, c] = e
  switch (k) {
    case 'str': case 'num': return a
    case 'list': return a.map(x => run(x, s))
    case 'path': return a.map(x => run(x, s)).join('/')
    case 'if': return bool(run(a, s)) ? run(b, s) : run(c, s)
    case '||': { let bad; try { if (bool(run(a, s))) return true } catch (x) { bad = x } if (bool(run(b, s))) return true; if (bad) throw bad; return false }
    case '&&': { let bad; try { if (!bool(run(a, s))) return false } catch (x) { bad = x } if (!bool(run(b, s))) return false; if (bad) throw bad; return true }
    case '!': return !bool(run(a, s))
    case '==': { const x = run(a, s), y = run(b, s); return x === 'NOW' || y === 'NOW' ? (x === 'NOW' ? y : x)?.ts === s.v.request.time.ts : same(x, y) } case '!=': return !same(run(a, s), run(b, s))
    case '<': return num(run(a, s)) < num(run(b, s)); case '<=': return num(run(a, s)) <= num(run(b, s)); case '>': return num(run(a, s)) > num(run(b, s)); case '>=': return num(run(a, s)) >= num(run(b, s))
    case '+': return num(run(a, s)) + num(run(b, s))
    case '-': { const x = run(a, s), d = num(x) - num(run(b, s)); return x?.ts != null ? TS(d) : d }
    case 'in': { const l = run(b, s), x = run(a, s); return Array.isArray(l) ? l.includes(x) : Object.hasOwn(l, x) }
    case 'is': { const x = run(a, s); return ({int: Number.isInteger(x), string: typeof x === 'string', timestamp: x?.ts != null, bool: typeof x === 'boolean'})[b[1]] }
    case 'name': if (a === 'true' || a === 'false') return a === 'true'; if (a === 'null') return null; if (!(a in s.v)) throw new Error('unknown ' + a); return s.v[a]
    case 'dot': { const o = run(a, s); if (o == null || typeof o !== 'object' || !Object.hasOwn(o, b)) throw new Error('no ' + b); return o[b] }
    case 'call': {
      const v = b.map(x => run(x, s))
      if (a === 'exists' || a === 'get') { s.used.add(v[0]); if (s.used.size > 10) throw new Error('too many lookups'); const d = DB.get(v[0].split('/documents/')[1]); if (a === 'exists') return !!d; if (!d) throw new Error('nothing there'); return {data: values(d)} }
      let at = s.f; while (at && !Object.hasOwn(at.fns, a)) at = at.up; if (!at) throw new Error('no function ' + a)
      const f = at.fns[a]; return run(f.e, {...s, f: at, v: {...at.v, ...Object.fromEntries(f.ps.map((n, i) => [n, v[i]]))}})
    }
    case 'method': {
      if (a[0] === 'name' && a[1] === 'duration') { const [n, u] = c.map(x => run(x, s)); return n * ({s: 1e3, m: 6e4, h: 36e5, d: 864e5})[u] }
      if (a[0] === 'name' && a[1] === 'timestamp') { const [y, m, d] = c.map(x => run(x, s)); return TS(Date.UTC(y, m - 1, d)) }
      const o = run(a, s), v = c.map(x => run(x, s))
      if (typeof o === 'string') { if (b === 'matches') return new RegExp('^(?:' + v[0] + ')$').test(o); if (b === 'size') return o.length }
      else if (Array.isArray(o)) { if (b === 'hasOnly') return o.every(x => v[0].includes(x)); if (b === 'hasAll') return v[0].every(x => o.includes(x)); if (b === 'size') return o.length }
      else if (o && typeof o === 'object') { if (b === 'keys') return Object.keys(o); if (b === 'get') return Object.hasOwn(o, v[0]) ? o[v[0]] : v[1]; if (b === 'diff') return {changed: [...new Set([...Object.keys(o), ...Object.keys(v[0])])].filter(k => !same(o[k], v[0][k]))}; if (b === 'affectedKeys') return o.changed }
      throw new Error('method ' + b)
    }
  }
  throw new Error('rules: cannot run ' + k)
}
/** Whether the rules allow one thing at one path. Several matches: any that says yes is enough. */
function allowed(op, path, auth, before, after) {
  const now = clock(), request = {auth, time: TS(now), ...(after ? {resource: {data: after}} : {})}, resource = before ? {data: before} : null, parts = ['databases', '(default)', 'documents', ...path.split('/')]
  const walk = (m, i, up, v) => m.kids.some(k => {
    if (i + k.segs.length > parts.length) return false
    const w = {...v}
    for (let j = 0; j < k.segs.length; j++) { if (typeof k.segs[j] === 'string') { if (k.segs[j] !== parts[i + j]) return false } else w[k.segs[j].v] = parts[i + j] }
    const f = {fns: k.fns, up, v: w}, at = i + k.segs.length
    if (at === parts.length && k.allow.some(a => { if (!a.ops.includes(op)) return false; try { return run(a.e, {f, v: w, used: new Set()}) === true } catch (e) { if (process.env.WHY) console.error(op, path, e.message); return false } })) return true
    return walk(k, at, f, w)
  })
  return walk(ROOT, 0, null, {request, resource})
}
// ---------------------------------------------------------------- the database and the accounts
const DB = new Map(), USERS = new Map(), LOG = []; let shift = 0, down = 0
const clock = () => Date.now() + shift
const value = v => v.integerValue != null ? Number(v.integerValue) : v.timestampValue ? TS(Date.parse(v.timestampValue)) : v.stringValue, values = d => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, value(v)]))
const PRE = 'projects/test-family/databases/(default)/documents/'
const ticket = u => ({idToken: Buffer.from(JSON.stringify({uid: u.uid, email: u.email, till: Date.now() + 36e5})).toString('base64url'), refreshToken: 'r-' + u.uid, expiresIn: '3600', localId: u.uid})
const person = req => { const t = (req.headers.authorization || '').replace('Bearer ', ''); if (!t) return null; const x = JSON.parse(Buffer.from(t, 'base64url')); if (x.till < Date.now() || !USERS.has(x.uid)) throw 401; return {uid: x.uid, token: {...(x.email ? {email: x.email} : {}), firebase: {sign_in_provider: x.email ? 'password' : 'anonymous'}}} }
const add = u => { const x = {uid: crypto.randomBytes(14).toString('hex'), ...u}; USERS.set(x.uid, x); return x }
http.createServer((req, res) => {
  let raw = ''; req.on('data', d => raw += d); req.on('end', () => {
    const say = (code, o) => { res.writeHead(code, {'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization,content-type'}); res.end(JSON.stringify(o)) }
    try {
      if (req.method === 'OPTIONS') return say(200, {})
      const u = new URL(req.url, 'http://x'), path = decodeURIComponent(u.pathname)
      if (path === '/_test') { const x = JSON.parse(raw); if ('shift' in x) shift = x.shift; if ('down' in x) down = x.down; if (x.user) add(x.user); if (x.forget) USERS.delete(x.forget); if (x.put) DB.set(...x.put); return say(200, {docs: Object.fromEntries([...DB].map(([k, d]) => [k, values(d)])), log: LOG.splice(0), users: USERS.size}) }
      if (down) return say(down, {error: {}})
      if (path === '/auth/accounts:signUp') return say(200, ticket(add({})))
      if (path === '/auth/accounts:signInWithPassword') { const x = JSON.parse(raw), who = [...USERS.values()].find(y => y.email === x.email && y.password === x.password); return who ? say(200, ticket(who)) : say(400, {error: {message: 'INVALID_LOGIN_CREDENTIALS'}}) }
      if (path === '/auth/token') { const who = USERS.get(new URLSearchParams(raw).get('refresh_token').slice(2)); if (!who) return say(400, {error: {message: 'USER_NOT_FOUND'}}); const t = ticket(who); return say(200, {id_token: t.idToken, refresh_token: t.refreshToken, expires_in: '3600', user_id: who.uid}) }
      const auth = person(req), at = path.replace('/v1/' + PRE, ''), no = () => say(403, {error: {message: 'Missing or insufficient permissions.'}})
      if (path === '/v1/' + PRE.slice(0, -1) + ':commit') {
        const next = new Map()
        for (const w of JSON.parse(raw).writes) {
          const key = (w.delete || w.update.name).replace(PRE, ''), had = DB.get(key)
          if (w.delete) { LOG.push('delete ' + key.split('/').slice(0, 1)); if (!allowed('delete', key, auth, had && values(had))) return no(); next.set(key, null); continue }
          if (w.currentDocument?.exists && !had) return say(404, {error: {}})
          const f = w.updateMask ? {...had, ...w.update.fields} : {...w.update.fields}
          for (const t of w.updateTransforms || []) f[t.fieldPath] = {timestampValue: new Date(clock()).toISOString()}
          const op = had ? 'update' : 'create'; LOG.push(op + ' ' + key.split('/')[0]); const b4 = clock; if (!allowed(op, key, auth, had && values(had), Object.fromEntries(Object.entries(f).map(([k, v]) => [k, w.updateTransforms?.some(t => t.fieldPath === k) ? 'NOW' : value(v)])))) return no(); next.set(key, f)
        }
        for (const [k, v] of next) v ? DB.set(k, v) : DB.delete(k)
        return say(200, {writeResults: []})
      }
      const parts = at.split('/'), doc = k => ({name: PRE + k, fields: DB.get(k)})
      if (parts.length % 2) { LOG.push('list ' + parts[0]); if (!allowed('list', at + '/{any}', auth, null)) return no(); const mask = u.searchParams.getAll('mask.fieldPaths'), l = [...DB.keys()].filter(k => k.startsWith(at + '/') && k.split('/').length === parts.length + 1).map(doc).map(d => mask.length ? {...d, fields: Object.fromEntries(mask.filter(m => d.fields[m]).map(m => [m, d.fields[m]]))} : d); return say(200, l.length ? {documents: l} : {}) }
      LOG.push('get ' + parts[0]); const had = DB.get(at); if (!allowed('get', at, auth, had && values(had))) return no(); return had ? say(200, doc(at)) : say(404, {error: {}})
    } catch (e) { if (e === 401) return say(401, {error: {message: 'token'}}); console.error(e); say(500, {error: {message: String(e)}}) }
  })
}).listen(0, '127.0.0.1', function () { console.log(this.address().port) })
