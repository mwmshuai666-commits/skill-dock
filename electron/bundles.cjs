'use strict'

const fs = require('node:fs/promises')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { pipeline } = require('node:stream/promises')
const { createWriteStream } = require('node:fs')
const { parseDocument } = require('yaml')
const yauzl = require('yauzl')
const yazl = require('yazl')

const MAX_BYTES = 32 * 1024 * 1024
const MAX_FILES = 800
const MAX_README = 512 * 1024
const utf8 = new TextDecoder('utf-8', { fatal: true })
const ignored = new Set(['.git', '.ds_store', 'thumbs.db', '__macosx', 'node_modules', 'desktop.ini'])
const reserved = /^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)/iu
const unsafe = /[\x00-\x1f<>:"|?*\\]/

function safePath(value) {
  if (typeof value !== 'string' || !value || value.length > 230) throw new Error('文件路径无效或过长。')
  const parts = value.split('/')
  if (parts.some(part => !part || part === '.' || part === '..' || /[. ]$/.test(part) || unsafe.test(part) || reserved.test(part))) {
    throw new Error('技能包包含 Windows 无法安全使用的文件路径。')
  }
  return value
}

function ignoredPath(value) {
  return value.split('/').some(segment => ignored.has(segment.toLowerCase()))
}

function validName(value) {
  return typeof value === 'string' && value.length <= 64 &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && !reserved.test(value)
}

function parseSkill(buffer) {
  if (!buffer || buffer.length > MAX_README) throw new Error('技能需要一个不超过 512 KB 的 SKILL.md。')
  const readme = utf8.decode(buffer)
  const header = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(readme)
  if (!header) throw new Error('SKILL.md 顶部需要 YAML 区块，包含 name 与 description。')
  const document = parseDocument(header[1], { schema: 'core', uniqueKeys: true })
  if (document.errors.length) throw new Error('SKILL.md 的 YAML 格式无效。')
  const data = document.toJS({ maxAliasCount: 0 }) || {}
  if (!validName(data.name)) throw new Error('技能名称须由小写字母、数字和短横线组成，最多 64 个字符。')
  if (typeof data.description !== 'string' || !data.description.trim()) throw new Error('SKILL.md 缺少 description。')
  const version = typeof data.version === 'string' || typeof data.version === 'number'
    ? String(data.version).slice(0, 64)
    : (typeof data.metadata?.version === 'string' ? data.metadata.version.slice(0, 64) : '')
  const compatibility = typeof data.compatibility === 'string' ? data.compatibility.slice(0, 1000) : ''
  return {
    name: data.name, description: data.description.trim().slice(0, 2500), version, readme, compatibility,
    pluginManifest: false,
  }
}

function summarize(files) {
  if (!files.size || files.size > MAX_FILES) throw new Error('技能包没有文件或超过 800 个文件。')
  const names = [...files.keys()].sort()
  const occupied = new Map()
  const hash = createHash('sha256')
  let total = 0
  const manifest = names.map(name => {
    const parts = safePath(name).split('/')
    for (let i = 0; i < parts.length; i++) {
      const value = parts.slice(0, i + 1).join('/')
      const key = value.normalize('NFC').toLowerCase()
      const isFile = i === parts.length - 1
      const previous = occupied.get(key)
      if (previous && (previous.name !== value || previous.isFile || isFile)) {
        throw new Error('技能包包含重名文件或文件夹。')
      }
      occupied.set(key, { name: value, isFile })
    }
    const buffer = files.get(name)
    total += buffer.length
    if (total > MAX_BYTES) throw new Error('技能包解压后超过 32 MB。')
    hash.update(JSON.stringify([name, buffer.length])).update('\n').update(buffer)
    return { path: name, bytes: buffer.length }
  })
  return { hash: hash.digest('hex'), manifest, size: total }
}

function makeBundle(files) {
  const skill = parseSkill(files.get('SKILL.md'))
  skill.pluginManifest = [...files.keys()].some(name => name.toLowerCase() === '.claude-plugin/plugin.json')
  return { ...summarize(files), ...skill, files }
}

function findBundles(files, limit = 32) {
  const roots = [...files.keys()].filter(name => name === 'SKILL.md' || name.endsWith('/SKILL.md'))
    .map(name => name.slice(0, -'SKILL.md'.length))
    .sort((a, b) => a.length - b.length || a.localeCompare(b))
  const candidates = roots.filter((root, i) => !roots.slice(0, i).some(parent => root.startsWith(parent)))
  if (!candidates.length) throw new Error('找不到 SKILL.md。请选择技能文件、技能目录或 ZIP。')
  if (candidates.length > limit) throw new Error('同时导入的技能过多，请分批导入。')
  const bundles = []
  const errors = []
  for (const root of candidates) {
    try {
      const selected = new Map([...files].filter(([name]) => name.startsWith(root))
        .map(([name, buffer]) => [name.slice(root.length), buffer]))
      bundles.push(makeBundle(selected))
    } catch (error) {
      errors.push((root || 'SKILL.md') + '：' + error.message)
    }
  }
  if (!bundles.length) throw new Error(errors.join('\n'))
  return { bundles, errors }
}

async function statOrNull(location) {
  try { return await fs.lstat(location) } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

async function readFolder(location, { skipIgnored = true } = {}) {
  const files = new Map()
  let bytes = 0
  let seen = 0
  async function walk(directory, folder, depth) {
    if (depth > 20) throw new Error('技能目录嵌套层级过深。')
    const dir = await fs.opendir(directory)
    for await (const entry of dir) {
      if (skipIgnored && ignored.has(entry.name.toLowerCase())) continue
      if (++seen > MAX_FILES * 2) throw new Error('技能目录条目过多。')
      const name = safePath(folder + entry.name)
      const current = path.join(directory, entry.name)
      const stat = await fs.lstat(current)
      if (stat.isSymbolicLink()) throw new Error('技能包包含符号链接：' + name)
      if (stat.isDirectory()) {
        await walk(current, name + '/', depth + 1)
      } else if (stat.isFile()) {
        if (files.size >= MAX_FILES || bytes + stat.size > MAX_BYTES) throw new Error('技能包超过文件数或大小限制。')
        const contents = await fs.readFile(current)
        bytes += contents.length
        if (bytes > MAX_BYTES) throw new Error('技能包解压后超过 32 MB。')
        files.set(name, contents)
      } else {
        throw new Error('技能包包含特殊文件：' + name)
      }
    }
  }
  await walk(location, '', 0)
  return files
}

async function readZip(input) {
  const archive = await yauzl.fromBufferPromise(input, { lazyEntries: true, strictFileNames: true, validateEntrySizes: true })
  const files = new Map()
  let bytes = 0
  try {
    if (archive.entryCount > MAX_FILES * 2) throw new Error('ZIP 中的条目过多。')
    for await (const entry of archive.eachEntry()) {
      const directory = entry.fileName.endsWith('/')
      const name = safePath(directory ? entry.fileName.slice(0, -1) : entry.fileName)
      if (ignoredPath(name)) continue
      const mode = (entry.externalFileAttributes >>> 16) & 0xf000
      if (mode && mode !== 0x8000 && mode !== 0x4000) throw new Error('ZIP 中包含符号链接或特殊文件。')
      if (directory) continue
      if (files.has(name)) throw new Error('ZIP 中包含重复路径。')
      if (files.size >= MAX_FILES || bytes + entry.uncompressedSize > MAX_BYTES) {
        throw new Error('ZIP 解压后超过文件数或大小限制。')
      }
      const stream = await archive.openReadStreamPromise(entry)
      const chunks = []
      for await (const chunk of stream) {
        bytes += chunk.length
        if (bytes > MAX_BYTES) throw new Error('ZIP 解压后超过 32 MB。')
        chunks.push(chunk)
      }
      files.set(name, Buffer.concat(chunks))
    }
  } finally {
    archive.close()
  }
  return files
}

async function readImport(location) {
  const stat = await fs.lstat(location)
  if (stat.isSymbolicLink()) throw new Error('请选择原始技能文件或目录。')
  if (stat.isDirectory()) return findBundles(await readFolder(location))
  if (!stat.isFile()) throw new Error('请选择 SKILL.md、ZIP 或技能文件夹。')
  if (path.basename(location).toLowerCase() === 'skill.md') {
    if (stat.size > MAX_README) throw new Error('SKILL.md 超过 512 KB。')
    return findBundles(new Map([['SKILL.md', await fs.readFile(location)]]))
  }
  if (path.extname(location).toLowerCase() === '.zip' && stat.size <= MAX_BYTES) {
    return findBundles(await readZip(await fs.readFile(location)))
  }
  throw new Error('请选择 SKILL.md 或不超过 32 MB 的 ZIP。')
}

async function writeZip(files, target, folder = '') {
  summarize(files)
  const archive = new yazl.ZipFile()
  if (folder && !validName(folder)) throw new Error('技能文件夹名称无效。')
  const prefix = folder ? folder + '/' : ''
  for (const [name, bytes] of files) archive.addBuffer(bytes, prefix + name, { mode: 0o100644 })
  archive.end()
  await pipeline(archive.outputStream, createWriteStream(target, { flags: 'wx' }))
}

async function writeFolder(files, target) {
  summarize(files)
  await fs.mkdir(target)
  for (const [name, bytes] of files) {
    const file = path.join(target, ...name.split('/'))
    await fs.mkdir(path.dirname(file), { recursive: true })
    await fs.writeFile(file, bytes, { flag: 'wx' })
  }
}

module.exports = {
  MAX_BYTES, MAX_FILES, safePath, ignoredPath, validName, parseSkill, summarize, makeBundle, findBundles,
  statOrNull, readFolder, readZip, readImport, writeZip, writeFolder,
}
