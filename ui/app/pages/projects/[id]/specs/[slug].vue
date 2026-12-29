<script setup lang="ts">
import type { SpecDetail } from '~/composables/useApi'
import SpecMetricsPanel from '~/components/SpecMetricsPanel.vue'
import MarkdownView from '~/components/MarkdownView.vue'

const route = useRoute()
const router = useRouter()
const id = computed(() => String(route.params.id))
const slug = computed(() => String(route.params.slug))
const api = useApi()

const { data, error, pending } = await useAsyncData(`spec-${id.value}-${slug.value}`, () =>
  api.get<SpecDetail>(`/api/projects/${id.value}/specs/${slug.value}`)
)

const tabs = [
  { key: 'overview', label: 'Visão geral' },
  { key: 'metrics', label: 'Métricas' },
  { key: 'artifacts', label: 'Artefatos' },
] as const

type TabKey = (typeof tabs)[number]['key']

function resolveTab(raw: unknown): TabKey {
  return tabs.some((t) => t.key === raw) ? (raw as TabKey) : 'overview'
}

const activeTab = ref<TabKey>(resolveTab(route.query.tab))

watch(
  () => route.query.tab,
  (next) => {
    activeTab.value = resolveTab(next)
  }
)

function selectTab(tab: TabKey) {
  activeTab.value = tab
  if (route.query.tab !== tab) {
    router.replace({ query: { ...route.query, tab } })
  }
}

const fileTabs = computed(() => {
  if (!data.value) return []
  return [
    { key: 'spec', label: 'spec.md', content: data.value.files.spec },
    { key: 'plan', label: 'plan.md', content: data.value.files.plan },
    { key: 'tasks', label: 'tasks.md', content: data.value.files.tasks },
    { key: 'review', label: 'REVIEW.md', content: data.value.files.reviewMd },
  ]
})

const activeFile = ref('spec')
const activeContent = computed(() => fileTabs.value.find((f) => f.key === activeFile.value)?.content ?? null)
</script>

<template>
  <div class="space-y-6">
    <div class="flex items-center gap-2 text-sm text-muted">
      <UButton :to="`/projects/${id}`" variant="ghost" size="xs" icon="i-lucide-arrow-left">Projeto</UButton>
    </div>

    <UAlert v-if="error" color="error" variant="subtle" icon="i-lucide-circle-alert" title="Feature não encontrada" :description="String(error)" />

    <div v-else-if="pending" class="space-y-4">
      <USkeleton class="h-10 w-64" />
      <USkeleton class="h-40 rounded-lg" />
    </div>

    <template v-else-if="data">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-2xl font-bold tracking-tight">{{ data.slug }}</h1>
          <div class="mt-2 flex flex-wrap items-center gap-1.5">
            <UBadge color="info" variant="subtle" size="sm">{{ data.phase }}</UBadge>
            <UBadge color="neutral" variant="subtle" size="sm">
              {{ data.tasks.done }}/{{ data.tasks.total }} tarefas
            </UBadge>
            <UBadge
              v-if="data.review?.verdict"
              :color="data.review.verdict === 'APPROVE' ? 'success' : 'error'"
              variant="subtle"
              size="sm"
            >
              review: {{ data.review.verdict }}
            </UBadge>
          </div>
        </div>
      </div>

      <div class="flex flex-wrap gap-1 border-b border-default" role="tablist" aria-label="Visualizações da spec">
        <button
          v-for="tab in tabs"
          :key="tab.key"
          type="button"
          role="tab"
          :aria-selected="activeTab === tab.key"
          class="border-b-2 px-3 py-2 text-sm font-medium transition"
          :class="activeTab === tab.key
            ? 'border-primary text-primary'
            : 'border-transparent text-muted hover:text-default'"
          @click="selectTab(tab.key)"
        >
          {{ tab.label }}
        </button>
      </div>

      <section v-if="activeTab === 'overview'" role="tabpanel" class="grid gap-4 lg:grid-cols-2">
        <UCard>
          <template #header>
            <div class="flex items-center gap-2 font-semibold">
              <UIcon name="i-lucide-message-square-quote" class="size-4 text-primary" />
              O que foi pedido
            </div>
          </template>
          <p v-if="data.pedido" class="whitespace-pre-line text-sm leading-relaxed">{{ data.pedido }}</p>
          <p v-else class="text-sm text-dimmed">spec.md sem seção "Intenção e Visão Geral".</p>
        </UCard>

        <UCard>
          <template #header>
            <div class="flex items-center gap-2 font-semibold">
              <UIcon name="i-lucide-hammer" class="size-4 text-primary" />
              O que foi montado
            </div>
          </template>
          <div class="space-y-3 text-sm">
            <div>
              <p class="font-medium">Tarefas concluídas ({{ data.montado.tasksDone }}/{{ data.montado.tasksTotal }})</p>
              <ul v-if="data.montado.completedTasks.length" class="mt-1 list-disc space-y-0.5 pl-5 text-muted">
                <li v-for="t in data.montado.completedTasks" :key="t">{{ t }}</li>
              </ul>
              <p v-else class="mt-1 text-dimmed">nenhuma tarefa marcada como concluída</p>
            </div>
            <div>
              <p class="font-medium">Decisões do plano</p>
              <div v-if="data.montado.planHeadings.length" class="mt-1 flex flex-wrap gap-1.5">
                <UBadge v-for="h in data.montado.planHeadings" :key="h" color="neutral" variant="subtle" size="sm">{{ h }}</UBadge>
              </div>
              <p v-else class="mt-1 text-dimmed">sem plan.md</p>
            </div>
            <div>
              <p class="font-medium">Review</p>
              <p v-if="data.review" class="mt-1 text-muted">
                veredito <span class="font-medium text-default">{{ data.review.verdict ?? 'desconhecido' }}</span>
                · {{ data.review.seats.length }} seat(s)
              </p>
              <p v-else class="mt-1 text-dimmed">sem review executado</p>
              <ul v-if="data.montado.reviewFindings.length" class="mt-1 list-disc space-y-0.5 pl-5 text-muted">
                <li v-for="(f, i) in data.montado.reviewFindings" :key="i">{{ f }}</li>
              </ul>
            </div>
          </div>
        </UCard>
      </section>

      <section v-else-if="activeTab === 'metrics'" role="tabpanel">
        <SpecMetricsPanel v-if="data.metrics" :metrics="data.metrics" />
        <UAlert v-else color="neutral" variant="subtle" icon="i-lucide-chart-column" title="Sem métricas disponíveis para esta spec" />
      </section>

      <section v-else-if="activeTab === 'artifacts'" role="tabpanel">
        <UCard>
          <template #header>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2 font-semibold">
                <UIcon name="i-lucide-files" class="size-4 text-primary" />
                Artefatos
              </div>
              <div class="flex flex-wrap gap-1">
                <UButton
                  v-for="tab in fileTabs"
                  :key="tab.key"
                  size="xs"
                  :variant="activeFile === tab.key ? 'solid' : 'ghost'"
                  :color="activeFile === tab.key ? 'primary' : 'neutral'"
                  @click="activeFile = tab.key"
                >
                  {{ tab.label }}
                </UButton>
              </div>
            </div>
          </template>
          <MarkdownView v-if="activeContent" :source="activeContent" />
          <UAlert v-else color="neutral" variant="subtle" icon="i-lucide-file-x" :title="`${activeFile} não existe nesta feature`" />
        </UCard>
      </section>
    </template>
  </div>
</template>
