import { build } from 'vite'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

if (
  Object.keys(process.env).some((key) => /^(VITE_|GEMINI_|TAVILY_)/i.test(key))
)
  throw new Error('Entorno de compilación inesperado; valores omitidos.')
const outDir = 'dist-extension.azure.local'
for (const mode of ['production', 'content', 'background']) {
  await build({
    mode,
    envDir: false,
    envPrefix: [],
    define: {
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
manifest.name += ' (demostración Azure manual)'
manifest.description =
  'Verifica texto seleccionado manualmente mediante el backend Azure de Verifika.'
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
    '; sin credenciales ni escaneo automático.'
)
