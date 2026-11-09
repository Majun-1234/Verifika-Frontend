const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { spawnSync } = require('node:child_process')
const {
  check,
  safeName,
  canonical,
  encode,
  decode,
  walk,
  extract,
} = require('./portable-zip.cjs')

const ROOT = path.resolve(__dirname, '..')
const ORIGIN =
  'https://verifika-api-fqcwaneub4cpgybe.mexicocentral-01.azurewebsites.net'
const ENDPOINT = ORIGIN + '/api/verify'
const ZIP_NAME = 'Verifika-Azure-0.1.0.zip'
const sha = (data) => crypto.createHash('sha256').update(data).digest('hex')
const inventory = (entries) =>
  canonical(entries).map(({ name, data }) => ({
    path: name,
    bytes: data.length,
    sha256: sha(data),
  }))
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

function inspect(entries) {
  canonical(entries)
  const files = new Map(entries.map((e) => [e.name, e.data]))
  for (const { name, data } of entries) {
    check(
      /^(manifest\.json|popup\.html|service-worker\.js|content-script\.(js|css)|(?:favicon|icons)\.svg|icons\/[\w-]+\.png|assets\/[\w.-]+\.(js|css|svg|png|woff2?))$/.test(
        name
      ),
      'FORBIDDEN_FILE'
    )
    if (!/\.(png|woff2?)$/.test(name)) {
      const text = data.toString('utf8')
      check(
        !/localhost|127\.0\.0\.1|\[::1\]/i.test(text),
        'LOCALHOST_FORBIDDEN'
      )
      check(
        !/[A-Za-z]:\\(?:Users|Program Files)\\|\/home\/[^/]+\/|\/Users\/[^/]+\//.test(
          text
        ),
        'LOCAL_PATH_FORBIDDEN'
      )
      check(
        !/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\bAIza[A-Za-z0-9_-]{35}\b|\bAccountKey=[A-Za-z0-9+/]{20,}|[?&]sig=[A-Za-z0-9%+/=]+|\b(?:GEMINI_API_KEY|TAVILY_API_KEY)\s*[:=]\s*["'][^"']+["']|Bearer [A-Za-z0-9_-]{43}\b/.test(
          text
        ),
        'SENSITIVE_CONTENT'
      )
    }
  }
  check(files.has('manifest.json'), 'MISSING_MANIFEST')
  const m = JSON.parse(files.get('manifest.json'))
  check(
    m.manifest_version === 3 &&
      m.version === '0.1.0' &&
      m.minimum_chrome_version === '112',
    'MANIFEST_VERSION'
  )
  check(
    same(m.permissions, ['storage']) &&
      same(m.host_permissions, [ORIGIN + '/*']),
    'MANIFEST_PERMISSIONS'
  )
  check(
    !m.key &&
      !m.externally_connectable &&
      !m.update_url &&
      !m.optional_permissions &&
      !m.optional_host_permissions,
    'MANIFEST_UNEXPECTED_ACCESS'
  )
  check(
    m.background?.service_worker === 'service-worker.js' &&
      m.background.type === 'module' &&
      m.action?.default_popup === 'popup.html',
    'MANIFEST_ENTRYPOINT'
  )
  check(
    m.content_security_policy?.extension_pages ===
      "script-src 'self'; object-src 'self'; connect-src " + ORIGIN,
    'MANIFEST_CSP'
  )
  const sites = [
    'facebook.com',
    'instagram.com',
    'x.com',
    'twitter.com',
    'tiktok.com',
  ]
  check(
    m.content_scripts?.length === 1 &&
      same(
        m.content_scripts[0].matches,
        sites.map((s) => 'https://*.' + s + '/*')
      ),
    'MANIFEST_SITES'
  )
  check(
    same(m.content_scripts[0].js, ['content-script.js']) &&
      m.content_scripts[0].run_at === 'document_idle',
    'MANIFEST_CONTENT'
  )
  check(
    m.web_accessible_resources?.length === 1 &&
      same(m.web_accessible_resources[0].resources, ['content-script.css']) &&
      same(
        m.web_accessible_resources[0].matches,
        sites.map((s) => '*://*.' + s + '/*')
      ),
    'MANIFEST_RESOURCES'
  )
  function reference(value, from = 'manifest.json') {
    check(
      typeof value === 'string' && !/^[a-z]+:|^\/\/|[?#]/i.test(value),
      'INVALID_RESOURCE'
    )
    const name = value.startsWith('/')
      ? value.slice(1)
      : path.posix.join(path.posix.dirname(from), value)
    safeName(name)
    check(files.has(name), 'MISSING_RESOURCE')
  }
  const refs = [
    m.action.default_popup,
    m.background.service_worker,
    ...Object.values(m.icons || {}),
    ...Object.values(m.action.default_icon || {}),
    ...m.content_scripts.flatMap((s) => [...(s.js || []), ...(s.css || [])]),
    ...m.web_accessible_resources.flatMap((r) => r.resources),
  ]
  refs.forEach((r) => reference(r))
  for (const { name, data } of entries) {
    const text = data.toString('utf8')
    if (name.endsWith('.html'))
      for (const match of text.matchAll(/(?:src|href)=["']([^"']+)["']/g))
        reference(match[1], name)
    if (name.endsWith('.css'))
      for (const match of text.matchAll(
        /url\(\s*["']?([^\s)"']+)["']?\s*\)/g
      )) {
        if (!match[1].startsWith('data:')) reference(match[1], name)
      }
    if (name.endsWith('.js'))
      for (const match of text.matchAll(
        /(?:from\s*|import\s*\(?\s*)["'](\.[^"']+)["']/g
      ))
        reference(match[1], name)
  }
  check(
    files.get('service-worker.js')?.toString('utf8').includes(ENDPOINT),
    'AZURE_ENDPOINT_MISSING'
  )
  return m
}

function packageDirectory(input, destination, provenance) {
  const entries = walk(input)
  inspect(entries)
  check(
    /^[a-f0-9]{40}$/.test(provenance?.commit || '') &&
      /^[a-f0-9]{64}$/.test(provenance?.lockSha256 || ''),
    'INVALID_PROVENANCE'
  )
  check(
    ['node', 'npm', 'vite', 'platform', 'arch'].every(
      (k) =>
        typeof provenance.tools?.[k] === 'string' &&
        provenance.tools[k].length > 0
    ),
    'INVALID_TOOLS'
  )
  const zip = encode(entries)
  const hash = sha(zip)
  const manifest = {
    schemaVersion: 1,
    packageId: provenance.commit.slice(0, 12) + '-' + hash.slice(0, 12),
    version: '0.1.0',
    endpoint: ENDPOINT,
    commit: provenance.commit,
    lockSha256: provenance.lockSha256,
    tools: provenance.tools,
    artifact: { name: ZIP_NAME, bytes: zip.length, sha256: hash },
    files: inventory(entries),
  }
  // All validation occurs before creating output; mkdir and wx never overwrite.
  fs.mkdirSync(destination)
  fs.writeFileSync(path.join(destination, ZIP_NAME), zip, { flag: 'wx' })
  fs.writeFileSync(
    path.join(destination, 'portable-manifest.json'),
    JSON.stringify(manifest, null, 2) + '\n',
    { flag: 'wx' }
  )
  verifyDirectory(destination)
  return manifest
}

function verifyDirectory(directory, extracted) {
  const st = fs.lstatSync(directory)
  check(st.isDirectory() && !st.isSymbolicLink(), 'UNSAFE_DIRECTORY')
  const read = (name) => {
    const file = path.join(directory, name)
    const s = fs.lstatSync(file)
    check(s.isFile() && !s.isSymbolicLink() && s.nlink === 1, 'UNSAFE_FILE')
    check(s.size <= 128 * 1024 * 1024, 'FILE_TOO_LARGE')
    return fs.readFileSync(file)
  }
  const manifest = JSON.parse(read('portable-manifest.json'))
  const zip = read(ZIP_NAME)
  check(
    manifest.schemaVersion === 1 &&
      manifest.version === '0.1.0' &&
      manifest.endpoint === ENDPOINT &&
      /^[a-f0-9]{40}$/.test(manifest.commit || '') &&
      /^[a-f0-9]{64}$/.test(manifest.lockSha256 || '') &&
      ['node', 'npm', 'vite', 'platform', 'arch'].every(
        (key) =>
          typeof manifest.tools?.[key] === 'string' &&
          manifest.tools[key].length > 0
      ),
    'MANIFEST_INVALID'
  )
  check(
    manifest.artifact?.name === ZIP_NAME &&
      manifest.artifact.bytes === zip.length &&
      manifest.artifact.sha256 === sha(zip),
    'ARTIFACT_MISMATCH'
  )
  check(
    manifest.packageId ===
      manifest.commit.slice(0, 12) + '-' + sha(zip).slice(0, 12),
    'PACKAGE_ID_MISMATCH'
  )
  const entries = decode(zip)
  inspect(entries)
  check(same(manifest.files, inventory(entries)), 'INVENTORY_MISMATCH')
  if (extracted)
    check(
      same(manifest.files, inventory(walk(extracted))),
      'EXTRACTED_MISMATCH'
    )
  return manifest
}

function run(executable, args, cwd = ROOT) {
  const result = spawnSync(executable, args, {
    cwd,
    encoding: 'utf8',
    shell: false,
    maxBuffer: 8 * 1024 * 1024,
  })
  check(!result.error && result.status === 0, 'SUBPROCESS_FAILED')
  return result.stdout.trim()
}
function buildPortable() {
  // Operator-owned checkout. No PATH search or configurable executable for Git.
  const git =
    process.platform === 'win32'
      ? 'C:/Program Files/Git/cmd/git.exe'
      : '/usr/bin/git'
  check(
    fs.existsSync(git) && !fs.lstatSync(git).isSymbolicLink(),
    'GIT_UNAVAILABLE'
  )
  check(
    run(git, ['status', '--porcelain', '--untracked-files=all']) === '',
    'CLEAN_CHECKOUT_REQUIRED'
  )
  const commit = run(git, ['rev-parse', 'HEAD'])
  const npmCli = process.env.npm_execpath
  check(
    npmCli && path.isAbsolute(npmCli) && fs.existsSync(npmCli),
    'RUN_USING_NPM'
  )
  const provenance = {
    commit,
    lockSha256: sha(fs.readFileSync(path.join(ROOT, 'package-lock.json'))),
    tools: {
      node: process.version,
      npm: run(process.execPath, [npmCli, '--version']),
      vite: require('vite/package.json').version,
      platform: process.platform,
      arch: process.arch,
    },
  }
  const parent = path.join(ROOT, 'portable-release.local')
  if (!fs.existsSync(parent)) fs.mkdirSync(parent)
  check(
    fs.lstatSync(parent).isDirectory() &&
      !fs.lstatSync(parent).isSymbolicLink(),
    'UNSAFE_OUTPUT'
  )
  const workspace = fs.mkdtempSync(path.join(parent, 'candidate-'))
  const output = path.join(workspace, 'extension')
  run(process.execPath, [
    path.join(ROOT, 'scripts/build-extension-azure.mjs'),
    '--out-dir',
    output,
  ])
  check(
    run(git, ['rev-parse', 'HEAD']) === commit &&
      run(git, ['status', '--porcelain', '--untracked-files=all']) === '',
    'CHECKOUT_CHANGED'
  )
  const release = path.join(workspace, 'release')
  const manifest = packageDirectory(output, release, provenance)
  const extracted = extract(
    fs.readFileSync(path.join(release, ZIP_NAME)),
    workspace
  )
  verifyDirectory(release, extracted)
  fs.copyFileSync(
    path.join(ROOT, 'docs/instalacion-portable.md'),
    path.join(release, 'LEEME.md'),
    fs.constants.COPYFILE_EXCL
  )
  return {
    directory: release,
    packageId: manifest.packageId,
    sha256: manifest.artifact.sha256,
    files: manifest.files.length,
  }
}

if (require.main === module) {
  try {
    const [command, ...args] = process.argv.slice(2)
    if (command === 'build' && args.length === 0)
      console.log(JSON.stringify(buildPortable()))
    else if (command === 'verify' && args.length >= 1 && args.length <= 2) {
      const result = verifyDirectory(args[0], args[1])
      console.log(
        JSON.stringify({
          verified: true,
          packageId: result.packageId,
          files: result.files.length,
          sha256: result.artifact.sha256,
        })
      )
    } else throw new Error('USAGE_BUILD_OR_VERIFY_DIRECTORY_OPTIONAL_EXTRACTED')
  } catch (error) {
    console.error(
      /^[A-Z][A-Z0-9_]+$/.test(error.message)
        ? error.message
        : 'PORTABLE_FAILED'
    )
    process.exitCode = 1
  }
}
module.exports = {
  inspect,
  packageDirectory,
  verifyDirectory,
  inventory,
  sha,
  ENDPOINT,
  ZIP_NAME,
}
