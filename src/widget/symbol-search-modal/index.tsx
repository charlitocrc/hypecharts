import { Component, For, Match, Show, Switch, createEffect, createMemo, createSignal, onCleanup, onMount } from 'solid-js'
import { Modal } from '../../component'
import i18n from '../../i18n'
import type { StoredSymbolRecent } from '../../persist'
import type { DatafeedConfiguration, SymbolSearchFilters, SymbolSearchResult } from '../../types'

export interface SymbolSearchModalProps {
  locale: string; config: DatafeedConfiguration | null; recents: StoredSymbolRecent[]; mode?: 'symbol' | 'compare'
  onSearch: (query: string, filters?: SymbolSearchFilters) => Promise<SymbolSearchResult[]>
  onSelect: (result: SymbolSearchResult) => void; onClose: () => void
  onSearchError?: (cause: unknown, current: () => boolean) => void
}

interface ResultRow { key: string; ticker: string; display: string; description: string; exchange: string; market?: string; logo?: string }
interface FlatRow { row: ResultRow; index: number; groupName?: string; showBadge: boolean }

const rowOf = (r: SymbolSearchResult): ResultRow => ({
  key: `${r.exchange.toUpperCase()}:${r.ticker}`, ticker: r.ticker, display: r.symbol ?? r.ticker,
  description: r.description ?? '', exchange: r.exchange, market: r.market, logo: r.logo
})

