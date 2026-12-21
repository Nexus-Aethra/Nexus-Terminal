/**
 * Publish the eleven @nexus-aethra/dshell-* packages, in dependency order.
 *
 * The release workflow (.github/workflows/release.yml) runs this on a
 * `dshell-v<version>` tag after the same gates ci.yml runs have passed.
 * npm authentication is OIDC trusted publishing: no token is stored in the
 * repository, and npm exchanges the job's GitHub OIDC token for a short-lived
 * publish credential (and generates provenance) when publishing.
 *
 * `pnpm pack` is used instead of `npm publish` on the package directory because
 * pnpm rewrites the `workspace:^` dependency ranges to the version being
 * released; npm on a workspace directory would publish them verbatim. The
 * packed tarball is then published with npm 11, which carries trusted publishing
 * support (the repository's pnpm 9 publish does not).
 *
 * Usage:
 *   node scripts/publish.mjs --version <version> --tag <dist-tag> [--check] [--dry-run]
 *
 *   --check    validate the manifests and the registry state only
 *   --dry-run  pack every tarball and run `npm publish --dry-run`
 *
 * The build must have run (`pnpm build`) before packing; packing skips the
 * prepack scripts so it does not build a second time, and every tarball is
 * checked for its main entry before it is handed to npm.
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = fileURLToPath(new URL('../', import.meta.url))
const PACKAGES_ROOT = join(REPO_ROOT, 'packages/dshell')
const REGISTRY = 'https://registry.npmjs.org/'
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/
const DIST_TAG = /^[a-z][a-z0-9-]*$/
const PACKAGE_SCOPE = '@nexus-aethra/dshell-'

function fail(message) {
  console.error(`publish: ${message}`)
  process.exit(1)
}

function parseArgs(argv) {
  const args = { check: false, dryRun: false, version: null, tag: null }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--check') {
      args.check = true
    } else if (arg === '--dry-run') {
      args.dryRun = true
    } else if (arg === '--version' || arg === '--tag') {
      const value = argv[index + 1]
      if (value === undefined || value.startsWith('--')) fail(`${arg} needs a value`)
      args[arg === '--version' ? 'version' : 'tag'] = value
      index += 1
    } else {
      fail(`unknown argument: ${arg}`)
    }
  }
  if (args.version === null) fail('--version is required')
  if (!SEMVER.test(args.version)) fail(`--version is not a semver version: ${args.version}`)
  if (args.tag === null) fail('--tag is required')
  if (!DIST_TAG.test(args.tag)) fail(`--tag is not a valid dist-tag: ${args.tag}`)
  if (args.version.includes('-') && args.tag === 'latest') {
    fail(`refusing to publish prerelease ${args.version} to latest; use a preview tag such as alpha`)
  }
  return args
}

/** Every non-private dshell package, read from its manifest. */
function loadPackages() {
  const packages = []
  const entries = readdirSync(PACKAGES_ROOT, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const dir = join(PACKAGES_ROOT, entry.name)
    const manifestPath = join(dir, 'package.json')
    if (!existsSync(manifestPath)) continue
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    if (manifest.private === true) continue
    if (typeof manifest.name !== 'string' || !manifest.name.startsWith(PACKAGE_SCOPE)) {
      fail(`packages/dshell/${entry.name}/package.json: unexpected package name ${JSON.stringify(manifest.name)}`)
    }
    packages.push({ dir, manifest, name: manifest.name, version: manifest.version })
  }
  if (packages.length === 0) fail('no publishable packages found under packages/dshell/')
  return packages
}

function assertVersionsMatch(packages, version) {
  const wrong = packages.filter(pkg => pkg.version !== version)
  if (wrong.length > 0) {
    const lines = wrong.map(pkg => `  ${pkg.name}: ${pkg.version}`).join('\n')
    fail(`every manifest must carry version ${version}; found:\n${lines}`)
  }
}

