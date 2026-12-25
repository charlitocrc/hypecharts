// TypeScript interprets declarations using their extension and package type.
// Both bundles expose the same API, but CommonJS needs CommonJS declarations.
import { copyFile } from 'node:fs/promises'

for (const name of ['index', 'datafeeds', 'react']) {
  await copyFile(new URL(`../dist/${name}.d.ts`, import.meta.url), new URL(`../dist/${name}.d.cts`, import.meta.url))
}
