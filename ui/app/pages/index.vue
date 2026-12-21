<script setup lang="ts">
import type { ProjectSummary } from '~/composables/useApi'

const api = useApi()
const { data, error, pending, refresh } = await useAsyncData('projects', () =>
  api.get<{ projects: ProjectSummary[] }>('/api/projects')
)

const pathInput = ref('')
const addError = ref<string | null>(null)
const adding = ref(false)
const toast = useToast()

const projects = computed(() => data.value?.projects ?? [])

async function addProject() {
  addError.value = null
  const path = pathInput.value.trim()
  if (!path) return
  adding.value = true
  try {
    await api.post('/api/projects', { path })
    pathInput.value = ''
    await refresh()
    toast.add({ title: 'Projeto adicionado', color: 'success' })
  } catch (err: unknown) {
    const e = err as { data?: { error?: string; message?: string }; message?: string }
    addError.value = e?.data?.error || e?.data?.message || e?.message || 'Falha ao adicionar projeto'
  } finally {
    adding.value = false
  }
}

async function removeProject(id: string) {
  try {
    await api.del(`/api/projects/${id}`)
    await refresh()
    toast.add({ title: 'Projeto removido', color: 'neutral' })
  } catch {
    toast.add({ title: 'Falha ao remover o projeto', color: 'error' })
  }
}
</script>

<template>
  <div class="space-y-6">
    <div>
      <h1 class="text-2xl font-bold tracking-tight">Projetos</h1>
      <p class="mt-1 text-sm text-muted">
        Projetos SDD registrados. A interface lê constitutions, specs e configura o review de cada projeto.
      </p>
    </div>

    <UCard>
      <form class="flex flex-col gap-2 sm:flex-row" @submit.prevent="addProject">
        <UInput
          v-model="pathInput"
          class="flex-1"
          icon="i-lucide-folder-plus"
          placeholder="/caminho/do/projeto (com .oh-my-sdd/)"
          aria-label="Caminho do projeto"
        />
        <UButton type="submit" :loading="adding" icon="i-lucide-plus">Adicionar</UButton>
      </form>
      <UAlert v-if="addError" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="addError" class="mt-3" />
    </UCard>

    <UAlert v-if="error" color="error" variant="subtle" icon="i-lucide-server-off" title="API local indisponível" :description="String(error)" />

    <div v-else-if="pending" class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <USkeleton v-for="n in 3" :key="n" class="h-32 rounded-lg" />
    </div>

    <div v-else-if="!projects.length" class="rounded-lg border border-dashed border-default p-10 text-center">
      <UIcon name="i-lucide-folder-search" class="mx-auto size-8 text-dimmed" />
      <p class="mt-3 text-sm text-muted">Nenhum projeto registrado ainda.</p>
      <p class="mt-1 text-xs text-dimmed">Adicione um path acima ou abra o Claude Code num projeto com .oh-my-sdd/.</p>
    </div>

    <div v-else class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <ProjectCard v-for="p in projects" :key="p.id" :project="p" @remove="removeProject" />
    </div>
  </div>
</template>
