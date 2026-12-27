import { defineConfig } from 'drizzle-kit'
export default defineConfig({ dialect: 'postgresql', schema: './worker/schema.ts', out: './db/migrations' })