/** Topological order over the internal dependencies; ties broken by name. */
function publishOrder(packages) {
  const byName = new Map(packages.map(pkg => [pkg.name, pkg]))
  const ordered = []
  const state = new Map()
  const visit = (name, trail) => {
    const seen = state.get(name)
    if (seen === 'done') return
    if (seen === 'visiting') fail(`dependency cycle: ${[...trail, name].join(' -> ')}`)
    state.set(name, 'visiting')
    const dependencies = Object.keys(byName.get(name).manifest.dependencies ?? {})
      .filter(dep => byName.has(dep))
      .sort()
    for (const dep of dependencies) visit(dep, [...trail, name])
    state.set(name, 'done')
    ordered.push(byName.get(name))
  }
  for (const name of [...byName.keys()].sort()) visit(name, [])
  return ordered
}

async function assertUnpublished(packages, version) {
  const existing = []
  for (const pkg of packages) {
    const url = `${REGISTRY}${encodeURIComponent(pkg.name)}/${version}`
    let response
    try {
      response = await fetch(url, { method: 'HEAD' })
    } catch (error) {
      fail(`registry check failed for ${pkg.name}@${version}: ${error instanceof Error ? error.message : String(error)}`)
    }
    if (response.status === 200) existing.push(pkg.name)
    else if (response.status !== 404) fail(`registry check failed for ${pkg.name}@${version}: HTTP ${response.status}`)
  }
  if (existing.length > 0) {
    fail(`already published on npm at ${version}:\n  ${existing.join('\n  ')}`)
  }
}

function run(command, args, options = {}) {
  console.log(`$ ${command} ${args.join(' ')}`)
  const result = spawnSync(command, args, { stdio: 'inherit', ...options })
  if (result.error) fail(`${command} failed to start: ${result.error.message}`)
  if (result.status !== 0) fail(`${command} ${args.join(' ')} exited with status ${result.status}`)
}

function verifyTarball(tarball, pkg, version) {
  const entries = execFileSync('tar', ['-tzf', tarball], { encoding: 'utf8' }).split('\n')
  if (!entries.includes('package/package.json')) fail(`${tarball}: missing package/package.json`)
  const main = String(pkg.manifest.main ?? 'lib/index.js').replace(/^\.\//, '')
  const mainEntry = `package/${main}`
  if (!entries.includes(mainEntry)) {
    fail(`${tarball}: missing ${mainEntry} — run \`pnpm build\` before publishing`)
  }
  const packed = JSON.parse(execFileSync('tar', ['-xzOf', tarball, 'package/package.json'], { encoding: 'utf8' }))
  if (packed.name !== pkg.name || packed.version !== version) {
    fail(`${tarball}: packed manifest is ${packed.name}@${packed.version}, expected ${pkg.name}@${version}`)
  }
  for (const section of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
    for (const [dependency, range] of Object.entries(packed[section] ?? {})) {
      if (typeof range === 'string' && range.includes('workspace:')) {
        fail(`${tarball}: ${dependency} is still packed as ${range}`)
      }
    }
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const packages = loadPackages()
  assertVersionsMatch(packages, args.version)
  const ordered = publishOrder(packages)
  await assertUnpublished(ordered, args.version)

  const names = ordered.map(pkg => pkg.name.slice(PACKAGE_SCOPE.length))
  console.log(`publish order for ${args.version}: ${names.join(' -> ')}`)
  if (args.check) {
    console.log(`preflight ok: ${ordered.length} packages at ${args.version} are unpublished`)
    return
  }

  const workdir = mkdtempSync(join(tmpdir(), 'dshell-publish-'))
  try {
    for (const pkg of ordered) {
      const baseName = pkg.name.replace(/^@/, '').replace(/\//g, '-')
      const tarball = join(workdir, `${baseName}-${args.version}.tgz`)
      run('pnpm', ['pack', '--pack-destination', workdir], {
        cwd: pkg.dir,
        env: { ...process.env, npm_config_ignore_scripts: 'true' },
      })
      if (!existsSync(tarball)) fail(`pnpm pack did not produce ${tarball}`)
      verifyTarball(tarball, pkg, args.version)
      const publishArgs = ['publish', tarball, '--access', 'public', '--tag', args.tag, '--registry', REGISTRY]
      if (args.dryRun) publishArgs.push('--dry-run')
      else publishArgs.push('--provenance')
      run('npm', publishArgs, { cwd: REPO_ROOT })
      console.log(`published ${pkg.name}@${args.version} on dist-tag ${args.tag}${args.dryRun ? ' (dry run)' : ''}`)
    }
  } finally {
    rmSync(workdir, { recursive: true, force: true })
  }
}

await main()
