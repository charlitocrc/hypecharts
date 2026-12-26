import { Component, For, Show, createMemo, createSignal } from 'solid-js'
import { Modal } from '../../component'
import i18n from '../../i18n'
import { indicatorType, type StoredIndicatorTemplate } from '../../persist'
import {
  INDICATOR_MENU_ITEMS, POPULAR_INDICATORS, searchIndicatorItems,
  type IndicatorCategory, type IndicatorMenuItem, type IndicatorPlacement
} from './data'
import { resolveIndicatorCatalog, type ChartCatalogFilter, type CustomIndicatorEntry } from '../../catalog'

type CategoryFilter = 'favorites' | 'templates' | 'popular' | 'all' | IndicatorCategory
interface CategoryOption { key: CategoryFilter; localeKey: string }

const BASE_CATEGORIES: CategoryOption[] = (['popular', 'trend', 'momentum', 'volatility', 'volume', 'moving_average', 'pattern', 'chart_pattern', 'all'] as const)
  .map(key => ({ key, localeKey: `indicator_category_${key}` }))
const itemsByName = new Map(INDICATOR_MENU_ITEMS.map(item => [item.name, item]))

export interface IndicatorModalProps {
  locale: string; mainIndicators: string[]; subIndicators: Record<string, string>
  favorites: string[]; templates: StoredIndicatorTemplate[]
  catalog?: ChartCatalogFilter<CustomIndicatorEntry>
  onToggleFavorite: (name: string) => void
  onAddTemplate: (template: StoredIndicatorTemplate, placement: IndicatorPlacement) => void
  onDeleteTemplate: (id: string) => void; onRenameTemplate: (id: string, name: string) => void
  onAdd: (name: string, placement: IndicatorPlacement) => void; onClose: () => void
}

const PLUS_SVG = () => <svg viewBox="0 0 16 16"><path d="M8 3.5V12.5M3.5 8H12.5" /></svg>

