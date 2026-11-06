const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')

const SOURCE =
  'https://dev.azure.com/mpereza16/Taller%20ING%20software/_git/IngSoftware-Frontend'
const DESTINATION = 'https://github.com/Majun-1234/Verifika-Frontend.git'
const REPOSITORY = 'Majun-1234/Verifika-Frontend'
const MAIN = 'refs/heads/main'
const SHA = /^[a-f0-9]{40}$/
class SyncError extends Error {}
function check(ok, code) {
  if (!ok) throw new SyncError(code)
}
function validateRepository(repo, expectedId) {
  check(
    Number.isSafeInteger(expectedId) && expectedId > 0,
    'REPOSITORY_ID_REQUIRED'
  )
  check(
    repo?.id === expectedId &&
      repo.full_name === REPOSITORY &&
      repo.private === true &&
      repo.archived === false &&
      repo.default_branch === 'main',
    'REPOSITORY_NOT_ALLOWED'
  )
}

// All services are trusted adapters. Tests inject local Git repositories and fake
// HTTP services. This is not an API for untrusted clients to choose destinations.
async function syncGithub(config, io) {
  check(config.branch === MAIN, 'BRANCH_NOT_ALLOWED')
  check(
    ['IndividualCI', 'BatchedCI'].includes(config.reason),
    'REASON_NOT_ALLOWED'
  )
  check(config.validationResult === 'Succeeded', 'VALIDATION_NOT_SUCCEEDED')
  check(SHA.test(config.version || ''), 'INVALID_SOURCE_VERSION')
  check(['dry-run', 'publish'].includes(config.mode), 'MODE_NOT_ALLOWED')
  check(
    Object.keys(config).every((key) =>
      [
        'branch',
        'reason',
        'validationResult',
        'version',
        'repositoryId',
        'mode',
      ].includes(key)
    ),
    'UNEXPECTED_OPTION'
  )
  const version = config.version
  const source = await io.sourceHead()
  check(SHA.test(source || ''), 'INVALID_SOURCE_HEAD')
  if (source !== version) return { status: 'obsolete', version }
  validateRepository(await io.repository(), config.repositoryId)
  const previous = await io.destinationHead()
  check(SHA.test(previous || ''), 'DESTINATION_MAIN_REQUIRED')
  if (previous === version) return { status: 'unchanged', version }
  await io.prepare(version, previous)
  check(await io.isAncestor(previous, version), 'DIVERGED_HISTORY')
  check(!(await io.hasWorkflows(version)), 'WORKFLOWS_REQUIRE_REVIEW')
  if ((await io.sourceHead()) !== version)
    return { status: 'obsolete', version }
  check((await io.destinationHead()) === previous, 'DESTINATION_CHANGED')
  validateRepository(await io.repository(), config.repositoryId)
  if (config.mode === 'dry-run') return { status: 'ready', version, previous }
  // The external Azure resource lock must cover this entire operation. A normal
  // Git push still rejects a competing non-fast-forward update at the server.
  await io.pushMain(version)
  check((await io.destinationHead()) === version, 'PUBLICATION_NOT_CONFIRMED')
  const currentSource = await io.sourceHead()
  check(SHA.test(currentSource || ''), 'INVALID_SOURCE_HEAD')
  return {
    status: 'published',
    version,
    sourceAdvanced: currentSource !== version,
  }
}

// Fixed executable policy for hosted Ubuntu and standard Git for Windows.
// No PATH lookup, credential-manager fallback, or caller-selected executable.
function gitExecutable() {
  const executable =
    process.platform === 'linux'
      ? '/usr/bin/git'
      : process.platform === 'win32'
        ? 'C:\\Program Files\\Git\\cmd\\git.exe'
        : null
  check(executable, 'UNSUPPORTED_PLATFORM')
  check(
    fs.lstatSync(executable).isFile() &&
      !fs.lstatSync(executable).isSymbolicLink() &&
      fs.realpathSync(executable) === executable,
    'UNTRUSTED_GIT'
  )
  return executable
}
function gitEnvironment(directory) {
  const env = {
    HOME: directory,
    USERPROFILE: directory,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
    GIT_TERMINAL_PROMPT: '0',
    GCM_INTERACTIVE: 'Never',
  }
  for (const key of [
    'SystemRoot',
    'SYSTEMROOT',
    'WINDIR',
    'TEMP',
    'TMP',
    'PATH',
  ])
    if (process.env[key]) env[key] = process.env[key]
  return env
}

