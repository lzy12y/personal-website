/**
 * fetch-works.mjs — 通过 git 稀疏克隆按需拉取【指定作品】素材（避开大视频）。
 *
 * 背景：本机走公司代理(127.0.0.1:7897)，对 GitHub 大文件传输 TLS 间歇性掐断，
 * 整仓 clone(含 ZHKC 45MB 视频)必败。但 git 走代理对“小传输”稳定。
 * 故用 --filter=blob:none + sparse-checkout 只拉本脚本所列作品目录，
 * 不拉视频，传输量小，代理不再掐；随后 sharp 优化 + 写 md，逻辑同 sync.mjs。
 *
 * 用法：node scripts/fetch-works.mjs
 */
import sharp from 'sharp'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const REPO = 'https://github.com/lzy12y/project-picture.git'

// 仅按需处理的作品（新作品无视频，故稀疏克隆只拉这些，避开 ZHKC 大视频）
const WORKS = [
  { folder: '32thschool', slug: 'shenzhen-32nd-high-school', hero: '32th_hero.png', video: null },
  { folder: 'HY', slug: 'heyuan-factory-renovation', hero: 'hero.jpg', video: null },
]

const q = (s) => `"${String(s).replace(/"/g, '\\"')}"`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// 校验文件是否为 sharp 可解码的真实图片（代理偶发吞包成空/坏文件）。
// 直接用 sharp.metadata() 探测，避免魔数表覆盖不全（源文件格式多样）。
async function isGoodImage(p) {
  try {
    const s = await sharp(p).metadata()
    return !!s.format && s.width > 0 && s.height > 0
  } catch {
    return false
  }
}

async function validateTrees(tmp, works) {
  for (const w of works) {
    const base = path.join(tmp, w.folder)
    const subs = fs.readdirSync(base)
    const picDir = subs.find((d) => /pic/i.test(d))
    const textDir = subs.find((d) => /text/i.test(d))
    if (!picDir || !textDir) throw new Error(`${w.folder}: 子目录缺失(${subs.join(',')})`)
    const imgDir = path.join(base, picDir)
    const imgs = fs.readdirSync(imgDir).filter((f) => /\.(jpe?g|png|webp)$/i.test(f))
    if (imgs.length === 0) throw new Error(`${w.folder}: 无图片`)
    for (const f of imgs) {
      if (!(await isGoodImage(path.join(imgDir, f)))) throw new Error(`${w.folder}/${f}: 非有效图片(代理吞包)`)
    }
    const txt = fs.readdirSync(path.join(base, textDir)).find((f) => /\.txt$/i.test(f))
    if (!txt || fs.statSync(path.join(base, textDir, txt)).size < 10)
      throw new Error(`${w.folder}: 文本缺失/为空`)
  }
}

// checkout 偶发把单个 blob 写成空/坏文件（代理吞包），用 git cat-file 单独重取该 blob 修复
// 注意：通过 node 直接捕获 cat-file 的 bytes 写文件，避免 shell 重定向在 Windows 下的坑
async function fixBadFiles(tmp, works, attempts = 5) {
  for (const w of works) {
    const base = path.join(tmp, w.folder)
    const subs = fs.readdirSync(base)
    const picDir = subs.find((d) => /pic/i.test(d))
    const imgDir = path.join(base, picDir)
    const imgs = fs.readdirSync(imgDir).filter((f) => /\.(jpe?g|png|webp)$/i.test(f))
    for (const f of imgs) {
      const p = path.join(imgDir, f)
      if (await isGoodImage(p)) continue
      const rel = `${w.folder}/${picDir}/${f}`
      for (let a = 1; a <= attempts; a++) {
        try {
          const sha = execSync(`git -C "${tmp}" rev-parse HEAD:${rel}`, { encoding: 'utf8' }).trim()
          const buf = execSync(`git -C "${tmp}" cat-file -p "${sha}"`, { maxBuffer: 64 * 1024 * 1024 })
          fs.writeFileSync(p, buf)
          if (await isGoodImage(p)) {
            console.log(`  fixed ${rel} via cat-file (${buf.length} bytes)`)
            break
          }
          if (a === attempts) throw new Error(`${rel} 修复失败`)
        } catch (e) {
          if (a === attempts) throw e
          console.warn(`  retry fix ${rel} (${a})`)
          sleep(1500)
        }
      }
    }
  }
}

async function cloneSparse(tmp, folders, works, attempts = 12) {
  for (let i = 1; i <= attempts; i++) {
    try {
      console.log(`[fetch] sparse clone attempt ${i}/${attempts} ...`)
      execSync(`git -c http.postBuffer=524288000 clone --filter=blob:none --no-checkout --depth 1 "${REPO}" "${tmp}"`, {
        stdio: 'inherit',
      })
      execSync(`git -C "${tmp}" sparse-checkout set --no-cone ${folders.map((f) => JSON.stringify(f)).join(' ')}`, {
        stdio: 'inherit',
      })
      execSync(`git -C "${tmp}" checkout`, { stdio: 'inherit' })
      await fixBadFiles(tmp, works) // checkout 可能吞单个 blob，用 cat-file 补
      await validateTrees(tmp, works) // 仍失败则整批重拉
      return
    } catch (e) {
      console.warn(`[fetch] attempt ${i} 无效: ${String(e.message).split('\n')[0]}`)
      try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {}
      if (i === attempts) throw e
      sleep(4000)
    }
  }
}

