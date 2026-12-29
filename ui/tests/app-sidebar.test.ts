import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { commonStubs } from './setup'

const route = { path: '/' }

Object.assign(globalThis, {
  useRoute: () => route,
})

const { default: AppSidebar } = await import('~/components/AppSidebar.vue')

const stubs = {
  ...commonStubs,
  NuxtLink: {
    props: ['to'],
    template: '<a :href="to" class="nuxt-link"><slot /></a>',
  },
  UDropdownMenu: {
    props: ['items'],
    template: '<div class="udropdown"><slot /><ul><li v-for="i in items" :key="i.label"><a class="dropdown-item" :href="i.to" @click="i.onSelect && i.onSelect()">{{ i.label }}</a></li></ul></div>',
  },
  UColorModeSwitch: { template: '<button class="color-mode-switch" aria-label="Tema">Tema</button>' },
}

const projects = [
  { id: 'p1', name: 'projeto-um' },
  { id: 'p2', name: 'projeto-dois' },
]

describe('AppSidebar', () => {
  it('renderiza Home, Projetos com nomes do dropdown e switch de tema', () => {
    route.path = '/'
    const wrapper = mount(AppSidebar, { props: { projects }, global: { stubs } })
    const text = wrapper.text()
    expect(text).toContain('oh-my-sdd')
    expect(text).toContain('Home')
    expect(text).toContain('Projetos')
    expect(wrapper.findAll('.dropdown-item').map((a) => a.text())).toEqual(['projeto-um', 'projeto-dois'])
    expect(wrapper.find('.dropdown-item').attributes('href')).toBe('/projects/p1')
    expect(wrapper.find('.color-mode-switch').exists()).toBe(true)
    expect(text).not.toContain('indisponível')
  })

  it('marca Home como ativo em /', () => {
    route.path = '/'
    const wrapper = mount(AppSidebar, { props: { projects }, global: { stubs } })
    const links = wrapper.findAll('.nuxt-link')
    const home = links.find((l) => l.text().includes('Home'))!
    expect(home.attributes('aria-current')).toBe('page')
  })

  it('marca Projetos como ativo em rota de projeto', () => {
    route.path = '/projects/p1/specs/feat'
    const wrapper = mount(AppSidebar, { props: { projects }, global: { stubs } })
    expect(wrapper.find('[data-nav="projects"]').attributes('aria-current')).toBe('page')
  })

  it('emite navigate ao clicar em item de navegação/projeto', async () => {
    route.path = '/'
    const wrapper = mount(AppSidebar, { props: { projects }, global: { stubs } })
    await wrapper.find('.dropdown-item').trigger('click')
    expect(wrapper.emitted('navigate')).toHaveLength(1)
    const home = wrapper.findAll('.nuxt-link').find((l) => l.text().includes('Home'))!
    await home.trigger('click')
    expect(wrapper.emitted('navigate')).toHaveLength(2)
  })

  it('sem projetos mostra estado vazio com link para home', () => {
    route.path = '/'
    const wrapper = mount(AppSidebar, { props: { projects: [] }, global: { stubs } })
    expect(wrapper.text()).toContain('Nenhum projeto registrado')
    expect(wrapper.findAll('.nuxt-link').some((l) => l.text().includes('Adicionar projeto'))).toBe(true)
  })
})
