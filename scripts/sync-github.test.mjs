import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import sync from './sync-github.cjs'

const { syncGithub, createTransport, gitExecutable } = sync
const A = 'a'.repeat(40)
const B = 'b'.repeat(40)
const C = 'c'.repeat(40)
function testEnvironment() {
  const env = {}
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
const metadata = {
  id: 123,
  full_name: 'Majun-1234/Verifika-Frontend',
  private: true,
  archived: false,
  default_branch: 'main',
}
const config = {
  branch: 'refs/heads/main',
  reason: 'IndividualCI',
  validationResult: 'Succeeded',
  version: B,
  repositoryId: 123,
  mode: 'publish',
}
function services(overrides = {}) {
  let head = A
  const calls = []
  return {
    calls,
    sourceHead: async () => B,
    destinationHead: async () => head,
    repository: async () => metadata,
    prepare: async () => {},
    isAncestor: async () => true,
    hasWorkflows: async () => false,
    pushMain: async (sha) => {
      calls.push(sha)
      head = sha
    },
    ...overrides,
  }
}
function scratch(t) {
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'verifika-sync-test-')
  )
  t.after(() => {
    assert.equal(path.dirname(directory), path.resolve(os.tmpdir()))
    assert.match(path.basename(directory), /^verifika-sync-test-/)
    fs.rmSync(directory, { recursive: true, force: true })
  })
  return directory
}
function localGit(directory, args) {
  const result = spawnSync(
    gitExecutable(),
    ['-c', 'credential.helper=', '-c', 'core.hooksPath=/dev/null', ...args],
    {
      cwd: directory,
      encoding: 'utf8',
      shell: false,
      env: {
        ...testEnvironment(),
        GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
        GIT_CONFIG_NOSYSTEM: '1',
        GIT_TERMINAL_PROMPT: '0',
      },
    }
  )
  assert.equal(result.status, 0, 'Local fixture Git command failed')
  return result.stdout.trim()
}
function history(t, mode = 'behind') {
  const root = scratch(t),
    source = path.join(root, 'source'),
    target = path.join(root, 'target')
  fs.mkdirSync(source)
  fs.mkdirSync(target)
  localGit(source, ['init', '-b', 'main'])
  localGit(source, ['config', 'user.name', 'Synthetic Test'])
  localGit(source, ['config', 'user.email', 'test@example.invalid'])
  function commit(value) {
    fs.writeFileSync(path.join(source, 'fixture.txt'), value)
    localGit(source, ['add', 'fixture.txt'])
    localGit(source, ['commit', '-m', 'Synthetic fixture'])
    return localGit(source, ['rev-parse', 'HEAD'])
  }
  const first = commit('first'),
    latest = commit('second')
  let targetCommit = mode === 'identical' ? latest : first
  if (mode === 'diverged') {
    localGit(source, ['checkout', '-b', 'other', first])
    targetCommit = commit('divergent')
    localGit(source, ['checkout', 'main'])
  }
  localGit(target, ['init', '--bare'])
  localGit(target, [
    'fetch',
    '--no-tags',
    source,
    targetCommit + ':refs/heads/main',
  ])
  let pushes = 0
  const io = services({
    sourceHead: async () => localGit(source, ['rev-parse', 'main']),
    destinationHead: async () => localGit(target, ['rev-parse', 'main']),
    isAncestor: async (previous, version) =>
      localGit(source, ['rev-list', '--count', version + '..' + previous]) ===
      '0',
    pushMain: async (version) => {
      pushes++
      localGit(source, [
        '-c',
        'push.followTags=false',
        'push',
        target,
        version + ':refs/heads/main',
      ])
    },
  })
  return { io, source, target, latest, pushes: () => pushes }
}
for (const mode of ['behind', 'identical', 'diverged']) {
  test('temporary repositories: ' + mode, async (t) => {
    const h = history(t, mode)
    const options = { ...config, version: h.latest }
    if (mode === 'diverged') {
      await assert.rejects(syncGithub(options, h.io), /DIVERGED_HISTORY/)
      assert.equal(h.pushes(), 0)
    } else {
      const result = await syncGithub(options, h.io)
      assert.equal(result.status, mode === 'behind' ? 'published' : 'unchanged')
      assert.equal(localGit(h.target, ['rev-parse', 'main']), h.latest)
      assert.equal(
        localGit(h.target, ['for-each-ref', '--format=%(refname)']),
        'refs/heads/main'
      )
      assert.equal(h.pushes(), mode === 'behind' ? 1 : 0)
    }
  })
}
test('dry-run never changes the temporary destination', async (t) => {
  const h = history(t),
    previous = await h.io.destinationHead()
  assert.equal(
    (await syncGithub({ ...config, version: h.latest, mode: 'dry-run' }, h.io))
      .status,
    'ready'
  )
  assert.equal(await h.io.destinationHead(), previous)
  assert.equal(h.pushes(), 0)
})
for (const change of [
  { branch: 'refs/pull/1/merge' },
  { branch: 'refs/heads/feature' },
  { branch: 'refs/tags/v1' },
  { reason: 'PullRequest' },
  { reason: 'Manual' },
  { reason: 'Schedule' },
  { validationResult: 'SucceededWithIssues' },
  { validationResult: 'Failed' },
  { version: '--all' },
  { force: true },
  { target: 'refs/tags/v1' },
]) {
  test('reject unauthorized execution ' + JSON.stringify(change), async () => {
    const io = services({
      sourceHead: () => assert.fail('must reject before IO'),
    })
    await assert.rejects(syncGithub({ ...config, ...change }, io))
    assert.equal(io.calls.length, 0)
  })
}
test('obsolete run stops before destination access', async () => {
  const io = services({
    sourceHead: async () => C,
    repository: () => assert.fail('obsolete'),
  })
  assert.equal((await syncGithub(config, io)).status, 'obsolete')
  assert.equal(io.calls.length, 0)
})
test('source advancing while waiting prevents publication', async () => {
  let n = 0
  const io = services({ sourceHead: async () => (++n === 1 ? B : C) })
  assert.equal((await syncGithub(config, io)).status, 'obsolete')
  assert.equal(io.calls.length, 0)
})
test('changed destination fails without retry', async () => {
  let n = 0
  const io = services({ destinationHead: async () => (++n === 1 ? A : C) })
  await assert.rejects(syncGithub(config, io), /DESTINATION_CHANGED/)
  assert.equal(io.calls.length, 0)
})
for (const change of [
  { private: false },
  { id: 999 },
  { full_name: 'another/repository' },
  { archived: true },
  { default_branch: 'other' },
]) {
  test('reject unexpected repository ' + JSON.stringify(change), async () => {
    const io = services({
      repository: async () => ({ ...metadata, ...change }),
    })
    await assert.rejects(syncGithub(config, io), /REPOSITORY_NOT_ALLOWED/)
    assert.equal(io.calls.length, 0)
  })
}
test('reject incoming workflows', async () => {
  const io = services({ hasWorkflows: async () => true })
  await assert.rejects(syncGithub(config, io), /WORKFLOWS_REQUIRE_REVIEW/)
  assert.equal(io.calls.length, 0)
})
test('uncertain push fails without retry', async () => {
  let calls = 0
  const io = services({
    pushMain: async () => {
      calls++
      throw new Error('GIT_OPERATION_FAILED')
    },
  })
  await assert.rejects(syncGithub(config, io), /GIT_OPERATION_FAILED/)
  assert.equal(calls, 1)
})
test('detect missing confirmation and a source that advances after push', async () => {
  const io = services({ destinationHead: async () => A })
  await assert.rejects(syncGithub(config, io), /PUBLICATION_NOT_CONFIRMED/)
  let n = 0
  const advanced = services({ sourceHead: async () => (++n < 3 ? B : C) })
  assert.equal((await syncGithub(config, advanced)).sourceAdvanced, true)
})
test('missing credentials do not invoke git or HTTP', (t) => {
  const directory = scratch(t)
  assert.throws(
    () =>
      createTransport(
        { directory },
        {
          spawn: () => assert.fail('no git'),
          fetchImpl: () => assert.fail('no HTTP'),
        }
      ),
    /CREDENTIALS_REQUIRED/
  )
})
for (const status of [401, 403, 500]) {
  test('sanitized HTTP failure ' + status, async (t) => {
    const io = createTransport(
      {
        githubToken: 'FAKE_ONLY_GH',
        azureToken: 'FAKE_ONLY_ADO',
        directory: scratch(t),
      },
      {
        fetchImpl: async () => ({
          status,
          json: () => assert.fail('error body must not be read'),
        }),
        spawn: () => assert.fail('no subprocess'),
      }
    )
    await assert.rejects(io.repository(), (error) => {
      assert.match(error.message, /^GITHUB_(AUTH|METADATA)_FAILED$/)
      assert.doesNotMatch(error.message, /FAKE_ONLY/)
      return true
    })
  })
}
test('network errors are sanitized', async (t) => {
  const io = createTransport(
    {
      githubToken: 'FAKE_ONLY_GH',
      azureToken: 'FAKE_ONLY_ADO',
      directory: scratch(t),
    },
    {
      fetchImpl: async () => {
        throw new Error('FAKE_ONLY_GH private payload')
      },
    }
  )
  await assert.rejects(io.repository(), /^Error: GITHUB_NETWORK_ERROR$/)
})
test('transport uses fixed URLs, ephemeral credentials and only SHA:main', async (t) => {
  const directory = scratch(t),
    calls = []
  const io = createTransport(
    { githubToken: 'FAKE_ONLY_GH', azureToken: 'FAKE_ONLY_ADO', directory },
    {
      fetchImpl: async (url, options) => {
        assert.equal(
          url,
          'https://api.github.com/repos/Majun-1234/Verifika-Frontend'
        )
        assert.equal(options.redirect, 'error')
        return { status: 200, json: async () => metadata }
      },
      spawn: (executable, args, options) => {
        calls.push({ executable, args, options })
        assert.equal(options.shell, false)
        assert.equal(
          args.some((arg) => /FAKE_ONLY/.test(arg)),
          false
        )
        return { status: 0, stdout: B + '\trefs/heads/main\n' }
      },
    }
  )
  await io.repository()
  io.sourceHead()
  io.destinationHead()
  io.pushMain(B)
  assert.equal(calls[0].options.env.VERIFIKA_EPHEMERAL_GH, undefined)
  assert.equal(calls[1].options.env.VERIFIKA_EPHEMERAL_ADO, undefined)
  assert.deepEqual(calls[2].args.slice(-4), [
    'push',
    '--porcelain',
    'https://github.com/Majun-1234/Verifika-Frontend.git',
    B + ':refs/heads/main',
  ])
  assert.equal(
    calls.some(({ args }) =>
      args.some((arg) =>
        ['--force', '--mirror', '--all', '--tags'].includes(arg)
      )
    ),
    false
  )
  assert.deepEqual(fs.readdirSync(directory), [])
  assert.throws(() => io.pushMain('--all'), /INVALID_SOURCE_VERSION/)
})
test('CLI phase 1 refuses without reading credentials', () => {
  const result = spawnSync(process.execPath, ['scripts/sync-github.cjs'], {
    encoding: 'utf8',
    env: { ...testEnvironment(), GITHUB_SYNC_TOKEN: 'FAKE_ONLY_PHASE1' },
  })
  assert.equal(result.status, 1)
  assert.equal(result.stdout, '')
  assert.equal(result.stderr.trim(), 'SYNC_DISABLED_PHASE1')
})
test('stage is explicitly false and has no secret group or mapping', () => {
  const yaml = fs.readFileSync('azure-pipelines-frontend.yml', 'utf8')
  const stage = yaml.split('  - stage: SyncGitHub')[1]
  assert.ok(stage)
  assert.match(stage, /condition: 'false'/)
  assert.match(stage, /lockBehavior: sequential/)
  assert.doesNotMatch(
    yaml,
    /verifika-github-frontend|GITHUB_SYNC_TOKEN|continueOnError/
  )
})
