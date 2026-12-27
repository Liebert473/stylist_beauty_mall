import { defineConfig } from 'vitest/config'
// Its own config, so tests don't start the Cloudflare plugin. The API tests start the real app themselves.
export default defineConfig({
  test: {
    projects: [
      { test: { name: 'logic', include: ['tests/logic/*.test.ts'] } },
      { test: { name: 'api', include: ['tests/api/*.test.ts'], globalSetup: 'tests/api/server.ts', fileParallelism: false, testTimeout: 20_000, hookTimeout: 40_000 } },
    ],
  },
})
