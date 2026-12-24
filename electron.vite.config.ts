import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

const shared = { '@shared': resolve('src/shared') }

export default defineConfig({
  main: {
    resolve: { alias: shared },
    build: {
      rollupOptions: {
        // The speech worker runs in its own process so a native crash or a long
        // synthesis never blocks or kills the app.
        input: { index: resolve('src/main/index.ts'), speech: resolve('src/worker/speech.ts') },
        external: ['electron', 'sherpa-onnx-node'],
        output: { entryFileNames: '[name].js', format: 'cjs' }
      }
    }
  },
  preload: {
    resolve: { alias: shared },
    build: {
      rollupOptions: {
        input: { index: resolve('src/preload/index.ts') },
        output: { entryFileNames: '[name].js', format: 'cjs' }
      }
    }
  },
  renderer: {
    root: 'src',
    resolve: { alias: shared },
    plugins: [react()],
    build: {
      rollupOptions: {
        input: { app: resolve('src/renderer/index.html'), stage: resolve('src/stage/index.html'), print: resolve('src/print/index.html') }
      }
    }
  }
})