function parseText(txt) {
  const grab = (key) => {
    const re = new RegExp(`【\\s*${key}\\s*】?\\s*([\\s\\S]*?)(?=\\n\\s*【|$)`, 'm')
    const m = txt.match(re)
    return m ? m[1].trim() : ''
  }
  return {
    title: grab('项目名'),
    year: grab('年份'),
    role: grab('你的角色'),
    summary: grab('一句话简介') || grab('一句话简'),
  }
}

const ORDER = ['hero', 'concept', 'diagram', 'analyze', 'render']
function catOf(name) {
  const base = name.slice(0, name.lastIndexOf('.'))
  const i = base.lastIndexOf('.')
  const cat = i >= 0 ? base.slice(i + 1).toLowerCase() : ''
  const m = base.match(/(\d+)/)
  return { cat, num: m ? parseInt(m[1], 10) : Infinity }
}
function sortByRule(a, b) {
  const ca = catOf(a), cb = catOf(b)
  const ia = ORDER.indexOf(ca.cat), ib = ORDER.indexOf(cb.cat)
  const aStd = ia >= 0, bStd = ib >= 0
  if (aStd && bStd) {
    if (ia !== ib) return ia - ib
    return (ca.num - cb.num) || a.localeCompare(b, 'zh')
  }
  if (aStd) return -1
  if (bStd) return 1
  return a.localeCompare(b, 'zh')
}

async function opt(src, dstBase, w = 1600) {
  const img = sharp(src).rotate().resize({ width: w, withoutEnlargement: true })
  const isPng = /\.png$/i.test(dstBase)
  const out = isPng ? `${dstBase}.png` : `${dstBase}.jpg`
  if (isPng) await img.png({ quality: 92, compressionLevel: 9 }).toFile(out)
  else await img.jpeg({ quality: 82, mozjpeg: true }).toFile(out)
  return out
}

async function run() {
  const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fetch-works-'))
  try {
    cloneSparse(TMP, WORKS.map((w) => w.folder), WORKS)

    for (const w of WORKS) {
      console.log(`[fetch] ${w.folder} (${w.slug}) ...`)
      const base = path.join(TMP, w.folder)
      const subs = fs.readdirSync(base)
      const picDir = subs.find((d) => /pic/i.test(d))
      const textDir = subs.find((d) => /text/i.test(d))
      if (!picDir || !textDir) throw new Error(`${w.folder}: 找不到 pic/text 子目录`)

      const imgDir = path.join(base, picDir)
      const imgs = fs
        .readdirSync(imgDir)
        .filter((f) => /\.(jpe?g|png|webp)$/i.test(f))
        .sort(sortByRule)

      let heroName = w.hero && imgs.includes(w.hero) ? w.hero : null
      if (!heroName) heroName = (imgs.find((f) => /\.hero\./i.test(f)) || imgs[0])
      const rest = imgs.filter((f) => f !== heroName).sort(sortByRule)

      const outDir = path.join(ROOT, 'public/media/works', w.slug)
      fs.rmSync(outDir, { recursive: true, force: true })
      fs.mkdirSync(outDir, { recursive: true })

      const heroOut = await opt(path.join(imgDir, heroName), path.join(outDir, 'hero'))

      const gallery = []
      let i = 1
      for (const f of rest) {
        const out = await opt(path.join(imgDir, f), path.join(outDir, String(i).padStart(2, '0')))
        gallery.push('/media/works/' + w.slug + '/' + path.basename(out))
        i++
      }

      const textFile = fs.readdirSync(path.join(base, textDir)).find((f) => /\.txt$/i.test(f))
      const meta = parseText(fs.readFileSync(path.join(base, textDir, textFile), 'utf8'))
      const year = meta.year || new Date().getFullYear()

      const front = [
        '---',
        `title: ${q(meta.title)}`,
        `date: ${year}-01-01`,
        meta.role ? `role: ${q(meta.role)}` : '',
        `summary: ${q(meta.summary.replace(/\s*\n\s*/g, ' '))}`,
        `hero: /media/works/${w.slug}/${path.basename(heroOut)}`,
        'gallery:',
        ...gallery.map((g) => `  - ${g}`),
        '---',
        '',
      ]
        .filter(Boolean)
        .join('\n')

      fs.writeFileSync(path.join(ROOT, 'src/content/works', `${w.slug}.md`), front, 'utf8')
      console.log(`[fetch] ${w.slug}: hero(${path.basename(heroOut)}) + ${gallery.length} 图, md 已写`)
    }
    console.log('[fetch] done.')
  } finally {
    fs.rmSync(TMP, { recursive: true, force: true })
  }
}

process.on('unhandledRejection', (e) => {
  console.error('[unhandledRejection]', e)
  process.exit(1)
})

run().catch((e) => {
  console.error('[fetch] FAILED:', e && e.stack ? e.stack : e)
  process.exit(1)
})
