import katex from 'katex'

export const escapeHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function tex(source: string, display = false): string {
  return katex.renderToString(source, { displayMode: display, throwOnError: false, strict: false, output: 'html', trust: false })
}

/** Returns KaTeX's complaint about a formula, or null when it renders. */
export function texError(source: string): string | null {
  try {
    katex.renderToString(source, { throwOnError: true, strict: false, output: 'html' })
    return null
  } catch (e) {
    return (e as Error).message
  }
}

const MATH = /(?<!\\)\$([^$\n]+?)(?<!\\)\$/g

/** The formulas inside a rich string, without the dollar signs. */
export const formulas = (s: string): string[] => [...s.matchAll(MATH)].map((m) => m[1])

/** Inline markup used on screen: **strong**, `code` and $math$. */
export function rich(source: string): string {
  const parts: string[] = []
  const hold = (html: string): string => `\u0000${parts.push(html) - 1}\u0000`
  const text = source
    .replace(MATH, (_, m: string) => hold(tex(m)))
    .replace(/`([^`]+)`/g, (_, c: string) => hold(`<code>${escapeHtml(c)}</code>`))
    .replace(/\\\$/g, '$')
  return escapeHtml(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\n/g, '<br>')
    .replace(/\u0000(\d+)\u0000/g, (_, i: string) => parts[Number(i)])
}
