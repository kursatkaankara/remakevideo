export type Effort = 'low' | 'medium' | 'high'
export type ModelId = 'opus' | 'sonnet' | 'haiku' | 'fable'

export type Part = { type: 'text'; text: string } | { type: 'image'; jpeg: Buffer }

export interface Ask {
  system: string
  content: Part[]
  effort: Effort
  signal: AbortSignal
  /** Reports how many characters of the answer have arrived. */
  onText?: (chars: number) => void
}

export interface Usage {
  input: number
  output: number
  /** List-price estimate; covered by the plan when a subscription is used. */
  usd: number
}

export interface Answer {
  text: string
  usage: Usage
}

export type ClaudeErrorKind = 'missing' | 'auth' | 'limit' | 'credit' | 'outdated' | 'refused' | 'busy' | 'other'

export class ClaudeError extends Error {
  constructor(
    readonly kind: ClaudeErrorKind,
    message: string
  ) {
    super(message)
  }
}

export interface Provider {
  ask(request: Ask): Promise<Answer>
}
