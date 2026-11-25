import { build } from 'vite'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'

if (
  Object.keys(process.env).some(
    (key) =>
      key !== 'VITE_SCAN_DIAGNOSTICS' && /^(VITE_|GEMINI_|TAVILY_)/i.test(key)
  )
)
  throw new Error('Entorno de compilación inesperado; valores omitidos.')
if (
  process.env.VITE_SCAN_DIAGNOSTICS !== undefined &&
  !['true', 'false'].includes(process.env.VITE_SCAN_DIAGNOSTICS)
)
  throw new Error('INVALID_SCAN_DIAGNOSTICS')
const diagnostics = process.env.VITE_SCAN_DIAGNOSTICS === 'true'
// Portable packaging supplies a fresh output directory. Never replace an existing
// installation through this option; the original command keeps its usual output.
const args = process.argv.slice(2)
if (args.length && (args.length !== 2 || args[0] !== '--out-dir' || !args[1]))
  throw new Error('INVALID_BUILD_ARGUMENTS')
const outDir = args.length ? resolve(args[1]) : 'dist-extension.azure.local'
if (args.length) await mkdir(outDir) // exclusive: EEXIST stops before Vite
for (const mode of ['production', 'content', 'background']) {
  await build({
    mode,
    envDir: false,
    envPrefix: [],
    define: {
      'import.meta.env.VITE_SCAN_DIAGNOSTICS': JSON.stringify(
        String(diagnostics)
      ),
      'import.meta.env.VITE_AZURE_DEMO': JSON.stringify('true'),
      'import.meta.env.VITE_LOCAL_EXTENSION': JSON.stringify('false'),
      'import.meta.env.VITE_API_BASE_URL': JSON.stringify(''),
    },
    build: {
      outDir,
      ...(mode === 'background'
        ? { lib: { entry: resolve('src/background/azure-service-worker.js') } }
        : {}),
    },
  })
}
const manifest = JSON.parse(await readFile('public/manifest.json', 'utf8'))
manifest.name += ' (demostración Azure)'
manifest.description =
  'Analiza publicaciones visibles mediante el backend Azure autenticado de Verifika.'
manifest.host_permissions = [
  'https://verifika-api-fqcwaneub4cpgybe.mexicocentral-01.azurewebsites.net/*',
]
manifest.minimum_chrome_version = '112'
manifest.content_scripts.forEach((entry) => {
  entry.matches = entry.matches.map((pattern) =>
    pattern.replace('*://', 'https://')
  )
})
manifest.content_security_policy = {
  extension_pages:
    "script-src 'self'; object-src 'self'; connect-src https://verifika-api-fqcwaneub4cpgybe.mexicocentral-01.azurewebsites.net",
}
await writeFile(
  outDir + '/manifest.json',
  JSON.stringify(manifest, null, 2) + '\n'
)
console.log(
  'Demostración Azure preparada en ' +
    outDir +
    '; sin credenciales incluidas; escaneo condicionado al acceso y preferencias.'
)
