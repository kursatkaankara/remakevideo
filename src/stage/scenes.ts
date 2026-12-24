import hljs from 'highlight.js/lib/common'
import { compileExpr } from '@shared/expr'
import { type Labels } from '@shared/labels'
import type { Scene, SceneOf } from '@shared/lesson'
import { escapeHtml, rich, tex } from '@shared/rich'

export interface SceneContext {
  labels: Labels
  /** Resolves an original-video frame name such as `f012` to an image URL. */
  frame: (name: string) => string
}

const head = (title: string): string => `<h1 class="scene-title">${rich(title)}</h1>`
const attr = (id: string): string => `data-id="${escapeHtml(id)}"`

export function sceneHtml(scene: Scene, ctx: SceneContext): string {
  switch (scene.type) {
    case 'title':
      return `<section class="s-title">
        ${scene.kicker ? `<p class="kicker">${rich(scene.kicker)}</p>` : ''}
        <h1 ${attr('title')}>${rich(scene.title)}</h1>
        ${scene.subtitle ? `<p class="sub" ${attr('subtitle')}>${rich(scene.subtitle)}</p>` : ''}
      </section>`
    case 'points':
      return `${head(scene.title)}<ol class="s-points ${scene.style}">${scene.items
        .map((p, i) => `<li ${attr(p.id)}><span class="mark">${scene.style === 'steps' ? i + 1 : ''}</span><div><p>${rich(p.text)}</p>${p.detail ? `<small>${rich(p.detail)}</small>` : ''}</div></li>`)
        .join('')}</ol>`
    case 'definition':
      return `<section class="s-definition">
        <h1 ${attr('term')}>${rich(scene.term)}</h1>
        <p class="def" ${attr('definition')}>${rich(scene.definition)}</p>
        <div class="pair">
          ${scene.example ? `<div class="card yes" ${attr('example')}><b>${ctx.labels.example}</b><p>${rich(scene.example)}</p></div>` : ''}
          ${scene.nonexample ? `<div class="card no" ${attr('nonexample')}><b>${ctx.labels.nonexample}</b><p>${rich(scene.nonexample)}</p></div>` : ''}
        </div>
      </section>`
    case 'math':
      return `${head(scene.title)}<div class="s-math">${scene.lines
        .map((l) => `<div class="line" ${attr(l.id)}><div class="tex">${tex(l.tex, true)}</div>${l.note ? `<p>${rich(l.note)}</p>` : ''}</div>`)
        .join('')}</div>`
    case 'worked':
      return `${head(scene.title)}<div class="s-worked">
        <div class="problem" ${attr('problem')}><b>${ctx.labels.problem}</b><p>${rich(scene.problem)}</p></div>
        <ol>${scene.steps.map((s, i) => `<li ${attr(s.id)}><span class="mark">${i + 1}</span><div><p>${rich(s.text)}</p>${s.tex ? `<div class="tex">${tex(s.tex, true)}</div>` : ''}</div></li>`).join('')}</ol>
        ${scene.answer ? `<div class="answer" ${attr('answer')}><b>${ctx.labels.answer}</b><p>${rich(scene.answer)}</p></div>` : ''}
      </div>`
    case 'diagram':
      return `${head(scene.title)}<div class="s-diagram">${scene.svg}</div>`
    case 'compare':
      return `${head(scene.title)}<div class="s-compare">${(['left', 'right'] as const)
        .map((side) => `<div class="side ${side}"><h2 ${attr(side)}>${rich(scene[side].heading)}</h2><ul>${scene[side].items.map((i) => `<li ${attr(i.id)}><p>${rich(i.text)}</p>${i.detail ? `<small>${rich(i.detail)}</small>` : ''}</li>`).join('')}</ul></div>`)
        .join('')}</div>`
    case 'analogy':
      return `${head(scene.title)}<div class="s-analogy">
        <div class="row heads"><h2>${rich(scene.familiar)}</h2><span></span><h2>${rich(scene.concept)}</h2></div>
        ${scene.pairs.map((p) => `<div class="row" ${attr(p.id)}><p>${rich(p.familiar)}</p><svg viewBox="0 0 90 24"><path d="M2 12H80M68 3l14 9-14 9"/></svg><p>${rich(p.concept)}</p></div>`).join('')}
        ${scene.limit ? `<div class="limit" ${attr('limit')}><b>${ctx.labels.limit}</b><p>${rich(scene.limit)}</p></div>` : ''}
      </div>`
    case 'table':
      return `${head(scene.title)}<table class="s-table"><thead><tr>${scene.columns.map((c) => `<th>${rich(c)}</th>`).join('')}</tr></thead>
        <tbody>${scene.rows.map((r) => `<tr ${attr(r.id)}>${scene.columns.map((_, i) => `<td>${rich(r.cells[i] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table>`
    case 'flow':
      return head(scene.title) + (scene.layout === 'cycle' ? cycle(scene) : row(scene))
    case 'plot':
      return `${head(scene.title)}<div class="s-diagram">${plot(scene)}</div>`
    case 'chart':
      return `${head(scene.title)}<div class="s-diagram">${chart(scene)}</div>`
    case 'code':
      return head(scene.title) + code(scene)
    case 'timeline':
      return `${head(scene.title)}<ol class="s-timeline">${scene.events.map((e) => `<li ${attr(e.id)}><b>${rich(e.when)}</b><i></i><p>${rich(e.text)}</p></li>`).join('')}</ol>`
    case 'frame':
      return `${head(scene.title)}<figure class="s-frame"><div class="shot"><img src="${escapeHtml(ctx.frame(scene.frame))}" alt="">${scene.marks
        .map((m) => `<span class="box" ${attr(m.id)} style="left:${m.x * 100}%;top:${m.y * 100}%;width:${m.w * 100}%;height:${m.h * 100}%">${m.label ? `<em>${rich(m.label)}</em>` : ''}</span>`)
        .join('')}</div>${scene.caption ? `<figcaption>${rich(scene.caption)}</figcaption>` : ''}</figure>`
    case 'misconception':
      return `${head(scene.title)}<div class="s-myth">
        <div class="wrong" ${attr('wrong')}><b>${ctx.labels.wrong}</b><p>${rich(scene.wrong)}</p></div>
        <div class="right" ${attr('right')}><b>${ctx.labels.right}</b><p>${rich(scene.right)}</p></div>
        <p class="why" ${attr('why')}>${rich(scene.why)}</p></div>`
    case 'recap':
      return `${head(scene.title)}<div class="s-recap"><div class="hub" ${attr('center')}><p>${rich(scene.center)}</p></div><div class="nodes">${scene.nodes
        .map((n) => `<div class="node" ${attr(n.id)}><b>${rich(n.text)}</b>${n.detail ? `<p>${rich(n.detail)}</p>` : ''}</div>`)
        .join('')}</div></div>`
    case 'quiz':
      return `<div class="s-quiz ${scene.options ? 'choice' : 'open'}">
        <h1>${rich(scene.question)}</h1>
        ${scene.options ? `<ol>${scene.options.map((o, i) => `<li ${attr(o.id)} class="${o.id === scene.answer ? 'correct' : 'other'}"><span class="mark">${'ABCD'[i]}</span><p>${rich(o.text)}</p></li>`).join('')}</ol>` : ''}
        <div class="think"><svg viewBox="0 0 120 120"><circle class="rail" cx="60" cy="60" r="52"/><circle class="ring" cx="60" cy="60" r="52" pathLength="1"/></svg><span>${ctx.labels.think}</span></div>
        <div class="reveal">${scene.options ? '' : `<p class="model"><b>${ctx.labels.answer}</b>${rich(scene.answer)}</p>`}<p>${rich(scene.explanation)}</p></div>
      </div>`
  }
}

const row = (scene: SceneOf<'flow'>): string =>
  `<ol class="s-flow n${scene.nodes.length}">${scene.nodes
    .map((n, i) => `<li ${attr(n.id)}>${i ? '<svg viewBox="0 0 60 24"><path d="M2 12H52M42 4l12 8-12 8"/></svg>' : ''}<div><b>${rich(n.label)}</b>${n.detail ? `<p>${rich(n.detail)}</p>` : ''}</div></li>`)
    .join('')}</ol>`

function cycle(scene: SceneOf<'flow'>): string {
  const n = scene.nodes.length
  const [cx, cy, rx, ry] = [800, 385, 560, 285]
  const at = (a: number): [number, number] => [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]
  const angle = (i: number): number => -Math.PI / 2 + (i * 2 * Math.PI) / n
  return `<div class="s-cycle">${scene.nodes
    .map((node, i) => {
      const [x, y] = at(angle(i))
      const [mx, my] = at(angle(i + 0.5))
      const heading = (Math.atan2(ry * Math.cos(angle(i + 0.5)), -rx * Math.sin(angle(i + 0.5))) * 180) / Math.PI
      return `<div class="stop" ${attr(node.id)}>
        <div class="card" style="left:${x}px;top:${y}px"><b>${rich(node.label)}</b>${node.detail ? `<p>${rich(node.detail)}</p>` : ''}</div>
        <svg class="arrow" viewBox="-30 -18 60 36" style="left:${mx}px;top:${my}px;rotate:${heading}deg"><path d="M-24 0H20M8-11 22 0 8 11"/></svg></div>`
    })
    .join('')}</div>`
}

function ticks(min: number, max: number, count: number): number[] {
  const raw = (max - min) / count
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw
  const out: number[] = []
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-6; v += step) out.push(Math.abs(v) < step * 1e-6 ? 0 : Number(v.toPrecision(10)))
  return out
}

const num = (v: number): string => (Math.abs(v) >= 1000 ? v.toLocaleString('en-US').replace(/,/g, '\u202f') : String(v)).replace('-', '−')

/** A label inside a drawing that may contain formulas; `y` is its vertical centre. */
function tag(x: number, y: number, text: string, side: 'start' | 'end', color = 'var(--ink)'): string {
  const w = 700
  return `<foreignObject x="${side === 'end' ? x - w : x}" y="${y - 40}" width="${w}" height="80"><div class="tag ${side}" style="color:${color}"><span>${rich(text)}</span></div></foreignObject>`
}

function plot(scene: SceneOf<'plot'>): string {
  const W = 1600
  const H = 760
  const m = { l: 110, r: 60, t: 30, b: 80 }
  const { x, y } = scene
  const px = (v: number): number => m.l + ((v - x.min) / (x.max - x.min)) * (W - m.l - m.r)
  const py = (v: number): number => H - m.b - ((v - y.min) / (y.max - y.min)) * (H - m.t - m.b)
  const x0 = px(Math.min(Math.max(0, x.min), x.max))
  const y0 = py(Math.min(Math.max(0, y.min), y.max))
  const palette = ['c1', 'c2', 'c3', 'c4']
  const parts: string[] = []
  for (const v of ticks(x.min, x.max, 10)) {
    parts.push(`<path class="grid" d="M${px(v)} ${m.t}V${H - m.b}"/>`)
    if (v !== 0) parts.push(`<text class="tick" x="${px(v)}" y="${y0 + 36}" text-anchor="middle">${num(v)}</text>`)
  }
  for (const v of ticks(y.min, y.max, 6)) {
    parts.push(`<path class="grid" d="M${m.l} ${py(v)}H${W - m.r}"/>`)
    if (v !== 0) parts.push(`<text class="tick" x="${x0 - 14}" y="${py(v) + 9}" text-anchor="end">${num(v)}</text>`)
  }
  parts.push(`<path class="axis" d="M${m.l} ${y0}H${W - m.r + 14}M${x0} ${H - m.b}V${m.t - 14}"/>`)
  const low = y0 > H - m.b - 40
  if (x.label) parts.push(`<g class="axis-name">${tag(W - m.r + 14, low ? H - 22 : y0 - 34, x.label, 'end', 'var(--muted)')}</g>`)
  if (y.label) parts.push(`<g class="axis-name">${tag(x0 + 8, m.t + 4, y.label, 'start', 'var(--muted)')}</g>`)
  for (const g of scene.guides) {
    const d = g.axis === 'x' ? `M${px(g.at)} ${m.t}V${H - m.b}` : `M${m.l} ${py(g.at)}H${W - m.r}`
    const label = !g.label ? '' : g.axis === 'x' ? tag(px(g.at) + 6, m.t + 64, g.label, 'start') : tag(W - m.r, py(g.at) - 30, g.label, 'end')
    parts.push(`<g ${attr(g.id)}><path class="guide" d="${d}"/>${label}</g>`)
  }
  scene.curves.forEach((c, i) => {
    const f = compileExpr(c.expr)
    const col = c.color ?? palette[i % palette.length]
    let d = ''
    let pen = false
    let last: [number, number] | null = null
    const slack = (y.max - y.min) * 0.02
    for (let k = 0; k <= 400; k++) {
      const vx = x.min + ((x.max - x.min) * k) / 400
      const vy = f(vx)
      const inside = Number.isFinite(vy) && vy >= y.min - slack && vy <= y.max + slack
      if (inside) {
        d += `${pen ? 'L' : 'M'}${px(vx).toFixed(1)} ${py(vy).toFixed(1)}`
        last = [px(vx), py(vy)]
      }
      pen = inside
    }
    // Written beside the end of its curve: to the left of steep ends, above flat ones.
    const steep = last !== null && last[1] < m.t + 60
    const label = c.label && last ? tag(last[0] - (steep ? 44 : 4), steep ? m.t + 24 : last[1] - 36, c.label, 'end', `var(--${col})`) : ''
    parts.push(`<g ${attr(c.id)}><path class="curve" stroke="var(--${col})" d="${d}"/>${label}</g>`)
  })
  scene.points.forEach((p) => {
    const col = p.color ?? 'c3'
    const flip = p.x > x.min + (x.max - x.min) * 0.8
    parts.push(`<g ${attr(p.id)}><circle class="dot" fill="var(--${col})" cx="${px(p.x)}" cy="${py(p.y)}" r="13"/>${p.label ? tag(px(p.x) + (flip ? -18 : 18), py(p.y) + (py(p.y) > m.t + 90 ? -44 : 44), p.label, flip ? 'end' : 'start') : ''}</g>`)
  })
  return `<svg class="plot" viewBox="0 0 ${W} ${H}">${parts.join('')}</svg>`
}

function chart(scene: SceneOf<'chart'>): string {
  const W = 1600
  const H = 760
  const values = scene.data.map((d) => d.value)
  const max = Math.max(0, ...values)
  const min = Math.min(0, ...values)
  const m = { l: 40, r: 40, t: 70, b: 90 }
  const span = max - min || 1
  const py = (v: number): number => m.t + ((max - v) / span) * (H - m.t - m.b)
  const slot = (W - m.l - m.r) / scene.data.length
  const cx = (i: number): number => m.l + slot * (i + 0.5)
  const unit = scene.unit ? ` ${scene.unit}` : ''
  const marks = scene.data.map((d, i) => {
    const name = `<text class="name" x="${cx(i)}" y="${H - 34}" text-anchor="middle">${escapeHtml(d.label)}</text>`
    const value = `<text class="label" x="${cx(i)}" y="${Math.min(py(d.value), py(0)) - 20}" text-anchor="middle">${num(d.value)}${escapeHtml(unit)}</text>`
    const top = Math.min(py(d.value), py(0))
    const mark =
      scene.kind === 'bar'
        ? `<rect class="bar" x="${cx(i) - Math.min(slot * 0.32, 90)}" y="${top}" width="${Math.min(slot * 0.64, 180)}" height="${Math.max(3, Math.abs(py(d.value) - py(0)))}" rx="6"/>`
        : `<circle class="dot" fill="var(--c1)" cx="${cx(i)}" cy="${py(d.value)}" r="12"/>${i ? `<path class="curve" stroke="var(--c1)" d="M${cx(i - 1)} ${py(scene.data[i - 1].value)}L${cx(i)} ${py(d.value)}"/>` : ''}`
    return `<g ${attr(d.id)}>${mark}${value}${name}</g>`
  })
  return `<svg class="plot" viewBox="0 0 ${W} ${H}"><path class="axis" d="M${m.l} ${py(0)}H${W - m.r}"/>${marks.join('')}</svg>`
}

function code(scene: SceneOf<'code'>): string {
  const source = scene.code.replace(/\t/g, '  ').replace(/\s+$/, '')
  const html = hljs.getLanguage(scene.language) ? hljs.highlight(source, { language: scene.language }).value : escapeHtml(source)
  // Highlighted spans can cross line ends; close and reopen them so each line stands alone.
  const open: string[] = []
  const lines = html.split('\n').map((line) => {
    const before = open.join('')
    for (const t of line.matchAll(/<(\/?)span([^>]*)>/g)) t[1] ? open.pop() : open.push(`<span${t[2]}>`)
    return before + line + '</span>'.repeat(open.length)
  })
  const notes = scene.marks.filter((k) => k.note)
  return `<div class="s-code ${notes.length ? 'noted' : ''}"><pre>${lines
    .map((l, i) => {
      const owners = scene.marks.filter((k) => i + 1 >= k.from && i + 1 <= k.to).map((k) => k.id)
      return `<div class="ln" data-marks="${owners.join(' ')}"><i>${i + 1}</i><code>${l || ' '}</code></div>`
    })
    .join('')}</pre>${notes.length ? `<div class="notes">${notes.map((k) => `<p ${attr(k.id)}><b>${k.from === k.to ? k.from : `${k.from}–${k.to}`}</b>${rich(k.note ?? '')}</p>`).join('')}</div>` : ''}</div>`
}
