/**
 * sync.mjs — 从 GitHub(project-picture) 拉取真实素材，优化后落入本仓库。
 *
 * 流程：git clone --depth 1（临时目录）→ 遍历 WORKS → sharp 压图进
 * public/media/works/<slug>/（彩色、不灰度、限宽1600）→ 解析 design text.txt
 * 生成 src/content/works/<slug>.md → 视频 copy 进仓 → 清理临时目录。
 *
 * 原则：GitHub 是唯一真源；优化后资产随网站仓自包含（一处 clone 即可部署）。
 * 用法：node scripts/sync.mjs   或   npm run sync
 */
import { execSync } from 'node:child_process'
import sharp from 'sharp'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const REPO = 'https://github.com/lzy12y/project-picture.git'
const TMP = path.join(os.tmpdir(), `pp-sync-${Date.now()}`)

// 作品配置：GitHub 文件夹 → 网站 slug + hero 指定 + 可选视频
// 图片排布遵循仓库根 IMAGE_ORDER_RULE.md（.hero>.concept>.diagram>.analyze>.render）
const WORKS = [
  { folder: 'TH',   slug: 'tsinghua-shenzhen-graduate-school', hero: 'TH1.jpg' },
  { folder: 'LH',   slug: 'luohu-culture-museum',              hero: 'hero-1.jpg' },
  { folder: 'ZHKC', slug: 'zhongkai-kechuang-center',          hero: '1.jpg', video: 'zhkc-video/zhkc-video.mp4' },
  { folder: '32thschool', slug: 'shenzhen-32nd-high-school',   hero: '32th_hero.png' },
  { folder: 'HY',   slug: 'heyuan-factory-renovation',         hero: 'hero.jpg' },
]

const q = (s) => `"${String(s).replace(/"/g, '\\"')}"`

// clone 偶发 TLS 中断（Windows schannel：server closed abruptly），加重试
function cloneWithRetry(repo, tmp, attempts = 4) {
  for (let i = 1; i <= attempts; i++) {
    try {
      console.log(`[sync] cloning project-picture (attempt ${i}/${attempts}) ...`)
      execSync(
        `git -c http.postBuffer=524288000 -c http.lowSpeedLimit=0 clone --depth 1 "${repo}" "${tmp}"`,
        { stdio: 'inherit' }
      )
      return
    } catch (e) {
      console.warn(`[sync] clone attempt ${i} failed: ${String(e.message).split('\n')[0]}`)
      try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {}
      if (i === attempts) throw e
    }
  }
}

// 解析 design text.txt：容错匹配【字段】（含 ZHKC 笔误「一句话简」无闭合）
function parseText(file) {
  const txt = fs.readFileSync(file, 'utf8')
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

// 图片排布规则（见仓库根 IMAGE_ORDER_RULE.md）：
// 顺序 hero>concept>diagram>analyze>render；缺省不占位；非标准后缀落尾部。
const ORDER = ['hero', 'concept', 'diagram', 'analyze', 'render']
function catOf(name) {
  const base = name.slice(0, name.lastIndexOf('.')) // 去扩展名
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
  if (aStd) return -1 // 标准类别在前
  if (bStd) return 1
  return a.localeCompare(b, 'zh') // 都非标准：按文件名
}

async function opt(src, dstBase, w = 1600) {
  const img = sharp(src)
    .rotate() // 按 EXIF 自动校正方向
    .resize({ width: w, withoutEnlargement: true })
  if (/\.png$/i.test(src)) {
    const out = `${dstBase}.png`
    await img.png({ quality: 92, compressionLevel: 9 }).toFile(out)
    return out
  }
  const out = `${dstBase}.jpg`
  await img.jpeg({ quality: 82, mozjpeg: true }).toFile(out)
  return out
}

async function run() {
  cloneWithRetry(REPO, TMP)

  for (const w of WORKS) {
    const base = path.join(TMP, w.folder)
    const subs = fs.readdirSync(base)
    const picDir = subs.find((d) => /pic/i.test(d))
    const textDir = subs.find((d) => /text/i.test(d))
    const imgDir = path.join(base, picDir)
    const imgs = fs
      .readdirSync(imgDir)
      .filter((f) => /\.(jpe?g|png|webp)$/i.test(f))
      .sort(sortByRule)

    // hero：配置指定优先 → 找 .hero 后缀 → 首图兜底
    let heroName = w.hero && imgs.includes(w.hero) ? w.hero : null
    if (!heroName) {
      const h = imgs.find((f) => /\.hero\./i.test(f))
      heroName = h || imgs[0]
    }
    const rest = imgs.filter((f) => f !== heroName).sort(sortByRule)

    const outDir = path.join(ROOT, 'public/media/works', w.slug)
    fs.rmSync(outDir, { recursive: true, force: true }) // 清空旧图，确保覆盖干净
    fs.mkdirSync(outDir, { recursive: true })

    const heroOut = await opt(path.join(imgDir, heroName), path.join(outDir, 'hero'))

    const gallery = []
    let i = 1
    for (const f of rest) {
      const out = await opt(path.join(imgDir, f), path.join(outDir, String(i).padStart(2, '0')))
      gallery.push('/media/works/' + w.slug + '/' + path.basename(out))
      i++
    }

    // 文本 → md
    const textFile = fs
      .readdirSync(path.join(base, textDir))
      .find((f) => /\.txt$/i.test(f))
    const meta = parseText(path.join(base, textDir, textFile))
    const year = meta.year || new Date().getFullYear()

    // 视频（直接 copy，不转码）
    let videoField = ''
    if (w.video) {
      const vSrc = path.join(base, w.video)
      const vDst = path.join(outDir, 'video.mp4')
      fs.copyFileSync(vSrc, vDst)
      videoField = `video: /media/works/${w.slug}/video.mp4`
      const mb = (fs.statSync(vDst).size / 1048576).toFixed(1)
      console.log(`[sync] ${w.slug}: video copied (${mb} MB)`)
    }

    const front = [
      '---',
      `title: ${q(meta.title)}`,
      `date: ${year}-01-01`,
      meta.role ? `role: ${q(meta.role)}` : '',
      `summary: ${q(meta.summary.replace(/\s*\n\s*/g, ' '))}`,
      `hero: /media/works/${w.slug}/${path.basename(heroOut)}`,
      'gallery:',
      ...gallery.map((g) => `  - ${g}`),
      videoField,
      '---',
      '',
    ]
      .filter(Boolean)
      .join('\n')

    fs.writeFileSync(
      path.join(ROOT, 'src/content/works', `${w.slug}.md`),
      front,
      'utf8'
    )
    console.log(`[sync] ${w.slug}: hero + ${gallery.length} images, md written`)
  }

  fs.rmSync(TMP, { recursive: true, force: true })
  console.log('[sync] done. temp cleaned.')
}

run().catch((e) => {
  console.error(e)
  process.exit(1)
})
