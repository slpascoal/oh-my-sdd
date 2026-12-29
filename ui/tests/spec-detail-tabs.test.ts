import { describe, it, expect, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { defineComponent, h, Suspense } from 'vue'
import { commonStubs } from './setup'

const replace = vi.fn()
const route = {
  params: { id: 'p1', slug: 'feat' },
  query: {} as Record<string, string>,
  path: '/projects/p1/specs/feat',
}

const detail = {
  slug: 'feat',
  phase: 'done',
  metrics: {
    session: { present: true, status: 'done', phase: 'implement', startedAt: '2026-01-01T00:00:00Z', updatedAt: null, completedAt: '2026-01-01T01:30:00Z', durationMs: 5400000 },
    review: { present: false, rounds: 0, verdict: null, durationMs: null, findingsTotal: 0, severity: { critical: 0, important: 0, minor: 0, unclassified: 0 }, invalidSeats: 0, ungroundedTotal: 0, seats: [] },
    tasks: { done: 1, total: 1, percent: 100 },
    rulings: { count: 0 },
    artifacts: { spec: true, plan: true, tasks: true, reviewMd: false },
    timeline: [],
  },
  tasks: { done: 1, total: 1, completed: ['Primeira'] },
  review: null,
  pedido: 'Pedido X da spec',
  montado: { tasksDone: 1, tasksTotal: 1, completedTasks: ['Primeira'], planHeadings: ['Decisões'], reviewVerdict: null, reviewFindings: [] },
  files: { spec: '# Spec X', plan: '# Plan X', tasks: '- [x] 1. Primeira', reviewMd: null },
}

Object.assign(globalThis, {
  useRoute: () => route,
  useRouter: () => ({ replace }),
  useAsyncData: async (_key: string, fn: () => Promise<unknown>) => ({ data: ref(await fn()), error: ref(null), pending: ref(false) }),
  useApi: () => ({ get: async () => detail }),
})

const { default: SpecPage } = await import('~/pages/projects/[id]/specs/[slug].vue')

const Host = defineComponent({
  render() {
    return h(Suspense, null, { default: () => h(SpecPage) })
  },
})

async function mountPage() {
  const wrapper = mount(Host, { global: { stubs: commonStubs } })
  await flushPromises()
  return wrapper
}

describe('Spec detail tabs', () => {
  it('abre em Visão geral por padrão', async () => {
    route.query = {}
    const wrapper = await mountPage()
    expect(wrapper.text()).toContain('Pedido X da spec')
    expect(wrapper.text()).toContain('O que foi montado')
    expect(wrapper.text()).not.toContain('Tempo de implementação')
    const tabs = wrapper.findAll('[role="tab"]')
    expect(tabs.map((t) => t.text())).toEqual(['Visão geral', 'Métricas', 'Artefatos'])
    expect(tabs[0].attributes('aria-selected')).toBe('true')
  })

  it('clicar em Métricas exibe o painel e atualiza a query', async () => {
    route.query = {}
    replace.mockClear()
    const wrapper = await mountPage()
    const metricsTab = wrapper.findAll('[role="tab"]').find((t) => t.text() === 'Métricas')!
    await metricsTab.trigger('click')
    expect(replace).toHaveBeenCalledWith({ query: { tab: 'metrics' } })
    expect(wrapper.text()).toContain('Tempo de implementação')
    expect(wrapper.text()).toContain('1 h 30 min')
    expect(wrapper.text()).not.toContain('Pedido X da spec')
  })

  it('?tab=artifacts abre direto em Artefatos', async () => {
    route.query = { tab: 'artifacts' }
    const wrapper = await mountPage()
    expect(wrapper.text()).toContain('Artefatos')
    expect(wrapper.text()).toContain('spec.md')
    expect(wrapper.text()).not.toContain('Tempo de implementação')
  })

  it('?tab inválido cai em Visão geral', async () => {
    route.query = { tab: 'xyz' }
    const wrapper = await mountPage()
    expect(wrapper.text()).toContain('Pedido X da spec')
    expect(wrapper.findAll('[role="tab"]')[0].attributes('aria-selected')).toBe('true')
  })

  it('troca o arquivo exibido na aba Artefatos', async () => {
    route.query = { tab: 'artifacts' }
    const wrapper = await mountPage()
    const planBtn = wrapper.findAll('button').find((b) => b.text() === 'plan.md')!
    await planBtn.trigger('click')
    expect(wrapper.text()).toContain('Plan X')
  })
})
