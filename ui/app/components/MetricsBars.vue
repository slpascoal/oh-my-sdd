<script setup lang="ts">
const props = withDefaults(
  defineProps<{ items: { label: string; value: number; color?: string }[]; unit?: string }>(),
  { unit: '' }
)

const max = computed(() => Math.max(1, ...props.items.map((i) => i.value)))

const colorClass: Record<string, string> = {
  primary: 'bg-primary',
  error: 'bg-error',
  warning: 'bg-warning',
  success: 'bg-success',
  neutral: 'bg-neutral',
}

function barWidth(value: number) {
  return `${Math.round((value / max.value) * 100)}%`
}

function barColor(color?: string) {
  return colorClass[color ?? 'primary'] ?? 'bg-primary'
}
</script>

<template>
  <div v-if="items.length" class="space-y-2.5">
    <div v-for="item in items" :key="item.label" class="space-y-1">
      <div class="flex items-center justify-between gap-2 text-xs">
        <span class="truncate text-muted">{{ item.label }}</span>
        <span class="shrink-0 font-medium tabular-nums">{{ item.value }}{{ unit ? ` ${unit}` : '' }}</span>
      </div>
      <div class="h-2 w-full overflow-hidden rounded-full bg-elevated">
        <div
          data-bar
          class="h-full rounded-full transition-all"
          :class="barColor(item.color)"
          :style="{ width: barWidth(item.value) }"
        />
      </div>
    </div>
  </div>
  <p v-else class="text-sm text-dimmed">sem dados</p>
</template>
