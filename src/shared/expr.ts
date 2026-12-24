/**
 * A tiny parser for functions of x such as `2x^2 - sin(x)/3`. Plots come from
 * model output, so nothing here ever reaches `eval`.
 */
const FUNCTIONS: Record<string, (v: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  exp: Math.exp,
  ln: Math.log,
  log: Math.log10,
  sqrt: Math.sqrt,
  abs: Math.abs
}
const CONSTANTS: Record<string, number> = { pi: Math.PI, e: Math.E }

type Fn = (x: number) => number

export function compileExpr(source: string): Fn {
  const src = source
    .replace(/\*\*/g, '^')
    .replace(/π/g, 'pi')
    .replace(/[−–]/g, '-')
    .replace(/[·×]/g, '*')
    .replace(/^\s*(y|f\s*\(\s*x\s*\))\s*=/i, '')
  const tokens = src.match(/\d+\.?\d*(?:e[+-]?\d+)?|\.\d+|[a-z]+|[-+*/^()]|\S/gi) ?? []
  let i = 0
  const fail = (): never => {
    throw new Error(`cannot parse expression "${source}" near "${tokens[i] ?? 'end'}"`)
  }

  const sum = (): Fn => {
    let left = product()
    while (tokens[i] === '+' || tokens[i] === '-') {
      const op = tokens[i++]
      const a = left
      const b = product()
      left = op === '+' ? (x) => a(x) + b(x) : (x) => a(x) - b(x)
    }
    return left
  }
  const startsAtom = (t: string | undefined): boolean => t !== undefined && /^[\d.a-z(]/i.test(t)
  const product = (): Fn => {
    let left = unary()
    while (tokens[i] === '*' || tokens[i] === '/' || startsAtom(tokens[i])) {
      const op = tokens[i] === '*' || tokens[i] === '/' ? tokens[i++] : '*'
      const a = left
      const b = unary()
      left = op === '*' ? (x) => a(x) * b(x) : (x) => a(x) / b(x)
    }
    return left
  }
  const unary = (): Fn => {
    if (tokens[i] === '-') {
      i++
      const v = unary()
      return (x) => -v(x)
    }
    if (tokens[i] === '+') i++
    return power()
  }
  const power = (): Fn => {
    const base = atom()
    if (tokens[i] !== '^') return base
    i++
    const exponent = unary()
    return (x) => base(x) ** exponent(x)
  }
  const atom = (): Fn => {
    const t = tokens[i]
    if (t === undefined) return fail()
    if (/^\.?\d/.test(t)) {
      i++
      const v = Number(t)
      return () => v
    }
    if (t === '(') {
      i++
      const inner = sum()
      if (tokens[i] !== ')') return fail()
      i++
      return inner
    }
    const name = t.toLowerCase()
    if (name === 'x') {
      i++
      return (x) => x
    }
    if (Object.hasOwn(CONSTANTS, name)) {
      i++
      return () => CONSTANTS[name]
    }
    if (Object.hasOwn(FUNCTIONS, name)) {
      i++
      const fn = FUNCTIONS[name]
      const arg = tokens[i] === '(' ? atom() : unary()
      return (x) => fn(arg(x))
    }
    return fail()
  }

  const result = sum()
  if (i < tokens.length) fail()
  return result
}