// Credentials are explicit arguments, never read from process.env here. In phase
// 1 this adapter is exercised only with fake HTTP/process implementations.
function createTransport(
  { githubToken, azureToken, directory },
  { fetchImpl = globalThis.fetch, spawn = spawnSync } = {}
) {
  check(
    typeof githubToken === 'string' &&
      githubToken.length > 0 &&
      typeof azureToken === 'string' &&
      azureToken.length > 0,
    'CREDENTIALS_REQUIRED'
  )
  check(path.isAbsolute(directory), 'PRIVATE_DIRECTORY_REQUIRED')
  const executable = gitExecutable()
  const baseEnv = gitEnvironment(directory)
  const baseArgs = [
    '-c',
    'credential.helper=',
    '-c',
    'credential.interactive=false',
    '-c',
    'core.hooksPath=/dev/null',
    '-c',
    'push.followTags=false',
    '-c',
    'http.followRedirects=false',
    '-c',
    'protocol.file.allow=never',
  ]
  const helper =
    '!f() { if test "$1" = get; then printf "%s\\n" "username=x-access-token" "password=$VERIFIKA_EPHEMERAL_GH"; fi; }; f'
  function git(args, remote) {
    const extra = [],
      env = { ...baseEnv }
    if (remote === 'github') {
      extra.push('-c', 'credential.helper=' + helper)
      env.VERIFIKA_EPHEMERAL_GH = githubToken
    } else if (remote === 'azure') {
      extra.push(
        '--config-env=http.https://dev.azure.com/.extraheader=VERIFIKA_EPHEMERAL_ADO'
      )
      env.VERIFIKA_EPHEMERAL_ADO = 'Authorization: Bearer ' + azureToken
    }
    const result = spawn(executable, [...baseArgs, ...extra, ...args], {
      cwd: directory,
      env,
      shell: false,
      encoding: 'utf8',
      timeout: 60000,
      maxBuffer: 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    // Do not expose stderr, stdout, command objects, URLs or environment on error.
    check(!result.error && result.status === 0, 'GIT_OPERATION_FAILED')
    return result.stdout.trim()
  }
  function head(url, remote) {
    const output = git(['ls-remote', '--refs', url, MAIN], remote)
    const match = /^([a-f0-9]{40})\s+refs\/heads\/main$/.exec(output)
    check(match, 'REMOTE_MAIN_INVALID')
    return match[1]
  }
  return {
    sourceHead: () => head(SOURCE, 'azure'),
    destinationHead: () => head(DESTINATION, 'github'),
    async repository() {
      let response
      try {
        response = await fetchImpl(
          'https://api.github.com/repos/' + REPOSITORY,
          {
            headers: {
              Authorization: 'Bearer ' + githubToken,
              Accept: 'application/vnd.github+json',
            },
            redirect: 'error',
            signal: AbortSignal.timeout(30000),
          }
        )
      } catch {
        throw new SyncError('GITHUB_NETWORK_ERROR')
      }
      check(
        response.status !== 401 && response.status !== 403,
        'GITHUB_AUTH_FAILED'
      )
      check(response.status === 200, 'GITHUB_METADATA_FAILED')
      try {
        const data = await response.json()
        return {
          id: data.id,
          full_name: data.full_name,
          private: data.private,
          archived: data.archived,
          default_branch: data.default_branch,
        }
      } catch {
        throw new SyncError('GITHUB_METADATA_INVALID')
      }
    },
    prepare(version, previous) {
      check(SHA.test(version) && SHA.test(previous), 'INVALID_SOURCE_VERSION')
      git(['init', '--bare', '.'])
      git(
        [
          'fetch',
          '--no-tags',
          '--no-recurse-submodules',
          SOURCE,
          MAIN + ':refs/source/main',
        ],
        'azure'
      )
      git(
        [
          'fetch',
          '--no-tags',
          '--no-recurse-submodules',
          DESTINATION,
          MAIN + ':refs/destination/main',
        ],
        'github'
      )
      check(
        git(['rev-parse', 'refs/source/main']) === version,
        'SOURCE_CHANGED'
      )
      check(
        git(['rev-parse', 'refs/destination/main']) === previous,
        'DESTINATION_CHANGED'
      )
    },
    isAncestor(previous, version) {
      // rev-list avoids treating a command error as an ordinary divergence.
      return git(['rev-list', '--count', version + '..' + previous]) === '0'
    },
    hasWorkflows(version) {
      return (
        git([
          'ls-tree',
          '-r',
          '--name-only',
          version,
          '--',
          '.github/workflows',
        ]).length > 0
      )
    },
    pushMain(version) {
      check(SHA.test(version), 'INVALID_SOURCE_VERSION')
      git(['push', '--porcelain', DESTINATION, version + ':' + MAIN], 'github')
    },
  }
}

// Future activation must be reviewed in code as well as in the protected stage.
// No environment credential lookup, network operation or push is reachable here.
if (require.main === module) {
  console.error('SYNC_DISABLED_PHASE1')
  process.exitCode = 1
}
module.exports = {
  syncGithub,
  createTransport,
  validateRepository,
  SyncError,
  gitExecutable,
}
