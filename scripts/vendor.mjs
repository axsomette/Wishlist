// Regroupe les bibliothèques et polices dans docs/ : le site se publie ensuite sans étape de build.
import { build } from 'esbuild'
import { copyFileSync } from 'node:fs'

const bundle = (contents, outfile) =>
  build({ stdin: { contents, resolveDir: '.' }, outfile, bundle: true, minify: true, format: 'esm', target: 'es2022', legalComments: 'eof' })

await bundle(`export * from 'htm/preact/standalone'`, 'docs/vendor/preact.js')
await bundle(`export { createClient } from '@supabase/supabase-js'`, 'docs/vendor/supabase.js')

copyFileSync('node_modules/@fontsource/caprasimo/files/caprasimo-latin-400-normal.woff2', 'docs/fonts/caprasimo.woff2')
copyFileSync('node_modules/@fontsource-variable/hanken-grotesk/files/hanken-grotesk-latin-wght-normal.woff2', 'docs/fonts/hanken-grotesk.woff2')
copyFileSync('node_modules/@fontsource/caprasimo/LICENSE', 'docs/fonts/caprasimo-LICENSE.txt')
copyFileSync('node_modules/@fontsource-variable/hanken-grotesk/LICENSE', 'docs/fonts/hanken-grotesk-LICENSE.txt')
