import { execFileSync, spawn } from 'node:child_process'
import pg from 'pg'

const PG = process.env.LOCAL_PG ?? 'postgres://postgres:x@localhost:5433'
export default async function setup() {
  execFileSync('scripts/testdb.sh', ['stylist_test'], { env: { ...process.env, LOCAL_PG: PG }, stdio: 'pipe' })
  // Open all day, every day, so the tests don't depend on when they run.
  const db = new pg.Client(`${PG}/stylist_test`)
  await db.connect()
  await db.query(`update settings set data = '{"openMin":0,"closeMin":1440,"noticeMinutes":0,"slotStep":15}'; delete from staff_hours; insert into staff_hours select id, d, 0, 1440 from staff, generate_series(0,6) d`)
  await db.end()
  const app = spawn('npx', ['cf', 'dev', '--port', '5198', '--strictPort'], { env: { ...process.env, CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_DB: `${PG}/stylist_test`, CF_SEND_TELEMETRY: 'false' }, detached: true, stdio: 'pipe' })
  let log = ''
  app.stdout.on('data', (d) => (log += d)); app.stderr.on('data', (d) => (log += d))
  for (let i = 0; ; i++) {
    if (await fetch('http://localhost:5198/api/catalog').then((r) => r.ok, () => false)) break
    if (i > 60) { try { process.kill(-app.pid!) } catch { /* gone */ } throw new Error('The app did not start:\n' + log) }
    await new Promise((r) => setTimeout(r, 500))
  }
  return () => { try { process.kill(-app.pid!) } catch { /* gone */ } if (/"event":"error"/.test(log)) console.error('Server errors:\n' + log.split('\n').filter((l) => l.includes('"event":"error"')).join('\n')) }
}
