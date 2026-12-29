<script setup lang="ts">
const props = defineProps<{ projects: { id: string; name: string }[] }>()
const emit = defineEmits<{ navigate: [] }>()

const route = useRoute()

const isHome = computed(() => route.path === '/')
const isProjects = computed(() => route.path.startsWith('/projects'))

const projectItems = computed(() =>
  props.projects.map((project) => ({
    label: project.name,
    to: `/projects/${project.id}`,
    onSelect: () => emit('navigate'),
  }))
)
</script>

<template>
  <aside class="flex h-full flex-col gap-4 p-4" aria-label="Navegação principal">
    <NuxtLink to="/" class="flex items-center gap-2 font-semibold tracking-tight" @click="emit('navigate')">
      <UIcon name="i-lucide-file-check-2" class="size-5 text-primary" />
      <span>oh-my-sdd</span>
    </NuxtLink>

    <nav class="flex flex-col gap-1">
      <NuxtLink
        to="/"
        class="flex items-center gap-2 rounded-md px-2.5 py-2 text-sm transition"
        :class="isHome ? 'bg-elevated font-medium text-default' : 'text-muted hover:bg-elevated hover:text-default'"
        :aria-current="isHome ? 'page' : undefined"
        @click="emit('navigate')"
      >
        <UIcon name="i-lucide-house" class="size-4" />
        <span>Home</span>
      </NuxtLink>

      <UDropdownMenu v-if="projects.length" :items="projectItems" :ui="{ content: 'w-64' }">
        <button
          type="button"
          data-nav="projects"
          class="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-sm transition"
          :class="isProjects ? 'bg-elevated font-medium text-default' : 'text-muted hover:bg-elevated hover:text-default'"
          :aria-current="isProjects ? 'page' : undefined"
        >
          <span class="flex items-center gap-2">
            <UIcon name="i-lucide-folder-kanban" class="size-4" />
            <span>Projetos</span>
          </span>
          <UIcon name="i-lucide-chevron-down" class="size-3.5" />
        </button>
      </UDropdownMenu>
      <template v-else>
        <button
          type="button"
          data-nav="projects"
          class="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm transition"
          :class="isProjects ? 'bg-elevated font-medium text-default' : 'text-muted hover:bg-elevated hover:text-default'"
          :aria-current="isProjects ? 'page' : undefined"
        >
          <UIcon name="i-lucide-folder-kanban" class="size-4" />
          <span>Projetos</span>
        </button>
        <div class="rounded-md border border-dashed border-default p-2.5 text-xs">
          <p class="text-muted">Nenhum projeto registrado</p>
          <NuxtLink to="/" class="mt-1 inline-flex text-primary hover:underline" @click="emit('navigate')">
            Adicionar projeto
          </NuxtLink>
        </div>
      </template>
    </nav>

    <div class="mt-auto border-t border-default pt-3">
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs text-muted">Tema</span>
        <UColorModeSwitch aria-label="Alternar tema" />
      </div>
    </div>
  </aside>
</template>
