import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { alias: { '@shared': resolve('src/shared'), electron: resolve('test/electron.ts') } },
  test: { include: ['test/**/*.test.ts'] }
})
