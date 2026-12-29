<script setup lang="ts">
import type { SpecSummary } from '~/composables/useApi'

defineProps<{ spec: SpecSummary; projectId: string }>()

const phaseColor = (phase: string) => {
  if (phase === 'done') return 'success'
  if (phase === 'implement') return 'info'
  return 'warning'
}
</script>

<template>
  <NuxtLink
    :to="`/projects/${projectId}/specs/${spec.slug}`"
    class="block rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    :aria-label="`Abrir spec ${spec.slug}`"
  >
    <UCard class="transition hover:ring-2 hover:ring-primary/40">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <h3 class="truncate font-semibold">{{ spec.slug }}</h3>
          <p v-if="spec.pedido" class="mt-1 line-clamp-2 text-sm text-muted">{{ spec.pedido }}</p>
          <p v-else class="mt-1 text-sm text-dimmed">sem resumo de intenção</p>
        </div>
        <div class="flex shrink-0 flex-col items-end gap-1.5">
          <UBadge :color="phaseColor(spec.phase)" variant="subtle" size="sm">{{ spec.phase }}</UBadge>
          <UBadge v-if="spec.verdict" :color="spec.verdict === 'APPROVE' ? 'success' : 'error'" variant="subtle" size="sm">
            {{ spec.verdict }}
          </UBadge>
        </div>
      </div>
      <div class="mt-3 flex items-center gap-2 text-xs text-muted">
        <UIcon name="i-lucide-list-checks" class="size-3.5" />
        <span>{{ spec.tasksDone }}/{{ spec.tasksTotal }} tarefas</span>
      </div>
    </UCard>
  </NuxtLink>
</template>
