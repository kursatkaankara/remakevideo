import type { Bridge } from '@shared/api'
import { contextBridge, ipcRenderer, webUtils } from 'electron'

const names: (keyof import('@shared/api').Api)[] = [
  'settings', 'saveSettings', 'claudeStatus', 'installClaude', 'signIn', 'cancelSignIn', 'signInTerminal', 'saveKey', 'testClaude',
  'inspect', 'pickVideo', 'createProject', 'createSample', 'projects', 'resume', 'stop', 'remove', 'published', 'revise', 'restyle',
  'exportFile', 'reveal', 'dueCards', 'cardIntervals', 'rateCard', 'cardCounts', 'systemVoices', 'elevenVoices', 'saveElevenKey', 'previewVoice',
  'version', 'checkUpdate', 'installUpdate', 'openLink'
]

async function call(name: string, args: unknown[]): Promise<unknown> {
  const reply = (await ipcRenderer.invoke('api', name, args)) as { value?: unknown; error?: string }
  if (reply.error !== undefined) throw new Error(reply.error)
  return reply.value
}

const bridge = {
  ...Object.fromEntries(names.map((name) => [name, (...args: unknown[]) => call(name, args)])),
  on: (event: string, fn: (payload: unknown) => void) => {
    const listener = (_: unknown, name: string, payload: unknown): void => {
      if (name === event) fn(payload)
    }
    ipcRenderer.on('event', listener)
    return () => ipcRenderer.removeListener('event', listener)
  },
  pathOf: (file: File) => webUtils.getPathForFile(file)
} as unknown as Bridge

contextBridge.exposeInMainWorld('api', bridge)