const IndicatorModal: Component<IndicatorModalProps> = props => {
  const t = (k: string) => i18n(k, props.locale)
  const [activeCategory, setActiveCategory] = createSignal<CategoryFilter>('popular')
  const [query, setQuery] = createSignal('')
  const [renamingId, setRenamingId] = createSignal('')
  const [renamingVal, setRenamingVal] = createSignal('')

  const commitRename = (id: string) => {
    const name = renamingVal().trim()
    if (name) props.onRenameTemplate(id, name)
    setRenamingId('')
  }

  const favoriteSet = createMemo(() => new Set(props.favorites))
  const categoryOptions = createMemo<CategoryOption[]>(() => [
    ...(props.favorites.length ? [{ key: 'favorites' as const, localeKey: 'indicator_category_favorites' }] : []),
    ...(props.templates.length ? [{ key: 'templates' as const, localeKey: 'indicator_category_templates' }] : []),
    ...BASE_CATEGORIES
  ])

  const catalog = createMemo(() => resolveIndicatorCatalog(INDICATOR_MENU_ITEMS, props.catalog))
  const catalogItems = createMemo(() => catalog().items)
  const catalogByName = createMemo(() => new Map(catalogItems().map(item => [item.name, item])))
  const popularItems = createMemo(() => {
    const allowed = catalogByName()
    return POPULAR_INDICATORS.filter(i => allowed.has(i.name))
  })

  const labels = createMemo(() => new Map(catalogItems().map(item => {
    const customTitle = catalog().customTitles.get(item.name)
    if (customTitle) return [item.name, customTitle]
    const loc = t(item.name.toLowerCase())
    if (!loc.toLocaleLowerCase().startsWith(item.name.toLocaleLowerCase())) return [item.name, loc]
    const rest = loc.slice(item.name.length).trim()
    if (rest.startsWith('(') && rest.endsWith(')')) {
      const inner = rest.slice(1, -1).trim()
      if (inner) return [item.name, inner]
    }
    return [item.name, loc]
  })))
  const labelFor = (item: IndicatorMenuItem) => labels().get(item.name) ?? item.name
  const defaultPlacement = (item: IndicatorMenuItem): IndicatorPlacement =>
    item.placements.includes('sub') ? 'sub' : item.placements[0]

  const categoryCount = (c: CategoryFilter): number =>
    c === 'favorites' ? props.favorites.filter(n => catalogByName().has(n)).length
    : c === 'templates' ? props.templates.length
    : c === 'popular' ? popularItems().length
    : c === 'all' ? catalogItems().length
    : catalogItems().filter(i => i.category === c).length

  const visibleItems = createMemo(() => {
    const q = query().trim()
    if (q) {
      const allowed = catalogByName()
      const baseMatches = searchIndicatorItems(q, labelFor).filter(i => allowed.has(i.name))
      const matchedNames = new Set(baseMatches.map(i => i.name))
      const qLower = q.toLowerCase()
      const customMatches = catalogItems().filter(i =>
        !matchedNames.has(i.name) && (
          i.name.toLowerCase().includes(qLower) ||
          labelFor(i).toLowerCase().includes(qLower) ||
          (i.keywords ?? '').toLowerCase().includes(qLower)
        )
      )
      return [...baseMatches, ...customMatches]
    }
    const c = activeCategory()
    if (c === 'favorites') return props.favorites.map(n => catalogByName().get(n)).filter((x): x is IndicatorMenuItem => !!x)
    if (c === 'templates') return []
    if (c === 'popular') return popularItems()
    return (c === 'all' ? [...catalogItems()] : catalogItems().filter(i => i.category === c))
      .sort((a, b) => labelFor(a).localeCompare(labelFor(b)))
  })

  const currentTitle = createMemo(() =>
    query().trim() ? t('indicator_search_results') : t(categoryOptions().find(o => o.key === activeCategory())?.localeKey ?? 'indicator_category_all')
  )
  const placementCount = (name: string, pl: IndicatorPlacement) =>
    (pl === 'main' ? props.mainIndicators : Object.keys(props.subIndicators)).filter(id => indicatorType(id) === name).length
  const placementLabel = (pl: IndicatorPlacement) => t(pl === 'main' ? 'indicator_on_chart' : 'indicator_new_pane')

  return (
    <Modal class="klinecharts-pro-indicator-modal" title={t('indicator')} width={760} closeOnBackdrop onClose={props.onClose}>
      <div class="klinecharts-pro-indicator-browser">
        <div class="indicator-search">
          <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L21 21" /></svg>
          <input type="search" value={query()} aria-label={t('indicator_search')} placeholder={t('indicator_search_placeholder')}
            onInput={e => setQuery(e.currentTarget.value)}
            onKeyDown={e => { if (e.key === 'Escape' && query()) { e.stopPropagation(); setQuery('') } }} />
          <Show when={query()}>
            <button type="button" class="clear-search" aria-label={t('indicator_clear_search')} onClick={() => setQuery('')}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6L18 18M18 6L6 18" /></svg>
            </button>
          </Show>
        </div>

        <div class="indicator-browser-body">
          <nav class="indicator-category-drawer" aria-label={t('indicator_categories')}>
            <For each={categoryOptions()}>{o => (
              <button type="button" classList={{ active: activeCategory() === o.key && !query().trim() }}
                aria-current={activeCategory() === o.key && !query().trim() ? 'page' : undefined}
                onClick={() => { setActiveCategory(o.key); setQuery('') }}>
                <span class={`category-mark category-mark-${o.key}`} aria-hidden="true" />
                <span class="category-label">{t(o.localeKey)}</span>
                <span class="category-count">{categoryCount(o.key)}</span>
              </button>
            )}</For>
          </nav>

          <section class="indicator-results" aria-live="polite">
            <div class="indicator-results-header"><h3>{currentTitle()}</h3><span>{visibleItems().length}</span></div>
            <div class="indicator-result-list">
              <Show when={activeCategory() !== 'templates' ? visibleItems().length > 0 : props.templates.length > 0} fallback={
                <div class="indicator-empty">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L21 21M7.5 10.5H13.5" /></svg>
                  <span>{t('indicator_no_results')}</span>
                </div>
              }>
                <Show when={activeCategory() === 'templates'} fallback={
                  <For each={visibleItems()}>{item => (
                    <div class="indicator-result-row" onClick={() => props.onAdd(item.name, defaultPlacement(item))}>
                      <div class="indicator-identity">
                        <span class="indicator-code">{item.name}</span>
                        <Show when={labelFor(item).toLocaleLowerCase() !== item.name.toLocaleLowerCase()}><span class="indicator-name">{labelFor(item)}</span></Show>
                      </div>
                      <div class="indicator-placements">
                        <button type="button" class="fav-star" aria-pressed={favoriteSet().has(item.name)}
                          aria-label={`${t('indicator_favorite_toggle')}: ${labelFor(item)}`} title={t('indicator_favorite_toggle')}
                          onClick={e => { e.stopPropagation(); props.onToggleFavorite(item.name) }}>
                          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.6 5.6 6.1.7-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6L3.3 9.5l6.1-.7z" /></svg>
                        </button>
                        <For each={item.placements}>{pl => {
                          const cnt = () => placementCount(item.name, pl)
                          return (
                            <button type="button" class="placement-toggle" classList={{ active: cnt() > 0 }}
                              aria-label={`${t('indicator_add')} ${placementLabel(pl)}: ${labelFor(item)}${cnt() > 0 ? ` (${cnt()})` : ''}`}
                              onClick={e => { e.stopPropagation(); props.onAdd(item.name, pl) }}>
                              <span class="placement-check" aria-hidden="true"><Show when={cnt() > 0} fallback={<PLUS_SVG />}>{cnt()}</Show></span>
                              <span>{placementLabel(pl)}</span>
                            </button>
                          )
                        }}</For>
                      </div>
                    </div>
                  )}</For>
                }>
                  <For each={props.templates}>{tpl => (
                    <div class="indicator-result-row indicator-template-row" onClick={() => { if (renamingId() !== tpl.id) props.onAddTemplate(tpl, 'sub') }}>
                      <div class="indicator-identity">
                        <span class="indicator-code">{tpl.typeId}</span>
                        <Show when={renamingId() === tpl.id} fallback={<span class="indicator-name">{tpl.name}</span>}>
                          <input class="template-rename-input" value={renamingVal()} aria-label={t('indicator_template_rename')}
                            onClick={e => e.stopPropagation()}
                            onInput={e => setRenamingVal(e.currentTarget.value)}
                            onKeyDown={e => { if (e.key === 'Enter') commitRename(tpl.id); if (e.key === 'Escape') setRenamingId('') }}
                            onBlur={() => commitRename(tpl.id)} />
                        </Show>
                      </div>
                      <div class="indicator-placements">
                        <For each={['main', 'sub'] as IndicatorPlacement[]}>{pl => (
                          <button type="button" class="placement-toggle" aria-label={`${t('indicator_add')}: ${tpl.name}`} onClick={e => { e.stopPropagation(); props.onAddTemplate(tpl, pl) }}>
                            <span class="placement-check" aria-hidden="true"><PLUS_SVG /></span><span>{placementLabel(pl)}</span>
                          </button>
                        )}</For>
                        <button type="button" class="template-rename" aria-label={`${t('indicator_template_rename')}: ${tpl.name}`} onClick={e => { e.stopPropagation(); setRenamingVal(tpl.name); setRenamingId(tpl.id) }}>
                          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17z" /><path d="M13.5 6.5l3 3" /></svg>
                        </button>
                        <button type="button" class="template-delete" aria-label={`${t('indicator_template_delete')}: ${tpl.name}`} onClick={e => { e.stopPropagation(); props.onDeleteTemplate(tpl.id) }}>
                          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6L18 18M18 6L6 18" /></svg>
                        </button>
                      </div>
                    </div>
                  )}</For>
                </Show>
              </Show>
            </div>
          </section>
        </div>
      </div>
    </Modal>
  )
}

export default IndicatorModal
