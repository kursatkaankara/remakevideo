import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** The few parts of Electron that tested modules touch while loading or running outside it. */
export const app = { isPackaged: false, getPath: () => join(tmpdir(), 'remakevideo-test'), getAppPath: () => process.cwd(), getVersion: () => '1.0.0' }
export const net = { fetch: globalThis.fetch }
export const safeStorage = { isEncryptionAvailable: () => false }
export const BrowserWindow = class {}
export const utilityProcess = {}
export const powerSaveBlocker = {}
export const Notification = { isSupported: () => false }
export const dialog = {}
export const shell = {}
