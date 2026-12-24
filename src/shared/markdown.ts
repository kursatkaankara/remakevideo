import { Marked } from 'marked'
import { escapeHtml, tex } from './rich'

const parser = new Marked({ gfm: true, renderer: { html: ({ text }) => escapeHtml(text) } })

/** Markdown with $inline$ and $$display$$ formulas. Raw HTML in the source is shown as text. */
export function markdown(source: string): string {
  const held: string[] = []
  const hold = (html: string): string => `\u0001${held.push(html) - 1}\u0001`
  const text = source
    .replace(/\$\$([\s\S]+?)\$\$/g, (_, m: string) => hold(tex(m.trim(), true)))
    .replace(/(?<!\\)\$([^$\n]+?)(?<!\\)\$/g, (_, m: string) => hold(tex(m)))
  return (parser.parse(text) as string).replace(/\u0001(\d+)\u0001/g, (_, i: string) => held[Number(i)])
}
