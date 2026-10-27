import { build } from 'vite'
import { readFile, writeFile, readdir } from 'node:fs/promises'
import { resolve } from 'node:path'

const outDir = 'dist-detection.local'
const allowed = new Set(
  [
    'src/content/diagnostic-main.js',
    'src/content/detectionDiagnostic.js',
    'src/content/feedScanner.js',
    'src/lib/keywordFilter.js',
  ].map((file) => resolve(file).replaceAll('\\', '/'))
)

await build({
  configFile: false,
  publicDir: false,
  plugins: [
    {
      name: 'diagnostic-module-allowlist',
      generateBundle() {
        for (const id of this.getModuleIds()) {
          if (!allowed.has(id.replaceAll('\\', '/')))
            throw new Error('Unexpected diagnostic module')
        }
      },
    },
  ],
  build: {
    outDir,
    emptyOutDir: true,
    lib: {
      entry: 'src/content/diagnostic-main.js',
      name: 'VerifikaDetection',
      formats: ['iife'],
      fileName: () => 'diagnostic.js',
    },
  },
})
const original = JSON.parse(await readFile('public/manifest.json', 'utf8'))
const manifest = {
  manifest_version: 3,
  name: 'Verifika — Diagnóstico local: solo detección',
  version: original.version,
  description:
    'Contadores locales de detección. Sin verificaciones ni solicitudes HTTP.',
  content_scripts: [
    {
      matches: original.content_scripts[0].matches,
      js: ['diagnostic.js'],
      run_at: 'document_idle',
    },
  ],
  content_security_policy: {
    extension_pages:
      "default-src 'none'; script-src 'self'; object-src 'none'; connect-src 'none'",
  },
}
await writeFile(
  `${outDir}/manifest.json`,
  JSON.stringify(manifest, null, 2) + '\n'
)
const files = await readdir(outDir)
if (files.sort().join(',') !== 'diagnostic.js,manifest.json')
  throw new Error('Unexpected diagnostic output')
const bundle = await readFile(`${outDir}/diagnostic.js`, 'utf8')
// Defensa adicional al grafo cerrado; no sustituye la revisión de los cuatro módulos.
if (
  /verifyClaim|\/api\/verify|fetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|https?:\/\/|chrome\.|localStorage|sessionStorage|indexedDB/.test(
    bundle
  )
) {
  throw new Error('Forbidden network or storage reference in diagnostic output')
}
console.log(
  `Diagnostic verified: ${outDir}; only manifest.json and diagnostic.js, no HTTP client.`
)
