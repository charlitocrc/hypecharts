import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import solidPlugin from 'vite-plugin-solid'

const DEMO_SRC_RE = /[\\/]demo[\\/]src[\\/].*\.(jsx|tsx)(\?.*)?$/

/**
 * Wrap vite-plugin-solid so it runs only on library files in ../src/**
 * (enforce: 'pre', before esbuild) and never touches React files in demo/src/**
 * or forces esbuild.jsx = 'preserve' globally.
 */
function scopedSolidPlugin (): Plugin {
  const plugin = solidPlugin()
  const origTransform = plugin.transform
  const origConfig = plugin.config
  return {
    ...plugin,
    enforce: 'pre',
    async config (userConfig, env) {
      const res = typeof origConfig === 'function' ? await origConfig.call(this, userConfig, env) : origConfig
      if (res && typeof res === 'object') {
        // vite-plugin-solid disables Vite's esbuild (esbuild: false) globally;
        // strip it so esbuild stays enabled for React JSX in demo/src/** while
        // SolidJS files in ../src/** are transformed in pre-stage.
        const { esbuild: _ignored, ...rest } = res as Record<string, unknown>
        return rest
      }
      return res
    },
    transform (code, id, opts) {
      if (DEMO_SRC_RE.test(id)) return null
      if (typeof origTransform === 'function') {
        return origTransform.call(this, code, id, opts)
      }
      return null
    }
  }
}

// React web app (landing + full-width Supercharts workspace) importing the
// SolidJS-backed library straight from ./src so every edit hot-reloads.
export default defineConfig({
  root: 'demo',
  plugins: [
    scopedSolidPlugin(),
    react({
      include: DEMO_SRC_RE
    })
  ],
  esbuild: {
    jsx: 'automatic',
    jsxImportSource: 'react'
  },
  resolve: { preserveSymlinks: true },
  optimizeDeps: { include: ['klinecharts'] },
  server: { port: 5180 },
  build: {
    outDir: '../dist-demo',
    emptyOutDir: true,
    minify: 'terser',
    terserOptions: { compress: { passes: 2 } },
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'demo/index.html'),
        supercharts: resolve(__dirname, 'demo/supercharts.html'),
        embed: resolve(__dirname, 'demo/embed.html'),
        widgetBuilder: resolve(__dirname, 'demo/widget-builder.html')
      }
    }
  }
})
