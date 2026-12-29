import { computed, nextTick, reactive, ref, watch } from 'vue'
import { h } from 'vue'

Object.assign(globalThis, { computed, nextTick, reactive, ref, watch })

export { h }

export const commonStubs = {
  UCard: { template: '<div class="ucard"><slot name="header" /><slot /></div>' },
  UAlert: { props: ['title', 'description'], template: '<div class="ualert" :data-title="title">{{ title }}</div>' },
  UBadge: { template: '<span class="ubadge"><slot /></span>' },
  UIcon: { template: '<i class="uicon" />' },
  USkeleton: { template: '<div class="uskeleton" />' },
  UButton: {
    props: ['to', 'loading', 'disabled', 'icon'],
    emits: ['click'],
    template: '<button class="ubutton" :data-to="to" :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
  },
  USwitch: {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<input class="uswitch" type="checkbox" :checked="modelValue" @change="$emit(\'update:modelValue\', $event.target.checked)" />',
  },
  UInput: {
    props: ['modelValue', 'modelModifiers'],
    emits: ['update:modelValue'],
    render() {
      return h('input', {
        class: 'uinput',
        value: this.modelValue,
        onInput: (e: Event) => {
          const target = e.target as HTMLInputElement
          this.$emit('update:modelValue', this.modelModifiers?.number ? Number(target.value) : target.value)
        },
      })
    },
  },
  USelect: {
    props: ['modelValue', 'items'],
    emits: ['update:modelValue'],
    computed: {
      normalized() {
        const items = (this as unknown as { items: (string | { label: string; value: string })[] }).items ?? []
        return items.map((i) => (typeof i === 'string' ? { label: i, value: i } : i))
      },
    },
    template: '<select class="uselect" :value="modelValue" @change="$emit(\'update:modelValue\', $event.target.value)"><option v-for="i in normalized" :key="i.value" :value="i.value">{{ i.label }}</option></select>',
  },
}