const SymbolSearchModal: Component<SymbolSearchModalProps> = props => {
  const t = (k: string) => i18n(k, props.locale)
  const [query, setQuery] = createSignal('')
  const [exchangeFilter, setExchangeFilter] = createSignal('')
  const [typeFilter, setTypeFilter] = createSignal('')
  const [results, setResults] = createSignal<ResultRow[]>([])
  const [status, setStatus] = createSignal<'loading' | 'ok' | 'empty' | 'error'>('loading')
  const [activeIndex, setActiveIndex] = createSignal(0)
  let inputRef: HTMLInputElement | undefined, listRef: HTMLDivElement | undefined
  let timer: ReturnType<typeof setTimeout> | null = null, seq = 0

  const runSearch = (text: string, filters?: SymbolSearchFilters) => {
    const id = ++seq
    setStatus('loading')
    Promise.resolve().then(() => props.onSearch(text, filters)).then(found => {
      if (id !== seq) return
      setResults(found.map(rowOf)); setStatus(found.length ? 'ok' : 'empty'); setActiveIndex(0)
    }).catch(cause => {
      if (id !== seq) return
      setResults([]); setStatus('error'); props.onSearchError?.(cause, () => id === seq)
    })
  }

  const scheduleSearch = (text: string) => {
    seq++
    if (timer) clearTimeout(timer)
    const filters: SymbolSearchFilters = { ...(exchangeFilter() ? { exchange: exchangeFilter() } : {}), ...(typeFilter() ? { type: typeFilter() } : {}) }
    const d = Math.max(0, props.config?.searchDelayMs ?? 250)
    if (!d) runSearch(text, filters)
    else timer = setTimeout(() => { timer = null; runSearch(text, filters) }, d)
  }

  onMount(() => inputRef?.focus())
  onCleanup(() => { seq++; if (timer) clearTimeout(timer) })
  createEffect(() => { listRef?.querySelector(`#symbol-search-option-${activeIndex()}`)?.scrollIntoView({ block: 'nearest' }) })
  createEffect(() => {
    if (props.recents.length) { setStatus('ok'); setResults([]); setActiveIndex(0) }
    else runSearch('')
  })

  const flat = createMemo<FlatRow[]>(() => {
    if (!query().trim() && props.recents.length) {
      return props.recents.map((r, index) => ({
        row: rowOf({ ticker: r.ticker, exchange: r.exchange, symbol: r.symbol, description: r.description, market: r.market, type: r.type }),
        index, ...(index === 0 ? { groupName: t('symbol_search_recents') } : {}), showBadge: true
      }))
    }
    const order = new Map((props.config?.exchanges ?? []).map((e, i) => [e.key.toUpperCase(), i]))
    const names = new Map((props.config?.exchanges ?? []).map(e => [e.key.toUpperCase(), e.name]))
    const groups = new Map<string, ResultRow[]>()
    for (const r of results()) { const k = r.exchange.toUpperCase(); (groups.get(k) ?? groups.set(k, []).get(k)!).push(r) }
    const sorted = [...groups.entries()].sort((a, b) => (order.get(a[0]) ?? 1e9) - (order.get(b[0]) ?? 1e9))
    const multi = sorted.length > 1, out: FlatRow[] = []
    for (const [k, rows] of sorted) rows.forEach((row, i) => out.push({ row, index: out.length, ...(multi && i === 0 ? { groupName: names.get(k) ?? k } : {}), showBadge: !multi }))
    return out
  })

  const pick = (r: ResultRow) => props.onSelect({
    ticker: r.ticker, exchange: r.exchange,
    ...(r.display !== r.ticker ? { symbol: r.display } : {}),
    ...(r.description ? { description: r.description } : {}),
    ...(r.market !== undefined ? { market: r.market } : {})
  })
  const move = (d: number) => { const n = flat().length; if (n) setActiveIndex(((activeIndex() + d) % n + n) % n) }

  return (
    <Modal class="klinecharts-pro-symbol-search-modal" title={t(props.mode === 'compare' ? 'symbol_search_compare' : 'symbol_search')} width={520} closeOnBackdrop onClose={props.onClose}>
      <div class="symbol-search">
        <div class="symbol-search-input">
          <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L21 21" /></svg>
          <input ref={inputRef} type="search" value={query()} aria-label={t('symbol_search')} placeholder={t('symbol_search_placeholder')}
            onInput={e => { setQuery(e.currentTarget.value); scheduleSearch(e.currentTarget.value) }}
            onKeyDown={e => {
              if (e.key === 'ArrowDown') { e.preventDefault(); move(1) }
              else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1) }
              else if (e.key === 'Enter') { e.preventDefault(); const r = flat()[activeIndex()]; if (r) { pick(r.row); props.onClose() } }
              else if (e.key === 'Escape' && query()) { e.stopPropagation(); setQuery(''); scheduleSearch('') }
            }} />
        </div>
        <Show when={(props.config?.exchanges?.length ?? 0) + (props.config?.symbolTypes?.length ?? 0) > 2}>
          <div class="symbol-search-filters">
            <Show when={(props.config?.exchanges?.length ?? 0) > 1}>
              <For each={props.config?.exchanges ?? []}>{ex => (
                <button type="button" classList={{ active: exchangeFilter().toUpperCase() === ex.key.toUpperCase() }}
                  onClick={() => { setExchangeFilter(cur => cur.toUpperCase() === ex.key.toUpperCase() ? '' : ex.key); scheduleSearch(query()) }}>{ex.name}</button>
              )}</For>
            </Show>
            <Show when={(props.config?.symbolTypes?.length ?? 0) > 1}>
              <For each={props.config?.symbolTypes ?? []}>{tp => (
                <button type="button" classList={{ active: typeFilter() === tp.key }}
                  onClick={() => { setTypeFilter(cur => cur === tp.key ? '' : tp.key); scheduleSearch(query()) }}>{t(tp.labelKey ?? tp.key)}</button>
              )}</For>
            </Show>
          </div>
        </Show>
        <div class="symbol-search-results" ref={listRef} role="listbox" aria-label={t('symbol_search')}
          aria-activedescendant={flat().length > 0 && status() === 'ok' ? `symbol-search-option-${activeIndex()}` : undefined}>
          <Switch>
            <Match when={status() === 'error'}><div class="symbol-search-state">{t('symbol_search_error')}</div></Match>
            <Match when={status() === 'loading'}><div class="symbol-search-state">{t('symbol_search_loading')}</div></Match>
            <Match when={flat().length === 0}><div class="symbol-search-state">{t('symbol_search_empty')}</div></Match>
            <Match when={true}>
              <For each={flat()}>{item => (
                <>
                  <Show when={item.groupName !== undefined}><div class="symbol-search-group-title">{item.groupName}</div></Show>
                  <div id={`symbol-search-option-${item.index}`} class={item.index === activeIndex() ? 'symbol-row active' : 'symbol-row'} role="option" aria-selected={item.index === activeIndex()} aria-label={`${item.row.display} ${item.row.description}`}
                    onMouseEnter={() => setActiveIndex(item.index)} onClick={() => { pick(item.row); props.onClose() }}>
                    <Show when={item.row.logo} fallback={<span class="symbol-logo placeholder" aria-hidden="true">{item.row.display.charAt(0)}</span>}><img class="symbol-logo" src={item.row.logo} alt="" /></Show>
                    <span class="symbol-name">{item.row.display}</span>
                    <span class="symbol-description">{item.row.description}</span>
                    <Show when={item.row.market}><span class="symbol-market">{item.row.market?.toUpperCase()}</span></Show>
                    <Show when={item.showBadge}><span class="symbol-exchange">{item.row.exchange}</span></Show>
                  </div>
                </>
              )}</For>
            </Match>
          </Switch>
        </div>
      </div>
    </Modal>
  )
}

export default SymbolSearchModal
