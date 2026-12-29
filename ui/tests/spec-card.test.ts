import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import SpecCard from '~/components/SpecCard.vue'
import { commonStubs } from './setup'

const spec = {
  slug: 'feat-a',
  phase: 'done',
  tasksDone: 2,
  tasksTotal: 2,
  verdict: 'APPROVE',
  pedido: 'Fazer algo',
}

const stubs = {
  ...commonStubs,
  NuxtLink: { props: ['to'], template: '<a :href="to" class="nuxt-link"><slot /></a>' },
}

describe('SpecCard', () => {
  it('é um link clicável para o detalhe da spec', () => {
    const wrapper = mount(SpecCard, { props: { spec, projectId: 'p1' }, global: { stubs } })
    const link = wrapper.find('a')
    expect(link.exists()).toBe(true)
    expect(link.attributes('href')).toBe('/projects/p1/specs/feat-a')
    expect(link.attributes('aria-label')).toBe('Abrir spec feat-a')
    expect(wrapper.text()).toContain('feat-a')
    expect(wrapper.text()).toContain('2/2 tarefas')
  })
})
