import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import ProjectCard from '~/components/ProjectCard.vue'
import { commonStubs } from './setup'

const project = {
  id: 'abc',
  name: 'meu-projeto',
  path: '/home/u/meu-projeto',
  available: true,
  hasConstitution: true,
  specCount: 3,
  lastSeenAt: '2026-12-21T12:00:00.000Z',
}

describe('ProjectCard', () => {
  it('renderiza nome, path, badges, timestamp e link de abertura', () => {
    const wrapper = mount(ProjectCard, { props: { project }, global: { stubs: commonStubs } })
    expect(wrapper.text()).toContain('meu-projeto')
    expect(wrapper.text()).toContain('/home/u/meu-projeto')
    expect(wrapper.text()).toContain('constitution')
    expect(wrapper.text()).toContain('3 specs')
    expect(wrapper.text()).toContain('visto em')
    expect(wrapper.find('[data-to="/projects/abc"]').exists()).toBe(true)
  })

  it('projeto indisponível mostra badge e esconde Abrir', () => {
    const wrapper = mount(ProjectCard, {
      props: { project: { ...project, available: false, hasConstitution: false, specCount: 0 } },
      global: { stubs: commonStubs },
    })
    expect(wrapper.text()).toContain('indisponível')
    expect(wrapper.find('[data-to="/projects/abc"]').exists()).toBe(false)
  })

  it('emite remove com o id ao clicar no botão de remover', async () => {
    const wrapper = mount(ProjectCard, { props: { project }, global: { stubs: commonStubs } })
    const removeBtn = wrapper.find('button[aria-label="Remover projeto"]')
    await removeBtn.trigger('click')
    expect(wrapper.emitted('remove')?.[0]).toEqual(['abc'])
  })

  it('singulariza 1 spec', () => {
    const wrapper = mount(ProjectCard, { props: { project: { ...project, specCount: 1 } }, global: { stubs: commonStubs } })
    expect(wrapper.text()).toContain('1 spec')
  })
})
