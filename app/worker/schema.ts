import { sql } from 'drizzle-orm'
import { boolean, date, index, integer, jsonb, pgTable, primaryKey, smallint, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import type { Answers, Ask, Mode, Role, Settings, Source, VisitStatus } from '../shared/rules.ts'

const ts = (name: string) => timestamp(name, { withTimezone: true })
const id = () => uuid('id').primaryKey().defaultRandom()
const created = () => ts('created_at').notNull().defaultNow()

/* ---- login (Better Auth) ---- */
export const user = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  phoneNumber: text('phone_number').unique(),
  phoneNumberVerified: boolean('phone_number_verified').default(false),
  role: text('role').$type<Role>().notNull().default('client'),
  active: boolean('active').notNull().default(true),
  locale: text('locale').$type<'en' | 'my'>().notNull().default('en'),
  createdAt: created(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
})
export const session = pgTable('session', {
  id: text('id').primaryKey(),
  token: text('token').notNull().unique(),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  expiresAt: ts('expires_at').notNull(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  createdAt: created(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
}, (t) => [index('session_user').on(t.userId)])
export const account = pgTable('account', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: ts('access_token_expires_at'),
  refreshTokenExpiresAt: ts('refresh_token_expires_at'),
  scope: text('scope'),
  password: text('password'),
  createdAt: created(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
}, (t) => [index('account_user').on(t.userId)])
export const verification = pgTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: ts('expires_at').notNull(),
  createdAt: created(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
})
/** One-time links to set a password: staff invites and client resets. Only a hash is stored. */
export const accessLinks = pgTable('access_links', {
  tokenHash: text('token_hash').primaryKey(),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  kind: text('kind').$type<'invite' | 'reset'>().notNull(),
  expiresAt: ts('expires_at').notNull(),
  usedAt: ts('used_at'),
  createdBy: text('created_by'),
  createdAt: created(),
})

/* ---- salon setup ---- */
export const settings = pgTable('settings', { id: smallint('id').primaryKey().default(1), data: jsonb('data').$type<Partial<Settings>>().notNull() })
export const categories = pgTable('categories', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  nameMy: text('name_my').notNull().default(''),
  photo: text('photo'),
  sort: integer('sort').notNull().default(0),
})
export const services = pgTable('services', {
  id: text('id').primaryKey(),
  categoryId: text('category_id').notNull().references(() => categories.id),
  name: text('name').notNull(),
  nameMy: text('name_my').notNull().default(''),
  minutes: integer('minutes').notNull(),
  price: integer('price').notNull(),
  priceFrom: boolean('price_from').notNull().default(false),
  mode: text('mode').$type<Mode>().notNull().default('instant'),
  ask: text('ask').$type<Ask>().notNull().default('none'),
  /** Minutes added for old gel or long hair, or saved on a lash refill. */
  askMinutes: integer('ask_minutes').notNull().default(0),
  consultMinutes: integer('consult_minutes').notNull().default(30),
  roomKind: text('room_kind'),
  femaleOnly: boolean('female_only').notNull().default(false),
  discreet: boolean('discreet').notNull().default(false),
  /** Colour or perm has waiting time, so front desk may fit a short service in. */
  hasWait: boolean('has_wait').notNull().default(false),
  returnWeeks: integer('return_weeks').notNull().default(0),
  /** Offered as an extra when booking something else. */
  addon: boolean('addon').notNull().default(false),
  active: boolean('active').notNull().default(true),
  sort: integer('sort').notNull().default(0),
})
export const staff = pgTable('staff', {
  id: id(),
  userId: text('user_id').unique().references(() => user.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  nameMy: text('name_my').notNull().default(''),
  title: text('title').notNull().default(''),
  gender: text('gender').$type<'female' | 'male'>(),
  photoKey: text('photo_key'),
  active: boolean('active').notNull().default(true),
  sort: integer('sort').notNull().default(0),
})
export const staffServices = pgTable('staff_services', {
  staffId: uuid('staff_id').notNull().references(() => staff.id, { onDelete: 'cascade' }),
  serviceId: text('service_id').notNull().references(() => services.id, { onDelete: 'cascade' }),
}, (t) => [primaryKey({ columns: [t.staffId, t.serviceId] })])
/** Weekly hours. No row for a weekday means a regular day off. */
export const staffHours = pgTable('staff_hours', {
  staffId: uuid('staff_id').notNull().references(() => staff.id, { onDelete: 'cascade' }),
  weekday: smallint('weekday').notNull(),
  startMin: integer('start_min').notNull(),
  endMin: integer('end_min').notNull(),
}, (t) => [primaryKey({ columns: [t.staffId, t.weekday] })])
export const rooms = pgTable('rooms', {
  id: id(),
  name: text('name').notNull(),
  kind: text('kind').notNull(),
  active: boolean('active').notNull().default(true),
})
export const closures = pgTable('closures', { day: date('day').primaryKey(), reason: text('reason').notNull().default('') })
/** Blocked time and days off. Only approved rows close the calendar. */
export const timeOff = pgTable('time_off', {
  id: id(),
  staffId: uuid('staff_id').notNull().references(() => staff.id, { onDelete: 'cascade' }),
  startsAt: ts('starts_at').notNull(),
  endsAt: ts('ends_at').notNull(),
  kind: text('kind').$type<'block' | 'day_off'>().notNull(),
  status: text('status').$type<'approved' | 'pending' | 'declined'>().notNull().default('approved'),
  reason: text('reason').notNull().default(''),
  createdBy: text('created_by'),
  createdAt: created(),
}, (t) => [index('time_off_when').on(t.startsAt)])

/* ---- clients and visits ---- */
export const clients = pgTable('clients', {
  id: id(),
  userId: text('user_id').unique().references(() => user.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  phone: text('phone').notNull(),
  phoneVerifiedAt: ts('phone_verified_at'),
  /** Set when someone signs up with a number that already belongs to a client. Front desk checks in person, then merges. */
  duplicateOf: uuid('duplicate_of'),
  allergies: text('allergies').notNull().default(''),
  preferences: text('preferences').notNull().default(''),
  deskNote: text('desk_note').notNull().default(''),
  locale: text('locale').$type<'en' | 'my'>().notNull().default('en'),
  createdAt: created(),
}, (t) => [uniqueIndex('clients_phone').on(t.phone).where(sql`duplicate_of is null`), index('clients_name').on(t.name)])
export const visits = pgTable('visits', {
  id: id(),
  clientId: uuid('client_id').notNull().references(() => clients.id),
  /** Name typed on a guest booking, in case the phone already belongs to someone else. */
  bookedName: text('booked_name').notNull(),
  status: text('status').$type<VisitStatus>().notNull(),
  source: text('source').$type<Source>().notNull(),
  startsAt: ts('starts_at').notNull(),
  endsAt: ts('ends_at').notNull(),
  answers: jsonb('answers').$type<Answers>().notNull().default({}),
  firstVisit: boolean('first_visit').notNull().default(false),
  wantsOtherTime: boolean('wants_other_time').notNull().default(false),
  deskNote: text('desk_note').notNull().default(''),
  /** Opens this one visit without signing in, from the link in the Viber message. */
  token: text('token').notNull().unique(),
  arrivedAt: ts('arrived_at'),
  finishedAt: ts('finished_at'),
  cancelledAt: ts('cancelled_at'),
  cancelledBy: text('cancelled_by').$type<'client' | 'salon' | 'expired'>(),
  cancelReason: text('cancel_reason').notNull().default(''),
  confirmedMsgAt: ts('confirmed_msg_at'),
  remindedAt: ts('reminded_at'),
  /** The visit whose checkout booked this one. */
  rebookedFrom: uuid('rebooked_from'),
  createdBy: text('created_by'),
  createdAt: created(),
}, (t) => [index('visits_when').on(t.startsAt), index('visits_client').on(t.clientId)])
export const visitItems = pgTable('visit_items', {
  id: id(),
  visitId: uuid('visit_id').notNull().references(() => visits.id, { onDelete: 'cascade' }),
  seq: smallint('seq').notNull(),
  serviceId: text('service_id').notNull().references(() => services.id),
  staffId: uuid('staff_id').notNull().references(() => staff.id),
  roomId: uuid('room_id').references(() => rooms.id),
  startsAt: ts('starts_at').notNull(),
  endsAt: ts('ends_at').notNull(),
  anyStaff: boolean('any_staff').notNull().default(false),
  consult: boolean('consult').notNull().default(false),
  price: integer('price').notNull(),
  state: text('state').$type<'waiting' | 'started' | 'finished'>().notNull().default('waiting'),
  startedAt: ts('started_at'),
  finishedAt: ts('finished_at'),
  /** False once cancelled or missed, which frees the time. */
  holds: boolean('holds').notNull().default(true),
  /** Placed on purpose inside a colour's waiting time. */
  overlapOk: boolean('overlap_ok').notNull().default(false),
  note: text('note').notNull().default(''),
  nextWeeks: smallint('next_weeks'),
}, (t) => [index('items_visit').on(t.visitId), index('items_staff').on(t.staffId, t.startsAt)])
export const payments = pgTable('payments', {
  id: id(),
  visitId: uuid('visit_id').notNull().references(() => visits.id),
  amount: integer('amount').notNull(),
  discount: integer('discount').notNull().default(0),
  method: text('method').notNull(),
  note: text('note').notNull().default(''),
  createdBy: text('created_by').notNull(),
  createdAt: created(),
  voidedAt: ts('voided_at'),
  voidedBy: text('voided_by'),
  voidReason: text('void_reason').notNull().default(''),
}, (t) => [uniqueIndex('payments_visit').on(t.visitId).where(sql`voided_at is null`), index('payments_when').on(t.createdAt)])
export const followUps = pgTable('follow_ups', {
  id: id(),
  clientId: uuid('client_id').notNull().references(() => clients.id),
  serviceId: text('service_id').notNull().references(() => services.id),
  staffId: uuid('staff_id').notNull().references(() => staff.id),
  fromVisit: uuid('from_visit').notNull().references(() => visits.id),
  dueOn: date('due_on').notNull(),
  weeks: smallint('weeks').notNull(),
  status: text('status').$type<'open' | 'booked' | 'dismissed'>().notNull().default('open'),
  sentAt: ts('sent_at'),
}, (t) => [index('follow_ups_due').on(t.status, t.dueOn), index('follow_ups_client').on(t.clientId)])
export const photos = pgTable('photos', {
  id: id(),
  clientId: uuid('client_id').notNull().references(() => clients.id),
  visitId: uuid('visit_id').references(() => visits.id),
  kind: text('kind').$type<'request' | 'before' | 'after'>().notNull(),
  key: text('key').notNull().unique(),
  type: text('type').notNull(),
  createdBy: text('created_by'),
  createdAt: created(),
}, (t) => [index('photos_client').on(t.clientId)])

/* ---- messages, alerts, history ---- */
export const messages = pgTable('messages', {
  id: id(),
  clientId: uuid('client_id').notNull().references(() => clients.id),
  visitId: uuid('visit_id').references(() => visits.id),
  kind: text('kind').notNull(),
  body: text('body').notNull(),
  sentBy: text('sent_by').notNull(),
  createdAt: created(),
}, (t) => [index('messages_client').on(t.clientId)])
export const alerts = pgTable('alerts', {
  id: id(),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  body: text('body').notNull(),
  link: text('link').notNull().default('/'),
  readAt: ts('read_at'),
  createdAt: created(),
}, (t) => [index('alerts_user').on(t.userId, t.createdAt)])
export const pushSubs = pgTable('push_subs', {
  endpoint: text('endpoint').primaryKey(),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  createdAt: created(),
}, (t) => [index('push_user').on(t.userId)])
export const auditLog = pgTable('audit_log', {
  id: id(),
  actor: text('actor').notNull(),
  actorId: text('actor_id'),
  action: text('action').notNull(),
  target: text('target').notNull().default(''),
  visitId: uuid('visit_id'),
  createdAt: created(),
}, (t) => [index('audit_when').on(t.createdAt)])
