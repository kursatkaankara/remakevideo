import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Project } from '@shared/project'
import { projectDir, projectsDir } from './paths'

export async function readJson<T>(file: string): Promise<T | null> {
  if (!existsSync(file)) return null
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T
  } catch {
    return null
  }
}

/** Writes through a temporary file so a crash never leaves half a document. */
export async function writeJson(file: string, value: unknown): Promise<void> {
  const partial = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`
  await writeFile(partial, JSON.stringify(value, null, 1))
  await rename(partial, file)
}

export const loadProject = (id: string): Promise<Project | null> => readJson<Project>(join(projectDir(id), 'project.json'))

export async function saveProject(p: Project): Promise<void> {
  await mkdir(projectDir(p.id), { recursive: true })
  await writeJson(join(projectDir(p.id), 'project.json'), p)
}

export async function listProjects(): Promise<Project[]> {
  const ids = await readdir(projectsDir())
  const all = await Promise.all(ids.map(loadProject))
  return all.filter((p): p is Project => p !== null).sort((a, b) => b.createdAt - a.createdAt)
}

export const deleteProject = (id: string): Promise<void> => rm(projectDir(id), { recursive: true, force: true })
