import 'katex/dist/katex.min.css'
import '@fontsource-variable/atkinson-hyperlegible-next/index.css'
import '@fontsource-variable/atkinson-hyperlegible-next/wght-italic.css'
import '@fontsource-variable/atkinson-hyperlegible-mono/index.css'
import './app.css'
import { createRoot } from 'react-dom/client'
import { App } from './app'
import { start } from './store'

void start()
createRoot(document.getElementById('root')!).render(<App />)
