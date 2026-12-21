<script setup lang="ts">
import type { ProjectSummary } from '~/composables/useApi'

const props = defineProps<{ project: ProjectSummary }>()
const emit = defineEmits<{ remove: [id: string] }>()

const canOpen = computed(() => props.project.available)
</script>

<template>
  <UCard :class="!project.available ? 'opacity-70' : ''">
    <div class="flex items-start justify-between gap-4">
      <div class="min-w-0">
        <div class="flex items-center gap-2">
          <UIcon
            :name="project.available ? 'i-lucide-folder' : 'i-lucide-folder-x'"
            class="size-4"
            :class="project.available ? 'text-primary' : 'text-dimmed'"
          />
          <h3 class="truncate font-semibold">{{ project.name }}</h3>
        </div>
        <p class="mt-1 truncate text-xs text-muted">{{ project.path }}</p>
        <p v-if="project.lastSeenAt" class="mt-0.5 text-xs text-dimmed">
          visto em {{ new Date(project.lastSeenAt).toLocaleString('pt-BR') }}
        </p>
        <div class="mt-3 flex flex-wrap items-center gap-1.5">
          <UBadge v-if="!project.available" color="warning" variant="subtle" size="sm">
            indisponível
          </UBadge>
          <UBadge v-if="project.hasConstitution" color="success" variant="subtle" size="sm">
            constitution
          </UBadge>
          <UBadge color="neutral" variant="subtle" size="sm">
            {{ project.specCount }} spec{{ project.specCount === 1 ? '' : 's' }}
          </UBadge>
        </div>
      </div>
      <div class="flex shrink-0 items-center gap-1">
        <UButton
          v-if="canOpen"
          :to="`/projects/${project.id}`"
          icon="i-lucide-arrow-right"
          size="sm"
          variant="soft"
        >
          Abrir
        </UButton>
        <UButton
          icon="i-lucide-trash-2"
          size="sm"
          variant="ghost"
          color="error"
          aria-label="Remover projeto"
          @click="emit('remove', project.id)"
        />
      </div>
    </div>
  </UCard>
</template>
