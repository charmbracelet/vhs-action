import * as os from 'os'
import * as fs from 'fs'
import * as path from 'path'
import * as core from '@actions/core'
import * as github from '@actions/github'
import * as tc from '@actions/tool-cache'

const cacheName = 'vhs'

// This major version of the action only supports VHS v2 and later, which
// render with a built-in terminal emulator instead of ttyd and Chrome.
const minMajor = 2
const legacyHint = 'Use charmbracelet/vhs-action@v2 for older VHS versions.'

export function majorVersion(tag: string): number {
  const match = tag.match(/^v?(\d+)\./)
  return match ? Number(match[1]) : 0
}

// Releases are listed newest first.
export function pickLatest<
  T extends {tag_name: string; draft: boolean; prerelease: boolean}
>(releases: T[]): T | undefined {
  return releases.find(
    r => !r.draft && !r.prerelease && majorVersion(r.tag_name) >= minMajor
  )
}

export async function install(version: string): Promise<string> {
  core.info(`Installing VHS ${version}...`)

  const osPlatform: string = os.platform()
  const osArch: string = os.arch()
  const token = core.getInput('token')
  const octo = github.getOctokit(token)
  let release
  if (version === 'latest') {
    core.debug(`Getting latest v${minMajor}+ release`)
    const releases = await octo.rest.repos.listReleases({
      owner: 'charmbracelet',
      repo: 'vhs',
      per_page: 100
    })
    release = pickLatest(releases.data)
    if (!release) {
      return Promise.reject(
        new Error(`No VHS v${minMajor} release found. ${legacyHint}`)
      )
    }
  } else {
    if (majorVersion(version) < minMajor) {
      return Promise.reject(
        new Error(
          `VHS ${version} is not supported, this action needs VHS v${minMajor} or later. ${legacyHint}`
        )
      )
    }
    core.debug(`Getting release for version ${version}`)
    release = (
      await octo.rest.repos.getReleaseByTag({
        owner: 'charmbracelet',
        repo: 'vhs',
        tag: version
      })
    ).data
  }

  version = release.tag_name.replace(/^v/, '')

  let platform = osPlatform
  let arch = osArch
  let ext = 'tar.gz'
  switch (osArch) {
    case 'x64': {
      arch = 'x86_64'
      break
    }
    case 'x32': {
      arch = 'i386'
      break
    }
    case 'arm': {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const arm_version: string = (process.config.variables as any).arm_version
      arch = arm_version ? 'armv' + arm_version : 'arm'
      break
    }
  }
  switch (osPlatform) {
    case 'darwin': {
      platform = 'Darwin'
      break
    }
    case 'win32': {
      platform = 'Windows'
      ext = 'zip'
      break
    }
    case 'linux': {
      platform = 'Linux'
      break
    }
  }

  const dirName = `vhs_${version}_${platform}_${arch}`
  const exeName = osPlatform === 'win32' ? 'vhs.exe' : 'vhs'

  // find cached version
  const cacheDir = tc.find(cacheName, version)
  if (cacheDir) {
    core.info(`Found cached version ${version}`)
    return Promise.resolve(resolveVhsBin(cacheDir, dirName, exeName))
  }

  core.info(`Downloading VHS ${version}...`)

  let dlUrl: string | undefined
  const archiveName = `${dirName}.${ext}`
  core.debug(`Looking for ${archiveName}`)
  for (const asset of release.assets) {
    core.debug(`Checking asset ${asset.name}`)
    if (asset.name === archiveName) {
      dlUrl = asset.url
      break
    }
  }

  if (!dlUrl) {
    return Promise.reject(
      new Error(
        `Unable to find VHS version ${version} for platform ${platform} and architecture ${arch}`
      )
    )
  }

  core.info(`Downloading ${dlUrl}...`)
  const dlPath = await tc.downloadTool(dlUrl, '', `token ${token}`, {
    accept: 'application/octet-stream'
  })
  core.debug(`Downloaded to ${dlPath}`)

  core.info('Extracting VHS...')
  let extPath: string
  if (osPlatform == 'win32') {
    extPath = await tc.extractZip(dlPath)
  } else {
    extPath = await tc.extractTar(dlPath)
  }
  core.debug(`Extracted to ${extPath}`)

  const cachePath: string = await tc.cacheDir(extPath, cacheName, version)
  core.debug(`Cached to ${cachePath}`)

  const binPath: string = resolveVhsBin(cachePath, dirName, exeName)
  core.debug(`Bin path is ${binPath}`)

  return Promise.resolve(binPath)
}

// The archives extract into a `vhs_<version>_<os>_<arch>` directory, but older
// cached versions hold the binary at the root, so check both.
export function resolveVhsBin(
  dir: string,
  dirName: string,
  exeName: string
): string {
  const nested = path.join(dir, dirName, exeName)
  return fs.existsSync(nested) ? nested : path.join(dir, exeName)
}
