import { describe, expect, it } from 'vitest'
import { checkScene, cleanSvg, dropUnknownIds, parseAnswer } from '../src/main/claude/json'
import { sampleScenes, sampleStudy } from '../src/main/sample'
import { type Scene, sceneSchemas, studySchema } from '../src/shared/lesson'
import { everyScene } from './fixtures/scenes'

describe('scenes', () => {
  it('has a fixture for every scene type', () => {
    expect(new Set(everyScene.map((s) => s.type))).toEqual(new Set(Object.keys(sceneSchemas)))
  })
  it.each([...everyScene, ...sampleScenes().flat()].map((s) => [`${s.type} ${s.id}`, s]))('accepts %s', (_, scene) => {
    expect(checkScene(structuredClone(scene)).problems).toEqual([])
  })
  it('accepts the sample study pack', () => {
    expect(studySchema.safeParse(sampleStudy).success).toBe(true)
    for (const q of sampleStudy.questions) expect(q.answer).toBeLessThan(q.options.length)
  })
})

describe('checkScene', () => {
  const find = (type: Scene['type']): any => structuredClone(everyScene.find((s) => s.type === type))
  it('reports beats that point at nothing, and can drop them', () => {
    const scene = find('points')
    scene.beats[0].show.push('ghost')
    const checked = checkScene(scene)
    expect(checked.problems.join()).toContain('ghost')
    expect(dropUnknownIds(checked.scene!).beats[0].show).not.toContain('ghost')
  })
  it('reports broken formulas, curves, quiz answers and code marks', () => {
    const math = find('math')
    math.lines[0].tex = '\\frac{1'
    expect(checkScene(math).problems.join()).toContain('Invalid LaTeX')
    const plot = find('plot')
    plot.curves[0].expr = 'process.exit()'
    expect(checkScene(plot).problems.join()).toContain('Curve f')
    const quiz = find('quiz')
    quiz.answer = 'z'
    expect(checkScene(quiz).problems.join()).toContain('"answer"')
    const code = find('code')
    code.marks[0].to = 99
    expect(checkScene(code).problems.join()).toContain('99')
  })
  it('forgives colours written another way', () => {
    const plot = find('plot')
    plot.curves[0].color = 'var(--c3)'
    plot.points[0].color = 'yellow'
    const { scene, problems } = checkScene(plot)
    expect(problems).toEqual([])
    expect(scene).toMatchObject({ curves: [{ color: 'c3' }, {}], points: [{ color: undefined }] })
  })
  it('rejects unknown types', () => {
    expect(checkScene({ type: 'dance' }).scene).toBeNull()
  })
})

describe('parseAnswer', () => {
  it('finds the object inside chatter and code fences', () => {
    expect(parseAnswer('Sure!\n```json\n{"a": 1}\n```')).toEqual({ a: 1 })
  })
  it('repairs single backslashes in formulas', () => {
    expect(parseAnswer('{"tex": "\\sqrt{x} \\cdot 2"}')).toEqual({ tex: '\\sqrt{x} \\cdot 2' })
  })
  it('restores commands that JSON turned into control characters', () => {
    expect(parseAnswer('{"tex": "\\frac{a}{b} \\times \\neq \\nu"}')).toEqual({ tex: '\\frac{a}{b} \\times \\neq \\nu' })
    expect(parseAnswer('{"text": "oran $\\frac{1}{2}$\\nyeni satır"}')).toEqual({ text: 'oran $\\frac{1}{2}$\nyeni satır' })
  })
  it('leaves code alone', () => {
    expect(parseAnswer('{"code": "a\\n\\tb"}')).toEqual({ code: 'a\n\tb' })
  })
  it('rejects answers without JSON', () => {
    expect(() => parseAnswer('no')).toThrow()
  })
})

describe('cleanSvg', () => {
  it('removes anything active and lets the drawing scale', () => {
    const svg = cleanSvg('<svg width="10" height="5" onload="x()"><script>1</script><a href="https://x.y">k</a><use href="#a"/><image href="b"/></svg>')
    expect(svg).toBe(`<svg viewBox='0 0 1600 760'><a>k</a><use href="#a"/></svg>`)
  })
})
