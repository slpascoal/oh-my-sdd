<script setup lang="ts">
import type { ProjectSummary, SpecSummary } from '~/composables/useApi'
import SpecCard from '~/components/SpecCard.vue'
import ProjectCard from '~/components/ProjectCard.vue'
import MarkdownView from '~/components/MarkdownView.vue'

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

const VIEW_STORAGE_KEY = 'oh-my-sdd:spec-view'

function loadViewMode(): 'grid' | 'list' {
  try {
    return localStorage.getItem(VIEW_STORAGE_KEY) === 'list' ? 'list' : 'grid'
  } catch {
    return 'grid'
  }
}

const viewMode = ref<'grid' | 'list'>(loadViewMode())
const phaseFilter = ref('all')
const verdictFilter = ref('all')
const sortBy = ref<'name' | 'progress'>('name')

watch(viewMode, (next) => {
  try {
    localStorage.setItem(VIEW_STORAGE_KEY, next)
  } catch {
    /* preferência apenas de conveniência */
  }
})

const specs = computed(() => data.value?.specs ?? [])

const phaseOptions = computed(() => [
  { label: 'Todas as fases', value: 'all' },
  ...Array.from(new Set(specs.value.map((s) => s.phase))).map((phase) => ({ label: phase, value: phase })),
])

const verdictOptions = computed(() => {
  const values = new Set(specs.value.map((s) => s.verdict ?? 'none'))
  return [
    { label: 'Todos os vereditos', value: 'all' },
    ...Array.from(values).map((verdict) => ({ label: verdict === 'none' ? 'Sem review' : verdict, value: verdict })),
  ]
})

const sortOptions = [
  { label: 'Nome', value: 'name' },
  { label: 'Progresso', value: 'progress' },
]

const filteredSpecs = computed(() => {
  const list = specs.value.filter((s) => {
    const matchesPhase = phaseFilter.value === 'all' || s.phase === phaseFilter.value
    const matchesVerdict = verdictFilter.value === 'all' || (s.verdict ?? 'none') === verdictFilter.value
    return matchesPhase && matchesVerdict
  })
  return [...list].sort((a, b) => {
    if (sortBy.value === 'progress') {
      const pa = a.tasksTotal ? a.tasksDone / a.tasksTotal : 0
      const pb = b.tasksTotal ? b.tasksDone / b.tasksTotal : 0
      if (pb !== pa) return pb - pa
    }
    return a.slug.localeCompare(b.slug)
  })
})

function specPath(slug: string) {
  return `/projects/${encodeURIComponent(id.value)}/specs/${encodeURIComponent(slug)}`
}

function clearFilters() {
  phaseFilter.value = 'all'
  verdictFilter.value = 'all'
  sortBy.value = 'name'
}

const pathInput = ref('')
const addError = ref<string | null>(null)
const adding = ref(false)
const toast = useToast()

async function addProject() {
  addError.value = null
  const path = pathInput.value.trim()
  if (!path) return
  adding.value = true
  try {
    await api.post('/api/projects', { path })
    pathInput.value = ''
    toast.add({ title: 'Projeto adicionado', color: 'success' })
  } catch (err: unknown) {
    const e = err as { data?: { error?: string; message?: string }; message?: string }
    addError.value = e?.data?.error || e?.data?.message || e?.message || 'Falha ao adicionar projeto'
  } finally {
    adding.value = false
  }
}

async function removeProject(projectId: string) {
  try {
    await api.del(`/api/projects/${encodeURIComponent(projectId)}`)
    toast.add({ title: 'Projeto removido', color: 'neutral' })
  } catch {
    toast.add({ title: 'Falha ao remover o projeto', color: 'error' })
  }
}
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

        <template v-if="data.specs.length">
          <div class="flex flex-wrap items-center gap-2">
            <div class="flex items-center gap-1">
              <UButton
                size="xs"
                icon="i-lucide-layout-grid"
                aria-label="Visualização em grade"
                :aria-pressed="viewMode === 'grid'"
                :variant="viewMode === 'grid' ? 'solid' : 'ghost'"
                :color="viewMode === 'grid' ? 'primary' : 'neutral'"
                @click="viewMode = 'grid'"
              >
                Grade
              </UButton>
              <UButton
                size="xs"
                icon="i-lucide-list"
                aria-label="Visualização em lista"
                :aria-pressed="viewMode === 'list'"
                :variant="viewMode === 'list' ? 'solid' : 'ghost'"
                :color="viewMode === 'list' ? 'primary' : 'neutral'"
                @click="viewMode = 'list'"
              >
                Lista
              </UButton>
            </div>
            <USelect v-model="phaseFilter" :items="phaseOptions" aria-label="Filtrar por fase" class="w-44" />
            <USelect v-model="verdictFilter" :items="verdictOptions" aria-label="Filtrar por veredito" class="w-44" />
            <USelect v-model="sortBy" :items="sortOptions" aria-label="Ordenar specs" class="w-36" />
          </div>

          <div v-if="filteredSpecs.length && viewMode === 'grid'" class="grid gap-4 md:grid-cols-2">
            <SpecCard v-for="s in filteredSpecs" :key="s.slug" :spec="s" :project-id="id" />
          </div>

          <div v-else-if="filteredSpecs.length" class="spec-list divide-y divide-default rounded-lg border border-default">
            <NuxtLink
              v-for="s in filteredSpecs"
              :key="s.slug"
              :to="specPath(s.slug)"
              class="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm transition hover:bg-elevated"
            >
              <span class="min-w-0 flex-1">
                <span class="block truncate font-semibold">{{ s.slug }}</span>
                <span v-if="s.pedido" class="mt-0.5 block truncate text-xs text-muted">{{ s.pedido }}</span>
              </span>
              <span class="flex shrink-0 items-center gap-1.5 text-xs">
                <UBadge color="neutral" variant="subtle" size="sm">{{ s.phase }}</UBadge>
                <UBadge color="neutral" variant="subtle" size="sm">{{ s.tasksDone }}/{{ s.tasksTotal }} tarefas</UBadge>
                <UBadge
                  v-if="s.verdict"
                  :color="s.verdict === 'APPROVE' ? 'success' : 'error'"
                  variant="subtle"
                  size="sm"
                >
                  {{ s.verdict }}
                </UBadge>
              </span>
            </NuxtLink>
          </div>

          <div v-else class="rounded-lg border border-dashed border-default p-6 text-center">
            <UIcon name="i-lucide-filter-x" class="mx-auto size-6 text-dimmed" />
            <p class="mt-2 text-sm text-muted">Nenhuma spec corresponde aos filtros</p>
            <UButton class="mt-3" size="xs" variant="soft" icon="i-lucide-x" @click="clearFilters">
              Limpar filtros
            </UButton>
          </div>
        </template>

        <UAlert v-else color="neutral" variant="subtle" icon="i-lucide-file-search" title="Nenhuma spec criada neste projeto" />
      </section>
    </template>
  </div>
</template>
