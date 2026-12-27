import { bindings, defineConfig, exports, triggers } from 'cf/config'
import * as entrypoint from './worker/index.ts' with { type: 'cf-worker' }

const NAME = 'stylist-beauty-mall'

export default defineConfig({
  worker: {
    name: NAME,
    entrypoint,
    compatibilityDate: '2026-12-17',
    compatibilityFlags: ['nodejs_compat'],
    // Run next to the database in Singapore: a page can need several queries.
    placement: { region: 'aws:ap-southeast-1' },
    observability: { enabled: true },
    assets: {
      notFoundHandling: 'single-page-application',
      runWorkerFirst: ['/api/*'],
    },
    workersDev: true,
    previewUrls: false, // previews would share the live database
    triggers: [
      triggers.scheduled({ schedule: '*/15 * * * *' }), // expire unanswered requests
      triggers.scheduled({ schedule: '30 2 * * *' }), // 09:00 Yangon: reminders
    ],
    env: {
      DB: bindings.hyperdrive({ id: 'ef6aadb1aba2472193be600c6159b671' }),
      PHOTOS: bindings.r2({ name: 'stylist-photos' }),
      BOARD: bindings.durableObject({ worker: NAME, exportName: 'Board' }),
      LIMIT_BOOK: bindings.rateLimit({ namespace: '4101', simple: { limit: 8, period: 60 } }),
      LIMIT_LOGIN: bindings.rateLimit({ namespace: '4102', simple: { limit: 8, period: 60 } }),
      LIMIT_IP: bindings.rateLimit({ namespace: '4103', simple: { limit: 120, period: 60 } }),
      ORIGIN: bindings.text('https://stylist-beauty-mall.ygn-apps.workers.dev'), // the app's address, for links in reminders
      AUTH_SECRET: bindings.secret(),
      VAPID_PRIVATE_KEY: bindings.secret(),
      VAPID_PUBLIC_KEY: bindings.secret(),
    },
    exports: { Board: exports.durableObject({ storage: 'sqlite' }) },
  },
})
