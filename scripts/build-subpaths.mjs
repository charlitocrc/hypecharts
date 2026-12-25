import { build } from 'esbuild'

const rewriteCorePlugin = {
  name: 'rewrite-core-to-hypecharts',
  setup (b) {
    b.onResolve({ filter: /^\.\.\/KLineChartPro$/ }, () => ({
      path: 'hypecharts',
      external: true
    }))
  }
}

await Promise.all([
  build({
    entryPoints: ['src/datafeeds/index.ts'],
    bundle: true,
    platform: 'browser',
    target: 'es2020',
    format: 'esm',
    sourcemap: true,
    outfile: 'dist/datafeeds.js'
  }),
  build({
    entryPoints: ['src/datafeeds/index.ts'],
    bundle: true,
    platform: 'browser',
    target: 'es2020',
    format: 'cjs',
    sourcemap: true,
    outfile: 'dist/datafeeds.cjs'
  }),
  build({
    entryPoints: ['src/react/index.ts'],
    bundle: true,
    platform: 'browser',
    target: 'es2020',
    format: 'esm',
    sourcemap: true,
    external: ['react', 'hypecharts'],
    plugins: [rewriteCorePlugin],
    outfile: 'dist/react.js'
  }),
  build({
    entryPoints: ['src/react/index.ts'],
    bundle: true,
    platform: 'browser',
    target: 'es2020',
    format: 'cjs',
    sourcemap: true,
    external: ['react', 'hypecharts'],
    plugins: [rewriteCorePlugin],
    outfile: 'dist/react.cjs'
  })
])
