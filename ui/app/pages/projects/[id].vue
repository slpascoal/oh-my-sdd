<script setup lang="ts">
import type { ProjectSummary, SpecSummary } from '~/composables/useApi'

const route = useRoute()
const id = computed(() => String(route.params.id))
const api = useApi()

interface ProjectDetail {
  project: ProjectSummary
  constitution: { present: boolean, markdown: string | null }
  specs: SpecSummary[]
}

const { data, error, pending } = await useAsyncData(`project-${id.value}`, () =>
  api.get<ProjectDetail>(`/api/projects/${id.value}`)
)

const isChildRoute = computed(() => route.path !== `/projects/${id.value}`)
</script>

<template>
  <NuxtPage v-if="isChildRoute" />
  <div v-else class="space-y-6">
    <div class="flex items-center gap-2 text-sm text-muted">
      <UButton to="/" variant="ghost" size="xs" icon="i-lucide-arrow-left">Projetos</UButton>
    </div>

    <UAlert v-if="error" color="error" variant="subtle" icon="i-lucide-circle-alert" title="Projeto não encontrado" :description="String(error)" />

    <div v-else-if="pending" class="space-y-4">
      <USkeleton class="h-10 w-64" />
      <USkeleton class="h-48 rounded-lg" />
    </div>

    <template v-else-if="data">
      <div class="flex flex-wrap items-start justify-between gap-4">
        <div class="min-w-0">
          <h1 class="text-2xl font-bold tracking-tight">{{ data.project.name }}</h1>
          <p class="mt-1 truncate text-xs text-muted">{{ data.project.path }}</p>
        </div>
        <UButton :to="`/projects/${id}/review`" icon="i-lucide-sliders-horizontal" variant="soft">
          Configurar review
        </UButton>
      </div>

      <section class="space-y-3">
        <h2 class="text-lg font-semibold">Constitution</h2>
        <UCard v-if="data.constitution.present && data.constitution.markdown">
          <MarkdownView :source="data.constitution.markdown" />
        </UCard>
        <UAlert v-else color="neutral" variant="subtle" icon="i-lucide-file-x" title="Sem constitution.md neste projeto" />
      </section>

      <section class="space-y-3">
        <h2 class="text-lg font-semibold">
          Specs
          <span class="ml-1 text-sm font-normal text-muted">({{ data.specs.length }})</span>
        </h2>
        <div v-if="data.specs.length" class="grid gap-4 md:grid-cols-2">
          <SpecCard v-for="s in data.specs" :key="s.slug" :spec="s" :project-id="id" />
        </div>
        <UAlert v-else color="neutral" variant="subtle" icon="i-lucide-file-search" title="Nenhuma spec criada neste projeto" />
      </section>
    </template>
  </div>
</template>
