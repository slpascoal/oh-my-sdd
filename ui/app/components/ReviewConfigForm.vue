<script setup lang="ts">
import type { ReviewConfig } from '~/composables/useApi'

const props = defineProps<{ initial: ReviewConfig, source: string, invalid?: boolean, saving?: boolean }>()
const emit = defineEmits<{ save: [config: ReviewConfig] }>()

const PERSONAS = [
  'code-reviewer',
  'security-auditor',
  'performance-engineer',
  'backend-architect',
  'test-engineer',
  'debugger',
]

const form = reactive<ReviewConfig>({
  enabled: props.initial.enabled,
  alwaysRun: props.initial.alwaysRun,
  reviewers: props.initial.reviewers.map((r) => ({ ...r })),
  options: { ...props.initial.options },
})

function reset(config: ReviewConfig) {
  form.enabled = config.enabled
  form.alwaysRun = config.alwaysRun
  form.reviewers = config.reviewers.map((r) => ({ ...r }))
  form.options = { ...config.options }
}

watch(() => props.initial, (next) => { if (next) reset(next) }, { deep: true })

function addReviewer() {
  form.reviewers.push({ model: '', persona: 'code-reviewer' })
}

function removeReviewer(index: number) {
  form.reviewers.splice(index, 1)
}

function submit() {
  emit('save', JSON.parse(JSON.stringify(form)) as ReviewConfig)
}
</script>

<template>
  <div class="space-y-4">
    <UAlert v-if="source === 'default' && !invalid" color="neutral" variant="subtle" icon="i-lucide-info" title="review.json ainda não existe — usando padrão desabilitado" />
    <UAlert v-if="invalid" color="warning" variant="subtle" icon="i-lucide-triangle-alert" title="review.json atual está inválido — salve uma config válida para corrigir (o arquivo anterior é preservado em review.json.bak)" />

    <UCard>
      <div class="space-y-4">
        <div class="flex items-center justify-between gap-4">
          <div>
            <p class="font-medium">Ativar review multi-modelo</p>
            <p class="text-xs text-muted">enabled — sem isso o council não roda</p>
          </div>
          <USwitch v-model="form.enabled" aria-label="Ativar review" />
        </div>
        <div class="flex items-center justify-between gap-4">
          <div>
            <p class="font-medium">Revisar sempre</p>
            <p class="text-xs text-muted">alwaysRun — roda automático no fim de implementações MEDIUM/LARGE</p>
          </div>
          <USwitch v-model="form.alwaysRun" aria-label="Revisar sempre" />
        </div>
        <div class="flex items-center justify-between gap-4">
          <div>
            <p class="font-medium">Grounding anti-alucinação</p>
            <p class="text-xs text-muted">valida citações path:line contra o fonte real</p>
          </div>
          <USwitch v-model="form.options.grounding" aria-label="Grounding" />
        </div>
        <div class="flex items-center justify-between gap-4">
          <div>
            <p class="font-medium">Paralelismo máximo</p>
            <p class="text-xs text-muted">maxParallel — seats concorrentes (1 a 8)</p>
          </div>
          <UInput v-model.number="form.options.maxParallel" type="number" min="1" max="8" class="w-24" aria-label="Paralelismo máximo" />
        </div>
        <div class="flex items-center justify-between gap-4">
          <div>
            <p class="font-medium">Quorum</p>
            <p class="text-xs text-muted">veto — qualquer seat válido com CHANGES_REQUESTED bloqueia</p>
          </div>
          <UBadge color="neutral" variant="subtle">veto</UBadge>
        </div>
      </div>
    </UCard>

    <UCard>
      <template #header>
        <div class="flex items-center justify-between">
          <span class="font-semibold">Revisores ({{ form.reviewers.length }})</span>
          <UButton size="xs" variant="soft" icon="i-lucide-plus" @click="addReviewer">Adicionar revisor</UButton>
        </div>
      </template>
      <div v-if="form.reviewers.length" class="space-y-3">
        <div v-for="(r, i) in form.reviewers" :key="i" class="flex flex-col gap-2 sm:flex-row sm:items-center">
          <UInput v-model="r.model" class="flex-1" placeholder="id do modelo (ex: claude-glm-5.4[1m])" :aria-label="`Modelo do revisor ${i + 1}`" />
          <USelect v-model="r.persona" :items="PERSONAS" class="sm:w-56" :aria-label="`Persona do revisor ${i + 1}`" />
          <UButton icon="i-lucide-trash-2" size="sm" variant="ghost" color="error" aria-label="Remover revisor" @click="removeReviewer(i)" />
        </div>
      </div>
      <p v-else class="text-sm text-dimmed">Nenhum revisor configurado.</p>
    </UCard>

    <div class="flex justify-end">
      <UButton :loading="saving" :disabled="saving" icon="i-lucide-save" @click="submit">Salvar configuração</UButton>
    </div>
  </div>
</template>
