import { sql } from 'drizzle-orm'
import { at, addDays } from '../shared/time.ts'
import type { Tx } from './db.ts'

export interface Numbers { id: string; name: string; visits: number; rebooked: number; back90: number | null; back90Of: number; noShows: number; noShowOf: number; online: number; booked: number; chair: number | null; amount: number }
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v))

/**
 * The five numbers for a period, per stylist, per service, or in total.
 * Rebooked: at the end of the visit's day, a later visit was already booked.
 * Back in 90 days: only counts visits that are at least 90 days old, so new clients don't drag it down.
 */
export async function results(db: Tx, from: string, to: string, staffId?: string, by: 'staff' | 'service' | 'all' = staffId ? 'staff' : 'all'): Promise<Numbers[]> {
  const [a, b] = [at(from, 0).toISOString(), at(addDays(to, 1), 0).toISOString()]
  const key = by === 'staff' ? sql`p.id::text` : by === 'service' ? sql`s.id` : sql`'all'`
  const name = by === 'staff' ? sql`p.name` : by === 'service' ? sql`s.name` : sql`'All'`
  const r = await db.execute(sql`
    with v as (
      select v.*, (v.starts_at at time zone 'Asia/Yangon')::date as day from visits v where v.starts_at >= ${a} and v.starts_at < ${b}
    ), parts as (
      select distinct ${key} as id, ${name} as name, v.id as vid, v.status, v.source, v.client_id, v.starts_at, v.day, v.created_at
      from v join visit_items i on i.visit_id = v.id join staff p on p.id = i.staff_id join services s on s.id = i.service_id
      where ${staffId ? sql`p.id = ${staffId}` : sql`true`}
    ), money as (
      select ${key} as id, sum(case when t.total > 0 then pay.amount::numeric * i.price / t.total when t.n > 0 then pay.amount::numeric / t.n else 0 end) as amount
      from v join payments pay on pay.visit_id = v.id and pay.voided_at is null
      join lateral (select sum(price) total, count(*) n from visit_items where visit_id = v.id) t on true
      join visit_items i on i.visit_id = v.id join staff p on p.id = i.staff_id join services s on s.id = i.service_id
      where ${staffId ? sql`p.id = ${staffId}` : sql`true`} group by 1
    )
    select x.id, x.name,
      count(*) filter (where x.status = 'done') as visits,
      count(*) filter (where x.status = 'done' and exists (
        select 1 from visits n where n.client_id = x.client_id and n.starts_at > x.starts_at and n.id <> x.vid
          and (n.starts_at at time zone 'Asia/Yangon')::date > x.day and n.created_at < ((x.day + 1)::timestamp at time zone 'Asia/Yangon'))) as rebooked,
      count(*) filter (where x.status = 'done' and x.starts_at < now() - interval '90 days' and exists (
        select 1 from visits n where n.client_id = x.client_id and n.status = 'done' and n.id <> x.vid and n.starts_at > x.starts_at and n.starts_at <= x.starts_at + interval '90 days')) as back90,
      count(*) filter (where x.status = 'done' and x.starts_at < now() - interval '90 days') as back90_of,
      count(*) filter (where x.status = 'no_show') as no_shows,
      count(*) filter (where x.status in ('done','no_show','to_pay','in_service','arrived')) as no_show_of,
      count(*) filter (where x.source = 'online' and x.status <> 'cancelled') as online,
      count(*) filter (where x.status <> 'cancelled' and x.source <> 'walkin') as booked,
      coalesce(max(m.amount), 0) as amount
    from parts x left join money m on m.id = x.id group by x.id, x.name order by visits desc, x.name`)
  const chair = by === 'service' ? new Map<string, number>() : await chairTime(db, from, to, by === 'staff')
  return r.rows.map((x) => ({
    id: String(x.id), name: String(x.name), visits: num(x.visits)!, rebooked: num(x.rebooked)!, back90: num(x.back90), back90Of: num(x.back90_of)!, noShows: num(x.no_shows)!, noShowOf: num(x.no_show_of)!,
    online: num(x.online)!, booked: num(x.booked)!, amount: Math.round(num(x.amount)!), chair: chair.get(String(x.id)) ?? null,
  }))
}

/** Booked minutes out of working minutes, without days off, blocked time and closed days. */
async function chairTime(db: Tx, from: string, to: string, perStaff: boolean) {
  const r = await db.execute(sql`
    with days as (select d::date as day from generate_series(${from}::date, ${to}::date, '1 day') d where not exists (select 1 from closures c where c.day = d::date)),
    shift as (
      select h.staff_id, d.day, tstzrange((d.day::timestamp + h.start_min * interval '1 minute') at time zone 'Asia/Yangon', (d.day::timestamp + h.end_min * interval '1 minute') at time zone 'Asia/Yangon') as r
      from days d join staff_hours h on h.weekday = extract(dow from d.day) join staff p on p.id = h.staff_id and p.active
    ), used as (
      select s.staff_id, extract(epoch from upper(s.r) - lower(s.r)) as total,
        coalesce((select sum(extract(epoch from upper(x) - lower(x))) from time_off t, lateral (select s.r * tstzrange(t.starts_at, t.ends_at) x) q where t.staff_id = s.staff_id and t.status = 'approved' and t.starts_at < upper(s.r) and t.ends_at > lower(s.r)), 0) as off,
        coalesce((select sum(extract(epoch from upper(x) - lower(x))) from visit_items i, lateral (select s.r * tstzrange(i.starts_at, i.ends_at) x) q where i.staff_id = s.staff_id and i.holds and not i.overlap_ok and i.starts_at < upper(s.r) and i.ends_at > lower(s.r)), 0) as busy
      from shift s
    )
    select ${perStaff ? sql`staff_id::text` : sql`'all'`} as id, sum(busy) / nullif(sum(greatest(total - off, 0)), 0) as share from used group by 1`)
  return new Map(r.rows.filter((x) => x.share !== null).map((x) => [String(x.id), Math.min(1, Number(x.share))]))
}
