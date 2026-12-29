import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import SpecMetricsPanel from '~/components/SpecMetricsPanel.vue'
import MetricsDonut from '~/components/MetricsDonut.vue'
import MetricsBars from '~/components/MetricsBars.vue'
import MetricsTimeline from '~/components/MetricsTimeline.vue'
import { commonStubs } from './setup'

const fullMetrics = {
  session: {
    present: true,
    status: 'done',
    phase: 'implement',
    startedAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T01:00:00Z',
    completedAt: '2026-01-01T01:30:00Z',
    durationMs: 5400000,
  },
  review: {
    present: true,
    rounds: 2,
    verdict: 'CHANGES_REQUESTED',
    durationMs: 600000,
    findingsTotal: 3,
    severity: { critical: 1, important: 1, minor: 1, unclassified: 0 },
    invalidSeats: 1,
    ungroundedTotal: 2,
    seats: [
      { model: 'model-a', persona: 'code-reviewer', status: 'invalid-ungrounded', verdict: 'CHANGES_REQUESTED', findings: 2, grounded: false },
      { model: 'model-b', persona: 'test-engineer', status: 'valid', verdict: 'APPROVE', findings: 1, grounded: true },
    ],
  },
  tasks: { done: 3, total: 4, percent: 75 },
  rulings: { count: 2 },
  artifacts: { spec: true, plan: true, tasks: true, reviewMd: false },
  timeline: [
    { label: 'Implementação', start: '2026-01-01T00:00:00Z', end: '2026-01-01T01:30:00Z' },
    { label: 'Review', start: '2026-01-01T02:00:00Z', end: '2026-01-01T02:10:00Z' },
  ],
}

const emptyMetrics = {
  session: { present: false, status: null, phase: null, startedAt: null, updatedAt: null, completedAt: null, durationMs: null },
  review: { present: false, rounds: 0, verdict: null, durationMs: null, findingsTotal: 0, severity: { critical: 0, important: 0, minor: 0, unclassified: 0 }, invalidSeats: 0, ungroundedTotal: 0, seats: [] },
  tasks: { done: 0, total: 0, percent: 0 },
  rulings: { count: 0 },
  artifacts: { spec: true, plan: false, tasks: false, reviewMd: false },
  timeline: [],
}

describe('SpecMetricsPanel', () => {
  it('renderiza KPIs, tarefas, retrabalho, modelos, artefatos e timeline', () => {
    const wrapper = mount(SpecMetricsPanel, { props: { metrics: fullMetrics }, global: { stubs: commonStubs } })
    const text = wrapper.text()
    expect(text).toContain('1 h 30 min')
    expect(text).toContain('10 min')
    expect(text).toContain('75%')
    expect(text).toContain('3/4')
    expect(text).toContain('CHANGES_REQUESTED')
    expect(text).toContain('2 round')
    expect(text).toContain('model-a')
    expect(text).toContain('code-reviewer')
    expect(text).toContain('model-b')
    expect(text).toContain('test-engineer')
    expect(text).toContain('Implementação')
    expect(text).toContain('Review')
    expect(wrapper.find('[aria-label="Progresso de tarefas: 75%"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('REVIEW.md')
  })

  it('mostra estados vazios sem review e sem sessão', () => {
    const wrapper = mount(SpecMetricsPanel, { props: { metrics: emptyMetrics }, global: { stubs: commonStubs } })
    const text = wrapper.text()
    expect(text).toContain('sem dados de sessão')
    expect(text).toContain('Sem review registrado')
    expect(text).toContain('Sem timeline disponível')
    expect(wrapper.text()).not.toContain('CHANGES_REQUESTED')
  })
})

describe('MetricsDonut', () => {
  it('exibe percentual clampado e aria-label', () => {
    const wrapper = mount(MetricsDonut, { props: { percent: 120, label: 'Progresso de tarefas' } })
    expect(wrapper.text()).toContain('100%')
    expect(wrapper.find('[aria-label="Progresso de tarefas: 100%"]').exists()).toBe(true)
    const neg = mount(MetricsDonut, { props: { percent: -5, label: 'X' } })
    expect(neg.text()).toContain('0%')
  })
})

describe('MetricsBars', () => {
  it('renderiza itens, valor zero e estado vazio', () => {
    const wrapper = mount(MetricsBars, {
      props: {
        items: [
          { label: 'Important', value: 2, color: 'warning' },
          { label: 'Minor', value: 0 },
        ],
        unit: 'findings',
      },
    })
    expect(wrapper.text()).toContain('Important')
    expect(wrapper.text()).toContain('2 findings')
    expect(wrapper.text()).toContain('0 findings')
    const bars = wrapper.findAll('[data-bar]')
    expect(bars).toHaveLength(2)
    expect((bars[1].element as HTMLElement).style.width).toBe('0%')
    const empty = mount(MetricsBars, { props: { items: [] } })
    expect(empty.text()).toContain('sem dados')
  })
})

describe('MetricsTimeline', () => {
  it('renderiza duração humanizada e estado vazio', () => {
    const wrapper = mount(MetricsTimeline, { props: { items: fullMetrics.timeline } })
    expect(wrapper.text()).toContain('Implementação')
    expect(wrapper.text()).toContain('1 h 30 min')
    expect(wrapper.find('[role="img"]').attributes('aria-label')).toContain('Implementação')
    const empty = mount(MetricsTimeline, { props: { items: [] } })
    expect(empty.text()).toContain('Sem timeline disponível')
  })
})
