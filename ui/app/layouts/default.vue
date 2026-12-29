<script setup lang="ts">
import type { ProjectSummary } from '~/composables/useApi'
import AppSidebar from '~/components/AppSidebar.vue'

const api = useApi()
const route = useRoute()

const { data } = await useAsyncData('sidebar-projects', () =>
  api.get<{ projects: ProjectSummary[] }>('/api/projects')
)

const projects = computed(() => (data.value?.projects ?? []).map((p) => ({ id: p.id, name: p.name })))
const mobileOpen = ref(false)

watch(
  () => route.fullPath,
  () => {
    mobileOpen.value = false
  }
)
</script>

<template>
  <div class="flex min-h-screen bg-default text-default">
    <div class="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-default lg:flex">
      <AppSidebar :projects="projects" />
    </div>

    <header class="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-default bg-default/80 px-4 backdrop-blur lg:hidden">
      <NuxtLink to="/" class="flex items-center gap-2 font-semibold tracking-tight">
        <UIcon name="i-lucide-file-check-2" class="size-5 text-primary" />
        <span>oh-my-sdd</span>
      </NuxtLink>
      <UButton icon="i-lucide-menu" variant="ghost" color="neutral" aria-label="Abrir menu" @click="mobileOpen = true" />
    </header>

    <USlideover v-model:open="mobileOpen" side="left" :ui="{ content: 'max-w-xs w-64' }">
      <template #content>
        <AppSidebar :projects="projects" @navigate="mobileOpen = false" />
      </template>
    </USlideover>

    <main class="min-w-0 flex-1 py-8">
      <UContainer>
        <slot />
      </UContainer>
    </main>
  </div>
</template>
