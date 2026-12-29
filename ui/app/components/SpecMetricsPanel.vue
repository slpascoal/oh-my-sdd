<script setup lang="ts">
import type { SpecMetrics } from '~/composables/useApi'
import MetricsDonut from '~/components/MetricsDonut.vue'
import MetricsBars from '~/components/MetricsBars.vue'
import MetricsTimeline from '~/components/MetricsTimeline.vue'

const props = defineProps<{ metrics: SpecMetrics }>()

function formatMs(ms: number | null) {
  if (ms === null || !Number.isFinite(ms) || ms < 0) return '—'
  if (ms < 1000) return `${Math.round(ms)} ms`
  const totalSeconds = Math.round(ms / 1000)
  if (totalSeconds < 60) return `${totalSeconds} s`
  const totalMinutes = Math.floor(totalSeconds / 60)
  if (totalMinutes < 60) return `${totalMinutes} min`
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  return minutes ? `${hours} h ${minutes} min` : `${hours} h`
}

const implementationLabel = computed(() => {
  if (!props.metrics.session.present || props.metrics.session.durationMs === null) {
    return 'sem dados de sessão'
  }
  return formatMs(props.metrics.session.durationMs)
})

const reviewDurationLabel = computed(() => {
  if (!props.metrics.review.present) return 'sem dados'
  return formatMs(props.metrics.review.durationMs)
})

const severityItems = computed(() => {
  const s = props.metrics.review.severity
  return [
    { label: 'Critical', value: s.critical, color: 'error' },
    { label: 'Important', value: s.important, color: 'warning' },
    { label: 'Minor', value: s.minor, color: 'primary' },
    { label: 'Não classificado', value: s.unclassified, color: 'neutral' },
  ]
})

const seatBars = computed(() =>
  props.metrics.review.seats.map((seat) => ({
    label: `${seat.persona} · ${seat.model}`,
    value: seat.findings,
    color: seat.grounded ? 'primary' : 'error',
  }))
)

const artifacts = computed(() => [
  { label: 'spec.md', present: props.metrics.artifacts.spec },
  { label: 'plan.md', present: props.metrics.artifacts.plan },
  { label: 'tasks.md', present: props.metrics.artifacts.tasks },
  { label: 'REVIEW.md', present: props.metrics.artifacts.reviewMd },
])

const roundsLabel = computed(() => {
  const rounds = props.metrics.review.rounds
  return `${rounds} round${rounds === 1 ? '' : 's'}`
})
</script>

