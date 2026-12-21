<template>
  <div class="min-h-screen bg-default text-default">
    <header class="sticky top-0 z-20 border-b border-default bg-default/80 backdrop-blur">
      <UContainer class="flex h-14 items-center justify-between gap-4">
        <NuxtLink to="/" class="flex items-center gap-2 font-semibold tracking-tight">
          <UIcon name="i-lucide-file-check-2" class="size-5 text-primary" />
          <span>oh-my-sdd</span>
        </NuxtLink>
        <nav class="flex items-center gap-2">
          <UButton to="/" variant="ghost" color="neutral" size="sm" icon="i-lucide-folder-kanban">
            Projetos
          </UButton>
          <UColorModeSwitch />
        </nav>
      </UContainer>
    </header>
    <main class="py-8">
      <UContainer>
        <slot />
      </UContainer>
    </main>
  </div>
</template>
