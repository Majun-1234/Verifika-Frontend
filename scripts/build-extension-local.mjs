import { build } from 'vite'
import { readFile, writeFile } from 'node:fs/promises'

// Salida separada e ignorada por *.local. No altera .env ni manifest de produccion.
const outDir = 'dist-extension.local'
for (const mode of ['production', 'content', 'background']) {
  await build({
    mode,
    define: {
      'import.meta.env.VITE_LOCAL_EXTENSION': JSON.stringify('true'),
      'import.meta.env.VITE_API_BASE_URL': JSON.stringify(
        'http://127.0.0.1:7071'
      ),
    },
    build: { outDir },
  })
}
const manifest = JSON.parse(await readFile('public/manifest.json', 'utf8'))
manifest.name += ' (prueba local manual)'
manifest.host_permissions = ['http://127.0.0.1/*']
await writeFile(
  outDir + '/manifest.json',
  JSON.stringify(manifest, null, 2) + '\n'
)
console.log(
  'Extension local preparada en ' + outDir + '; sin escaneo automatico.'
)
