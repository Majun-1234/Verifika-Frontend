import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'
const require = createRequire(import.meta.url)
const {
  inspect,
  packageDirectory,
  verifyDirectory,
  sha,
  ENDPOINT,
  ZIP_NAME,
} = require('./package-portable.cjs')
const { encode, decode, extract } = require('./portable-zip.cjs')
const provenance = {
  commit: 'a'.repeat(40),
  lockSha256: 'b'.repeat(64),
  tools: {
    node: process.version,
    npm: 'test',
    vite: 'test',
    platform: process.platform,
    arch: process.arch,
  },
}

function entries() {
  const m = JSON.parse(
    fs.readFileSync(new URL('../public/manifest.json', import.meta.url))
  )
  m.host_permissions = [ENDPOINT.replace('/api/verify', '/*')]
  m.minimum_chrome_version = '112'
  m.content_scripts[0].matches = m.content_scripts[0].matches.map((s) =>
    s.replace('*://', 'https://')
  )
  m.content_security_policy = {
    extension_pages:
      "script-src 'self'; object-src 'self'; connect-src " +
      ENDPOINT.replace('/api/verify', ''),
  }
  return [
    { name: 'manifest.json', data: Buffer.from(JSON.stringify(m)) },
    {
      name: 'popup.html',
      data: Buffer.from(
        '<script type="module" src="/assets/popup.js"></script>'
      ),
    },
    { name: 'assets/popup.js', data: Buffer.from('export const ready=true') },
    { name: 'service-worker.js', data: Buffer.from(JSON.stringify(ENDPOINT)) },
    { name: 'content-script.js', data: Buffer.from('void 0') },
    { name: 'content-script.css', data: Buffer.from('body{}') },
    ...[16, 32, 48, 128].map((n) => ({
      name: `icons/icon-${n}.png`,
      data: Buffer.from([137, 80, 78, 71]),
    })),
  ]
}
function scratch(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'verifika portable test '))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  return root
}
function fixture(t) {
  const root = scratch(t)
  const input = extract(encode(entries()), root)
  const destination = path.join(root, 'release')
  return { root, input, destination }
}
test('portable: canonical ZIP, manifest, inventory and extracted comparison', (t) => {
  const { root, input, destination } = fixture(t)
  const m = packageDirectory(input, destination, provenance)
  const zip = fs.readFileSync(path.join(destination, ZIP_NAME))
  assert.equal(zip.readUInt32LE(0), 0x04034b50)
  assert.equal(m.artifact.sha256, sha(zip))
  assert.equal(m.commit, provenance.commit)
  assert.ok(decode(zip).some((e) => e.name === 'manifest.json'))
  assert.deepEqual(verifyDirectory(destination, extract(zip, root)), m)
  assert.deepEqual(encode(entries()), encode([...entries()].reverse()))
})
for (const missing of [
  'manifest.json',
  'service-worker.js',
  'content-script.js',
  'content-script.css',
  'icons/icon-16.png',
  'assets/popup.js',
]) {
  test('portable: missing resource ' + missing, () => {
    assert.throws(() => inspect(entries().filter((e) => e.name !== missing)))
  })
}
for (const forbidden of [
  '.env',
  'local.settings.json',
  'node_modules/a.js',
  'src/main.jsx',
  'assets/a.js.map',
  'secret.pem',
  'notes.txt',
]) {
  test('portable: forbidden file ' + forbidden, () => {
    assert.throws(() =>
      inspect([...entries(), { name: forbidden, data: Buffer.from('test') }])
    )
  })
}
for (const text of [
  'http://localhost:7071',
  'http://127.0.0.1:7071',
  'http://[::1]',
  'C:\\Users\\developer\\file',
  'Bearer ' + 'A'.repeat(43),
  'https://example.test/?sig=synthetic',
]) {
  test(
    'portable: rejects local paths/endpoints or synthetic secrets ' +
      text.slice(0, 18),
    () => {
      const files = entries()
      files.find((e) => e.name === 'assets/popup.js').data = Buffer.from(text)
      assert.throws(() => inspect(files))
    }
  )
}
for (const change of [
  (m) => {
    m.host_permissions = ['https://example.test/*']
  },
  (m) => {
    m.permissions.push('tabs')
  },
  (m) => {
    m.content_security_policy.extension_pages += '; connect-src *'
  },
  (m) => {
    m.key = 'not-allowed'
  },
  (m) => {
    m.content_scripts[0].matches = ['https://*/*']
  },
]) {
  test('portable: rejects altered manifest access', () => {
    const files = entries(),
      manifest = files[0]
    const m = JSON.parse(manifest.data)
    change(m)
    manifest.data = Buffer.from(JSON.stringify(m))
    assert.throws(() => inspect(files))
  })
}
test('portable: Azure endpoint required in worker', () => {
  const files = entries()
  files.find((e) => e.name === 'service-worker.js').data = Buffer.from(
    'https://other.test/api/verify'
  )
  assert.throws(() => inspect(files), /AZURE_ENDPOINT_MISSING/)
})
test('portable: no overwrites and no input changes', (t) => {
  const { input, destination } = fixture(t)
  packageDirectory(input, destination, provenance)
  const original = fs.readFileSync(path.join(destination, ZIP_NAME))
  assert.throws(
    () => packageDirectory(input, destination, provenance),
    /EEXIST/
  )
  assert.deepEqual(fs.readFileSync(path.join(destination, ZIP_NAME)), original)
  assert.throws(() => packageDirectory(input, input, provenance), /EEXIST/)
})
for (const field of [
  'files',
  'artifact',
  'commit',
  'packageId',
  'lockSha256',
  'tools',
]) {
  test('portable: rejects modified traceability ' + field, (t) => {
    const { input, destination } = fixture(t)
    packageDirectory(input, destination, provenance)
    const file = path.join(destination, 'portable-manifest.json'),
      m = JSON.parse(fs.readFileSync(file))
    if (field === 'files') m.files[0].sha256 = '0'.repeat(64)
    else if (field === 'artifact') m.artifact.sha256 = '0'.repeat(64)
    else m[field] = 'invalid'
    fs.writeFileSync(file, JSON.stringify(m))
    assert.throws(() => verifyDirectory(destination))
  })
}
test('portable: corrupt ZIP and modified or extra extracted file', (t) => {
  const { root, input, destination } = fixture(t)
  packageDirectory(input, destination, provenance)
  const file = path.join(destination, ZIP_NAME),
    zip = fs.readFileSync(file)
  const target = extract(zip, root)
  fs.writeFileSync(path.join(target, 'content-script.js'), 'changed')
  assert.throws(
    () => verifyDirectory(destination, target),
    /EXTRACTED_MISMATCH/
  )
  const target2 = extract(zip, root)
  fs.writeFileSync(path.join(target2, 'extra.txt'), 'extra')
  assert.throws(
    () => verifyDirectory(destination, target2),
    /EXTRACTED_MISMATCH/
  )
  zip[40] ^= 1
  fs.writeFileSync(file, zip)
  assert.throws(() => verifyDirectory(destination), /ARTIFACT_MISMATCH/)
})
for (const name of [
  '../outside',
  '/absolute',
  'C:/absolute',
  'CON',
  'a/../b',
]) {
  test('portable ZIP: rejects unsafe path ' + name, () => {
    assert.throws(() => encode([{ name, data: Buffer.from('x') }]))
  })
}
test('portable ZIP: rejects case duplicates, truncation and trailing bytes', () => {
  assert.throws(() =>
    encode([
      { name: 'a', data: Buffer.from('x') },
      { name: 'A', data: Buffer.from('x') },
    ])
  )
  const zip = encode(entries())
  assert.throws(() => decode(zip.subarray(0, zip.length - 1)))
  assert.throws(() => decode(Buffer.concat([zip, Buffer.from('x')])))
})
test('portable: invalid provenance and missing directory create nothing', (t) => {
  const { input, destination } = fixture(t)
  assert.throws(
    () => packageDirectory(input, destination, {}),
    /INVALID_PROVENANCE/
  )
  assert.equal(fs.existsSync(destination), false)
  assert.throws(() => verifyDirectory(destination))
})
test('portable: directory junction rejected', (t) => {
  const { root, input, destination } = fixture(t)
  const link = path.join(root, 'link')
  fs.symlinkSync(input, link, process.platform === 'win32' ? 'junction' : 'dir')
  assert.throws(
    () => packageDirectory(link, destination, provenance),
    /UNSAFE_DIRECTORY/
  )
})
test('portable: CLI errors are sanitized and do not build', () => {
  const result = spawnSync(
    process.execPath,
    ['scripts/package-portable.cjs', 'unknown'],
    { cwd: new URL('..', import.meta.url), encoding: 'utf8' }
  )
  assert.equal(result.status, 1)
  assert.match(
    result.stderr,
    /^USAGE_BUILD_OR_VERIFY_DIRECTORY_OPTIONAL_EXTRACTED\s*$/
  )
})
test('Azure build: custom existing output is rejected before build', (t) => {
  const root = scratch(t)
  fs.writeFileSync(path.join(root, 'sentinel'), 'keep')
  const result = spawnSync(
    process.execPath,
    ['scripts/build-extension-azure.mjs', '--out-dir', root],
    { cwd: new URL('..', import.meta.url), encoding: 'utf8' }
  )
  assert.equal(result.status, 1)
  assert.match(result.stderr, /EEXIST/)
  assert.equal(fs.readFileSync(path.join(root, 'sentinel'), 'utf8'), 'keep')
})
