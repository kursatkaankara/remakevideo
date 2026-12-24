import type { Project, StepId } from '@shared/project'

export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const two = (n: number): string => String(n).padStart(2, '0')
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`
}

export function span(minutes: number): string {
  const m = Math.max(1, Math.round(minutes))
  if (m < 60) return `${m} dk`
  return m % 60 ? `${Math.floor(m / 60)} sa ${m % 60} dk` : `${m / 60} sa`
}

const WEIGHT: Record<StepId, number> = { source: 2, transcript: 8, frames: 8, plan: 12, write: 30, voice: 12, render: 22, study: 4, finish: 2 }

/** Overall progress of a lesson being made, from 0 to 1. */
export function overall(p: Project): number {
  return p.steps.reduce((n, s) => n + WEIGHT[s.id] * (s.state === 'done' || s.state === 'skipped' ? 1 : s.state === 'running' ? s.fraction : 0), 0) / 100
}
