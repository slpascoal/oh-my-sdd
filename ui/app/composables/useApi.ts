export interface ProjectSummary {
  id: string
  name: string
  path: string
  available: boolean
  hasConstitution: boolean
  specCount: number
  lastSeenAt: string
}

export interface SpecSummary {
  slug: string
  phase: string
  tasksDone: number
  tasksTotal: number
  verdict: string | null
  pedido: string | null
}

export interface MetricsSession {
  present: boolean
  status: string | null
  phase: string | null
  startedAt: string | null
  updatedAt: string | null
  completedAt: string | null
  durationMs: number | null
}

export interface MetricsSeat {
  model: string
  persona: string
  status: string
  verdict: string
  findings: number
  grounded: boolean
}

export interface MetricsReview {
  present: boolean
  rounds: number
  verdict: string | null
  durationMs: number | null
  findingsTotal: number
  severity: { critical: number; important: number; minor: number; unclassified: number }
  invalidSeats: number
  ungroundedTotal: number
  seats: MetricsSeat[]
}

export interface MetricsTimelineItem {
  label: string
  start: string
  end: string
}

export interface SpecMetrics {
  session: MetricsSession
  review: MetricsReview
  tasks: { done: number; total: number; percent: number }
  rulings: { count: number }
  artifacts: { spec: boolean; plan: boolean; tasks: boolean; reviewMd: boolean }
  timeline: MetricsTimelineItem[]
}

export interface SpecDetail {
  slug: string
  phase: string
  metrics: SpecMetrics
  tasks: { done: number; total: number; completed: string[] }
  review: {
    verdict: string | null
    startedAt?: string | null
    finishedAt?: string | null
    seats: { model: string; persona: string; status: string; verdict: string; findings: string[]; ungrounded?: number }[]
  } | null
  pedido: string | null
  montado: {
    tasksDone: number
    tasksTotal: number
    completedTasks: string[]
    planHeadings: string[]
    reviewVerdict: string | null
    reviewFindings: string[]
  }
  files: { spec: string | null; plan: string | null; tasks: string | null; reviewMd: string | null }
}

export interface ReviewConfig {
  enabled: boolean
  alwaysRun: boolean
  reviewers: { model: string; persona: string }[]
  options: { maxParallel: number; quorum: string; grounding: boolean }
}

export interface ReviewConfigResponse {
  config: ReviewConfig
  source: 'file' | 'default'
  invalid?: boolean
}

export function useApi() {
  return {
    get: <T>(path: string) => $fetch<T>(path),
    post: <T>(path: string, body: unknown) => $fetch<T>(path, { method: 'POST', body: body as Record<string, unknown> }),
    put: <T>(path: string, body: unknown) => $fetch<T>(path, { method: 'PUT', body: body as Record<string, unknown> }),
    del: <T>(path: string) => $fetch<T>(path, { method: 'DELETE' }),
  }
}
