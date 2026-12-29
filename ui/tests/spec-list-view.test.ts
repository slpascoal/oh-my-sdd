import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { defineComponent, h, Suspense } from 'vue'
import { commonStubs } from './setup'

const route = { params: { id: 'p1' }, path: '/projects/p1', query: {} }
const toast = { add: vi.fn() }

const specs = [
  { slug: 'alpha', phase: 'specify', tasksDone: 0, tasksTotal: 4, verdict: null, pedido: 'Alpha pedido' },
  { slug: 'beta', phase: 'done', tasksDone: 4, tasksTotal: 4, verdict: 'APPROVE', pedido: 'Beta pedido' },
  { slug: 'gamma', phase: 'tasks', tasksDone: 2, tasksTotal: 4, verdict: 'CHANGES_REQUESTED', pedido: 'Gamma pedido' },
]

const projectDetail = {
  project: { id: 'p1', name: 'projeto', path: '/tmp/projeto', available: true, hasConstitution: false, specCount: 3, lastSeenAt: null },
  constitution: { present: false, markdown: null },
  specs,
}

Object.assign(globalThis, {
  useRoute: () => route,
  useToast: () => toast,
  useAsyncData: async (_key: string, fn: () => Promise<unknown>) => ({ data: ref(await fn()), error: ref(null), pending: ref(false), refresh: vi.fn() }),
  useApi: () => ({ get: async () => projectDetail, post: vi.fn(), del: vi.fn() }),
})

const { default: ProjectPage } = await import('~/pages/projects/[id].vue')

const stubs = {
  ...commonStubs,
  NuxtPage: { template: '<div class="nuxt-page" />' },
  NuxtLink: { props: ['to'], template: '<a :href="to" class="nuxt-link"><slot /></a>' },
  UCard: {
    props: ['to'],
    template: '<component :is="to ? \'a\' : \'div\'" :href="to" class="ucard"><slot name="header" /><slot /></component>',
  },
}

const Host = defineComponent({
  render() {
    return h(Suspense, null, { default: () => h(ProjectPage) })
  },
})

async function mountPage() {
  const wrapper = mount(Host, { global: { stubs } })
  await flushPromises()
  return wrapper
}

function visibleSlugs(wrapper: ReturnType<typeof mount>) {
  return wrapper.findAll('a[href^="/projects/p1/specs/"]').map((a) => a.attributes('href'))
}

describe('Spec list view options', () => {
  beforeEach(() => {
    localStorage.clear()
    route.path = '/projects/p1'
  })

  it('grid padrão é clicável e navega para o detalhe da spec', async () => {
    const wrapper = await mountPage()
    const links = wrapper.findAll('a[href="/projects/p1/specs/alpha"]')
    expect(links.length).toBeGreaterThan(0)
    expect(visibleSlugs(wrapper)).toEqual([
      '/projects/p1/specs/alpha',
      '/projects/p1/specs/beta',
      '/projects/p1/specs/gamma',
    ])
  })

  it('alterna para lista, persiste preferência e restaura após remount', async () => {
    const wrapper = await mountPage()
    const listBtn = wrapper.find('[aria-label="Visualização em lista"]')
    await listBtn.trigger('click')
    expect(localStorage.getItem('oh-my-sdd:spec-view')).toBe('list')
    expect(listBtn.attributes('aria-pressed')).toBe('true')
    expect(wrapper.find('.spec-list').exists()).toBe(true)
    wrapper.unmount()

    const second = await mountPage()
    expect(second.find('[aria-label="Visualização em lista"]').attributes('aria-pressed')).toBe('true')
    expect(second.find('.spec-list').exists()).toBe(true)
  })

  it('filtra por fase e por veredito', async () => {
    const wrapper = await mountPage()
    await wrapper.find('select[aria-label="Filtrar por fase"]').setValue('specify')
    expect(visibleSlugs(wrapper)).toEqual(['/projects/p1/specs/alpha'])
    await wrapper.find('select[aria-label="Filtrar por fase"]').setValue('all')
    await wrapper.find('select[aria-label="Filtrar por veredito"]').setValue('APPROVE')
    expect(visibleSlugs(wrapper)).toEqual(['/projects/p1/specs/beta'])
  })

  it('ordena por nome e por progresso', async () => {
    const wrapper = await mountPage()
    expect(visibleSlugs(wrapper)).toEqual([
      '/projects/p1/specs/alpha',
      '/projects/p1/specs/beta',
      '/projects/p1/specs/gamma',
    ])
    await wrapper.find('select[aria-label="Ordenar specs"]').setValue('progress')
    expect(visibleSlugs(wrapper)).toEqual([
      '/projects/p1/specs/beta',
      '/projects/p1/specs/gamma',
      '/projects/p1/specs/alpha',
    ])
  })

  it('filtros sem resultado mostram estado vazio e Limpar filtros restaura', async () => {
    const wrapper = await mountPage()
    await wrapper.find('select[aria-label="Filtrar por fase"]').setValue('specify')
    await wrapper.find('select[aria-label="Filtrar por veredito"]').setValue('APPROVE')
    expect(visibleSlugs(wrapper)).toEqual([])
    expect(wrapper.text()).toContain('Nenhuma spec corresponde aos filtros')
    const clearBtn = wrapper.findAll('button').find((b) => b.text().includes('Limpar filtros'))!
    await clearBtn.trigger('click')
    expect(visibleSlugs(wrapper)).toHaveLength(3)
  })

  it('localStorage lançando exceção não quebra a página', async () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('blocked') },
      setItem: () => { throw new Error('blocked') },
      removeItem: () => { throw new Error('blocked') },
      clear: () => {},
    })
    try {
      const wrapper = await mountPage()
      expect(visibleSlugs(wrapper)).toHaveLength(3)
      expect(wrapper.find('[aria-label="Visualização em grade"]').attributes('aria-pressed')).toBe('true')
      await wrapper.find('[aria-label="Visualização em lista"]').trigger('click')
      expect(wrapper.find('.spec-list').exists()).toBe(true)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
