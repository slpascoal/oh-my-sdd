<script setup lang="ts">
import type { ReviewConfig, ReviewConfigResponse } from '~/composables/useApi'

const route = useRoute()
const id = computed(() => String(route.params.id))
const api = useApi()
const toast = useToast()

const { data, error, pending, refresh } = await useAsyncData(`review-config-${id.value}`, () =>
  api.get<ReviewConfigResponse>(`/api/projects/${id.value}/review-config`)
)

const errors = ref<string[]>([])
const saving = ref(false)

async function save(config: ReviewConfig) {
  errors.value = []
  saving.value = true
  try {
    await api.put(`/api/projects/${id.value}/review-config`, { config })
    await refresh()
    toast.add({ title: 'Configuração de review salva', color: 'success' })
  } catch (err: unknown) {
    const e = err as { statusCode?: number, data?: { errors?: string[] } }
    const serverError = e?.statusCode === 500
    errors.value = e?.data?.errors?.length ? e.data.errors : ['Falha ao salvar a configuração']
    toast.add({ title: serverError ? 'Falha ao gravar a configuração' : 'Configuração inválida', color: 'error' })
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="space-y-6">
    <div class="flex items-center gap-2 text-sm text-muted">
      <UButton :to="`/projects/${id}`" variant="ghost" size="xs" icon="i-lucide-arrow-left">Projeto</UButton>
    </div>

    <div>
      <h1 class="text-2xl font-bold tracking-tight">Configuração de review</h1>
      <p class="mt-1 text-sm text-muted">
        Edita .oh-my-sdd/config/review.json do projeto — mesmo contrato usado por <code>oh-my-sdd review run</code>.
      </p>
    </div>

    <UAlert v-if="error" color="error" variant="subtle" icon="i-lucide-circle-alert" title="Não foi possível carregar a config" :description="String(error)" />

    <div v-else-if="pending" class="space-y-4">
      <USkeleton class="h-64 rounded-lg" />
      <USkeleton class="h-32 rounded-lg" />
    </div>

    <template v-else-if="data">
      <UAlert
        v-if="errors.length"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        title="Erros de validação"
        :description="errors.join(' · ')"
      />
      <ReviewConfigForm :initial="data.config" :source="data.source" :invalid="data.invalid" :saving="saving" @save="save" />
    </template>
  </div>
</template>
