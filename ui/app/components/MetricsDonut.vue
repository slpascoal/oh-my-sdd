<script setup lang="ts">
const props = withDefaults(defineProps<{ percent: number; label?: string }>(), { label: 'Progresso' })

const clamped = computed(() => Math.max(0, Math.min(100, Math.round(props.percent || 0))))
const radius = 42
const circumference = 2 * Math.PI * radius
const dash = computed(() => (circumference * clamped.value) / 100)
</script>

<template>
  <div class="flex flex-col items-center gap-2">
    <svg viewBox="0 0 100 100" class="size-28" role="img" :aria-label="`${label}: ${clamped}%`">
      <circle
        cx="50"
        cy="50"
        :r="radius"
        fill="none"
        stroke="currentColor"
        stroke-width="10"
        class="text-muted opacity-25"
      />
      <circle
        cx="50"
        cy="50"
        :r="radius"
        fill="none"
        stroke="currentColor"
        stroke-width="10"
        stroke-linecap="round"
        class="text-primary transition-all"
        :stroke-dasharray="`${dash} ${circumference - dash}`"
        transform="rotate(-90 50 50)"
      />
      <text x="50" y="55" text-anchor="middle" class="fill-current text-base font-semibold">{{ clamped }}%</text>
    </svg>
    <span class="text-xs text-muted">{{ label }}</span>
  </div>
</template>
