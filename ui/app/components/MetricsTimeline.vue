<script setup lang="ts">
interface TimelineItem {
  label: string
  start: string
  end: string
}

const props = defineProps<{ items: TimelineItem[] }>()

function formatMs(ms: number) {
  if (!Number.isFinite(ms) || ms < 0) return '—'
  if (ms < 1000) return `${Math.round(ms)} ms`
  const totalSeconds = Math.round(ms / 1000)
  if (totalSeconds < 60) return `${totalSeconds} s`
  const totalMinutes = Math.floor(totalSeconds / 60)
  if (totalMinutes < 60) return `${totalMinutes} min`
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  return minutes ? `${hours} h ${minutes} min` : `${hours} h`
}

function itemDuration(item: TimelineItem) {
  const start = Date.parse(item.start)
  const end = Date.parse(item.end)
  if (!Number.isFinite(start) || !Number.isFinite(end)) return '—'
  return formatMs(end - start)
}

const bounds = computed(() => {
  const starts = props.items.map((i) => Date.parse(i.start)).filter((n) => Number.isFinite(n))
  const ends = props.items.map((i) => Date.parse(i.end)).filter((n) => Number.isFinite(n))
  if (!starts.length || !ends.length) return null
  const min = Math.min(...starts)
  const max = Math.max(...ends)
  return max > min ? { min, max } : null
})

const summary = computed(() =>
  props.items.map((i) => `${i.label}: ${itemDuration(i)}`).join('; ')
)

function barStyle(item: TimelineItem) {
  if (!bounds.value) return { width: '100%', left: '0%' }
  const start = Date.parse(item.start)
  const end = Date.parse(item.end)
  if (!Number.isFinite(start) || !Number.isFinite(end)) return { width: '0%', left: '0%' }
  const total = bounds.value.max - bounds.value.min
  const left = ((start - bounds.value.min) / total) * 100
  const width = Math.max(2, ((end - start) / total) * 100)
  return { left: `${left}%`, width: `${width}%` }
}
</script>

<template>
  <div v-if="items.length" class="space-y-3" role="img" :aria-label="summary">
    <div v-for="item in items" :key="item.label" class="space-y-1">
      <div class="flex items-center justify-between gap-2 text-xs">
        <span class="text-muted">{{ item.label }}</span>
        <span class="font-medium tabular-nums">{{ itemDuration(item) }}</span>
      </div>
      <div class="relative h-2 overflow-hidden rounded-full bg-elevated">
        <div class="absolute top-0 h-full rounded-full bg-primary" :style="barStyle(item)" />
      </div>
    </div>
  </div>
  <p v-else class="text-sm text-dimmed">Sem timeline disponível</p>
</template>
