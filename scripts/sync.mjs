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
const WORKS = [
  { folder: 'TH',   slug: 'tsinghua-shenzhen-graduate-school', hero: 'TH1.jpg' },
  { folder: 'LH',   slug: 'luohu-culture-museum',              hero: 'hero-1.jpg' },
  { folder: 'ZHKC', slug: 'zhongkai-kechuang-center',          hero: '1.jpg', video: 'zhkc-video/zhkc-video.mp4' },
]

const q = (s) => `"${String(s).replace(/"/g, '\\"')}"`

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

// 图片排序：数字前缀优先升序，无数字的中文名排后
function sortImgs(a, b) {
  const na = a.match(/^(\d+)/)
  const nb = b.match(/^(\d+)/)
  if (na && nb) return +na[1] - +nb[1]
  if (na && !nb) return -1
  if (!na && nb) return 1
  return a.localeCompare(b, 'zh')
}

async function opt(src, dst, w = 1600) {
  await sharp(src)
    .rotate() // 按 EXIF 自动校正方向
    .resize({ width: w, withoutEnlargement: true })
    .jpeg({ quality: 82, mozjpeg: true })
    .toFile(dst)
}

async function run() {
  console.log('[sync] cloning project-picture (depth 1) ...')
  execSync(`git clone --depth 1 "${REPO}" "${TMP}"`, { stdio: 'inherit' })

  for (const w of WORKS) {
    const base = path.join(TMP, w.folder)
    const subs = fs.readdirSync(base)
    const picDir = subs.find((d) => /pic/i.test(d))
    const textDir = subs.find((d) => /text/i.test(d))
    const imgDir = path.join(base, picDir)
    const imgs = fs
      .readdirSync(imgDir)
      .filter((f) => /\.(jpe?g|png|webp)$/i.test(f))
      .sort(sortImgs)

    // hero：优先用指定文件，否则首图
    const heroName = imgs.includes(w.hero) ? w.hero : imgs[0]
    const rest = imgs.filter((f) => f !== heroName)

    const outDir = path.join(ROOT, 'public/media/works', w.slug)
    fs.rmSync(outDir, { recursive: true, force: true }) // 清空旧图，确保覆盖干净
    fs.mkdirSync(outDir, { recursive: true })

    await opt(path.join(imgDir, heroName), path.join(outDir, 'hero.jpg'))

    const gallery = []
    let i = 1
    for (const f of rest) {
      const name = `${String(i).padStart(2, '0')}.jpg`
      await opt(path.join(imgDir, f), path.join(outDir, name))
      gallery.push(`/media/works/${w.slug}/${name}`)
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
      `summary: ${q(meta.summary)}`,
      `hero: /media/works/${w.slug}/hero.jpg`,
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
