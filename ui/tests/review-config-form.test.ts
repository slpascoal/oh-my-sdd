import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import ReviewConfigForm from '~/components/ReviewConfigForm.vue'
import { commonStubs } from './setup'

const baseConfig = {
  enabled: true,
  alwaysRun: false,
  reviewers: [
    { model: 'm1', persona: 'code-reviewer' },
    { model: 'm2', persona: 'security-auditor' },
  ],
  options: { maxParallel: 4, quorum: 'veto', grounding: true },
}

function mountForm(overrides: Record<string, unknown> = {}) {
  return mount(ReviewConfigForm, {
    props: { initial: baseConfig, source: 'file', invalid: false, saving: false, ...overrides },
    global: { stubs: commonStubs },
  })
}

describe('ReviewConfigForm', () => {
  it('renderiza revisores iniciais e personas no select', () => {
    const wrapper = mountForm()
    expect(wrapper.findAll('input.uinput').filter((i) => (i.element as HTMLInputElement).value.startsWith('m'))).toHaveLength(2)
    const options = wrapper.find('select.uselect').findAll('option').map((o) => o.text())
    expect(options).toEqual([
      'code-reviewer',
      'security-auditor',
      'performance-engineer',
      'backend-architect',
      'test-engineer',
      'debugger',
    ])
  })

  it('mostra alerta de inexistente só quando source default e não inválido', () => {
    const missing = mountForm({ source: 'default', invalid: false })
    expect(missing.text()).toContain('review.json ainda não existe')
    const invalid = mountForm({ source: 'default', invalid: true })
    expect(invalid.text()).toContain('review.json atual está inválido')
    expect(invalid.text()).not.toContain('ainda não existe')
  })

  it('adiciona e remove revisores', async () => {
    const wrapper = mountForm()
    const addBtn = wrapper.findAll('button').find((b) => b.text().includes('Adicionar revisor'))!
    await addBtn.trigger('click')
    expect(wrapper.findAll('select.uselect')).toHaveLength(3)
    const removeBtns = wrapper.findAll('button').filter((b) => b.attributes('aria-label') === 'Remover revisor')
    await removeBtns[0].trigger('click')
    expect(wrapper.findAll('select.uselect')).toHaveLength(2)
  })

  it('cada revisor tem botão de lixeira; remover um e salvar emite sem o removido', async () => {
    const wrapper = mountForm()
    const removeBtns = wrapper.findAll('button').filter((b) => b.attributes('aria-label') === 'Remover revisor')
    expect(removeBtns).toHaveLength(2)
    await removeBtns[0].trigger('click')
    expect(wrapper.findAll('button').filter((b) => b.attributes('aria-label') === 'Remover revisor')).toHaveLength(1)
    const saveBtn = wrapper.findAll('button').find((b) => b.text().includes('Salvar configuração'))!
    await saveBtn.trigger('click')
    const emitted = wrapper.emitted('save')?.[0]?.[0] as typeof baseConfig
    expect(emitted.reviewers).toEqual([{ model: 'm2', persona: 'security-auditor' }])
  })

  it('remover todos os revisores e salvar emite lista vazia', async () => {
    const wrapper = mountForm()
    let removeBtns = wrapper.findAll('button').filter((b) => b.attributes('aria-label') === 'Remover revisor')
    await removeBtns[0].trigger('click')
    removeBtns = wrapper.findAll('button').filter((b) => b.attributes('aria-label') === 'Remover revisor')
    await removeBtns[0].trigger('click')
    expect(wrapper.findAll('button').filter((b) => b.attributes('aria-label') === 'Remover revisor')).toHaveLength(0)
    const saveBtn = wrapper.findAll('button').find((b) => b.text().includes('Salvar configuração'))!
    await saveBtn.trigger('click')
    const emitted = wrapper.emitted('save')?.[0]?.[0] as typeof baseConfig
    expect(emitted.reviewers).toEqual([])
  })

  it('submit emite cópia da config atual (incluindo maxParallel numérico)', async () => {
    const wrapper = mountForm()
    const maxInput = wrapper.findAll('input.uinput').find((i) => (i.element as HTMLInputElement).type === 'number')!
    await maxInput.setValue('7')
    const saveBtn = wrapper.findAll('button').find((b) => b.text().includes('Salvar configuração'))!
    await saveBtn.trigger('click')
    const emitted = wrapper.emitted('save')?.[0]?.[0] as typeof baseConfig
    expect(emitted.enabled).toBe(true)
    expect(emitted.options.maxParallel).toBe(7)
    expect(emitted.reviewers).toHaveLength(2)
    expect(emitted).not.toBe(baseConfig)
  })

  it('reseta o form quando a prop initial muda (após refresh do servidor)', async () => {
    const wrapper = mountForm()
    await wrapper.setProps({
      initial: { ...baseConfig, enabled: false, reviewers: [{ model: 'novo', persona: 'test-engineer' }] },
    })
    const modelValues = wrapper.findAll('input.uinput').filter((i) => (i.element as HTMLInputElement).type !== 'number').map((i) => (i.element as HTMLInputElement).value)
    expect(modelValues).toEqual(['novo'])
  })

  it('botão salvar fica desabilitado quando saving=true', () => {
    const wrapper = mountForm({ saving: true })
    const saveBtn = wrapper.findAll('button').find((b) => b.text().includes('Salvar configuração'))!
    expect(saveBtn.attributes('disabled')).toBeDefined()
  })
})