<template>
  <div class="space-y-4">
    <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <div class="rounded-lg border border-default p-4">
        <p class="text-xs text-muted">Tempo de implementação</p>
        <p class="mt-1 text-xl font-semibold tabular-nums">{{ implementationLabel }}</p>
        <p v-if="metrics.session.status" class="mt-0.5 text-xs text-dimmed">status: {{ metrics.session.status }}</p>
      </div>
      <div class="rounded-lg border border-default p-4">
        <p class="text-xs text-muted">Duração do review</p>
        <p class="mt-1 text-xl font-semibold tabular-nums">{{ reviewDurationLabel }}</p>
        <p v-if="metrics.review.verdict" class="mt-0.5 text-xs text-dimmed">{{ metrics.review.verdict }}</p>
      </div>
      <div class="rounded-lg border border-default p-4">
        <p class="text-xs text-muted">Progresso das tarefas</p>
        <p class="mt-1 text-xl font-semibold tabular-nums">{{ metrics.tasks.percent }}%</p>
        <p class="mt-0.5 text-xs text-dimmed">{{ metrics.tasks.done }}/{{ metrics.tasks.total }} tarefas</p>
      </div>
      <div class="rounded-lg border border-default p-4">
        <p class="text-xs text-muted">Rounds de review</p>
        <p class="mt-1 text-xl font-semibold tabular-nums">{{ roundsLabel }}</p>
        <p class="mt-0.5 text-xs text-dimmed">{{ metrics.review.findingsTotal }} findings</p>
      </div>
      <div class="rounded-lg border border-default p-4">
        <p class="text-xs text-muted">Rulings</p>
        <p class="mt-1 text-xl font-semibold tabular-nums">{{ metrics.rulings.count }}</p>
        <p class="mt-0.5 text-xs text-dimmed">decisões internas</p>
      </div>
    </div>

    <div class="grid gap-4 lg:grid-cols-2">
      <UCard>
        <template #header>
          <div class="flex items-center gap-2 font-semibold">
            <UIcon name="i-lucide-list-checks" class="size-4 text-primary" />
            Progresso das tarefas
          </div>
        </template>
        <div class="flex flex-wrap items-center gap-6">
          <MetricsDonut :percent="metrics.tasks.percent" label="Progresso de tarefas" />
          <div class="space-y-1 text-sm">
            <p class="font-medium">{{ metrics.tasks.done }} de {{ metrics.tasks.total }} tarefas concluídas</p>
            <p class="text-muted">{{ metrics.tasks.total - metrics.tasks.done }} pendentes</p>
          </div>
        </div>
      </UCard>

      <UCard>
        <template #header>
          <div class="flex items-center gap-2 font-semibold">
            <UIcon name="i-lucide-refresh-cw" class="size-4 text-primary" />
            Retrabalho (review)
          </div>
        </template>
        <div v-if="metrics.review.present" class="space-y-4">
          <div class="flex flex-wrap gap-2 text-xs">
            <span class="rounded-full border border-default px-2.5 py-1">veredito: {{ metrics.review.verdict ?? 'desconhecido' }}</span>
            <span class="rounded-full border border-default px-2.5 py-1">{{ metrics.review.findingsTotal }} findings</span>
            <span class="rounded-full border border-default px-2.5 py-1">{{ metrics.review.invalidSeats }} seat(s) inválido(s)</span>
            <span class="rounded-full border border-default px-2.5 py-1">{{ metrics.review.ungroundedTotal }} ungrounded</span>
            <span class="rounded-full border border-default px-2.5 py-1">{{ roundsLabel }}</span>
          </div>
          <MetricsBars :items="severityItems" unit="findings" />
        </div>
        <p v-else class="text-sm text-dimmed">Sem review registrado</p>
      </UCard>
    </div>

    <UCard>
      <template #header>
        <div class="flex items-center gap-2 font-semibold">
          <UIcon name="i-lucide-cpu" class="size-4 text-primary" />
          Modelos e personas do council
        </div>
      </template>
      <div v-if="metrics.review.seats.length" class="grid gap-4 lg:grid-cols-2">
        <MetricsBars :items="seatBars" unit="findings" />
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs">
            <thead class="text-muted">
              <tr>
                <th class="pb-2 pr-3 font-medium">Modelo</th>
                <th class="pb-2 pr-3 font-medium">Persona</th>
                <th class="pb-2 pr-3 font-medium">Status</th>
                <th class="pb-2 pr-3 font-medium">Veredito</th>
                <th class="pb-2 font-medium">Findings</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="seat in metrics.review.seats" :key="`${seat.model}-${seat.persona}`" class="border-t border-default">
                <td class="py-2 pr-3 font-medium">{{ seat.model }}</td>
                <td class="py-2 pr-3 text-muted">{{ seat.persona }}</td>
                <td class="py-2 pr-3" :class="seat.grounded ? 'text-muted' : 'text-error'">{{ seat.status }}</td>
                <td class="py-2 pr-3">{{ seat.verdict }}</td>
                <td class="py-2 tabular-nums">{{ seat.findings }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <p v-else class="text-sm text-dimmed">sem dados</p>
    </UCard>

    <div class="grid gap-4 lg:grid-cols-2">
      <UCard>
        <template #header>
          <div class="flex items-center gap-2 font-semibold">
            <UIcon name="i-lucide-timer" class="size-4 text-primary" />
            Timeline
          </div>
        </template>
        <MetricsTimeline :items="metrics.timeline" />
      </UCard>

      <UCard>
        <template #header>
          <div class="flex items-center gap-2 font-semibold">
            <UIcon name="i-lucide-files" class="size-4 text-primary" />
            Artefatos
          </div>
        </template>
        <div class="flex flex-wrap gap-2">
          <span
            v-for="artifact in artifacts"
            :key="artifact.label"
            class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs"
            :class="artifact.present ? 'border-success/40 text-success' : 'border-default text-dimmed'"
          >
            <UIcon :name="artifact.present ? 'i-lucide-check' : 'i-lucide-x'" class="size-3.5" />
            {{ artifact.label }}
          </span>
        </div>
      </UCard>
    </div>
  </div>
</template>
