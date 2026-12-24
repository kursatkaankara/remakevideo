import 'katex/dist/katex.min.css'
import '@fontsource-variable/atkinson-hyperlegible-next/index.css'
import '@fontsource-variable/atkinson-hyperlegible-mono/index.css'
import './print.css'
import { markdown } from '@shared/markdown'

/** Lays the lesson notes out for printing; called by the app before it saves a PDF. */
async function fill(p: { title: string; notes: string }): Promise<void> {
  document.getElementById('title')!.textContent = p.title
  document.getElementById('notes')!.innerHTML = markdown(p.notes)
  await document.fonts.ready
}

Object.assign(window, { fill })
