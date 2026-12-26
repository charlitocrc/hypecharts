import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  compilePineScript,
  extractPineSymbols,
  PineError,
  type CompiledPineScript,
  type KLineChartPro,
  type KLineData,
  type PineExecutionResult,
  type PineInputDef,
  type PineLocalSymbols,
  type PineStrategyReport
} from '../../../../src'
import {
  decodePineShare,
  encodePineShare,
  formatPineCode,
  GLOBAL_COMPLETIONS,
  highlightPineLine,
  lookupSignatureHelp,
  NAMESPACE_COMPLETIONS,
  PINE_PRESETS,
  type PineCompletionItem
} from './catalog'
import {
  downloadTradesCsv,
  downloadTradesJson,
  InteractiveEquityChart,
  StrategyOptimizer,
  triggerDownload
} from './StrategyAnalytics'
import './pine-ide.css'

const STORAGE_KEY = 'hypecharts-supercharts:pine-ide-files:v1'
const SOURCES = ['close', 'open', 'high', 'low', 'hl2', 'hlc3', 'ohlc4', 'hlcc4', 'volume']
const AUTO_PAIRS: Record<string, string> = { '(': ')', '[': ']', '"': '"', "'": "'" }

interface PineFile {
  id: string
  name: string
  code: string
  chartIndicatorId: string | null
  inputOverrides: Record<string, number | boolean | string>
  undoStack: string[]
  redoStack: string[]
}

interface ConsoleEntry {
  id: number
  time: string
  level: 'info' | 'ok' | 'warn' | 'error'
  message: string
  line?: number
  column?: number
  barTimestamp?: number
}

function nowTime (): string {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`
}

function loadSavedFiles (sharedCode?: string | null): PineFile[] {
  let list: PineFile[] = []
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed) && parsed.length > 0) {
        list = parsed.map((f: any, idx: number) => ({
          id: typeof f.id === 'string' ? f.id : `file-${idx}`,
          name: typeof f.name === 'string' ? f.name : `Script ${idx + 1}.pine`,
          code: typeof f.code === 'string' ? f.code : PINE_PRESETS[0].code,
          chartIndicatorId: null,
          inputOverrides: typeof f.inputOverrides === 'object' && f.inputOverrides ? f.inputOverrides : {},
          undoStack: [],
          redoStack: []
        }))
      }
    }
  } catch { /* ignore storage errors */ }

  if (list.length === 0) {
    list = [{
      id: 'preset-ema-cross',
      name: PINE_PRESETS[0].name,
      code: PINE_PRESETS[0].code,
      chartIndicatorId: null,
      inputOverrides: {},
      undoStack: [],
      redoStack: []
    }]
  }

  if (sharedCode) {
    list.unshift({
      id: `shared-${Date.now()}`,
      name: 'Shared Script.pine',
      code: sharedCode,
      chartIndicatorId: null,
      inputOverrides: {},
      undoStack: [],
      redoStack: []
    })
  }
  return list
}

export interface PineEditorPanelProps {
  getActiveChart: () => KLineChartPro | undefined
  dock: 'bottom' | 'right'
  onToggleDock: () => void
  onClose: () => void
  initialSharedCode?: string | null
}

export function PineEditorPanel ({
  getActiveChart,
  dock,
  onToggleDock,
  onClose,
  initialSharedCode
}: PineEditorPanelProps) {
  const [files, setFiles] = useState<PineFile[]>(() => loadSavedFiles(initialSharedCode))
  const [activeFileId, setActiveFileId] = useState<string>(() => files[0]?.id ?? 'preset-ema-cross')
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')

  const [tab, setTab] = useState<'editor' | 'inputs' | 'data' | 'strategy' | 'optimizer' | 'console'>('editor')
  const [sizePx, setSizePx] = useState(320)
  const [maximized, setMaximized] = useState(false)

  // Live compile, AST symbols, execution results & crosshair inspection
  const [compiled, setCompiled] = useState<CompiledPineScript | null>(null)
  const [localSymbols, setLocalSymbols] = useState<PineLocalSymbols>({ variables: [], functions: [], types: [], enums: [] })
  const [liveError, setLiveError] = useState<{ message: string; line: number; column: number } | null>(null)
  const [lastResult, setLastResult] = useState<PineExecutionResult | null>(null)
  const [lastBars, setLastBars] = useState<KLineData[]>([])
  const [strategyReport, setStrategyReport] = useState<PineStrategyReport | null>(null)
  const [hoveredBarIdx, setHoveredBarIdx] = useState<number | null>(null)
  const [shareCopied, setShareCopied] = useState(false)
  const [logs, setLogs] = useState<ConsoleEntry[]>([
    { id: 1, time: nowTime(), level: 'info', message: 'Pine IDE ready (v5/v6 Tier 1–3 runtime + log.* + Optimizer + Library linking). Press Ctrl/⌘+Enter to run.' }
  ])
  const logSeqRef = useRef(2)

  // Cursor, signature help & scroll sync
  const [cursor, setCursor] = useState({ line: 1, col: 1, pos: 0 })
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const highlightRef = useRef<HTMLDivElement | null>(null)
  const gutterRef = useRef<HTMLDivElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  // Find & Replace
  const [findOpen, setFindOpen] = useState(false)
  const [findQuery, setFindQuery] = useState('')
  const [replaceQuery, setReplaceQuery] = useState('')
  const findInputRef = useRef<HTMLInputElement | null>(null)

  // Autocomplete
  const [acOpen, setAcOpen] = useState(false)
  const [acItems, setAcItems] = useState<PineCompletionItem[]>([])
  const [acIdx, setAcIdx] = useState(0)
  const [acReplaceStart, setAcReplaceStart] = useState(0)

  const activeFile = useMemo(
    () => files.find(f => f.id === activeFileId) ?? files[0],
    [files, activeFileId]
  )
  const code = activeFile?.code ?? ''

  // Collect all open library(...) tabs so other tabs can `import` them automatically
  const workspaceLibraries = useMemo<Record<string, string>>(() => {
    const map: Record<string, string> = {}
    for (const f of files) {
      const m = f.code.match(/library\s*\(\s*["']([^"']+)["']/)
      if (m) {
        map[m[1]] = f.code
        const baseName = f.name.replace(/\.pine$/i, '')
        if (baseName) map[baseName] = f.code
      }
    }
    return map
  }, [files])

  const pushLog = useCallback((
    level: ConsoleEntry['level'],
    message: string,
    opts?: { line?: number; column?: number; barTimestamp?: number }
  ) => {
    setLogs(prev => [
      { id: logSeqRef.current++, time: nowTime(), level, message, ...opts },
      ...prev.slice(0, 149)
    ])
  }, [])

  // Persist files to localStorage
  useEffect(() => {
    try {
      const serializable = files.map(({ id, name, code: c, inputOverrides }) => ({ id, name, code: c, inputOverrides }))
      localStorage.setItem(STORAGE_KEY, JSON.stringify(serializable))
    } catch { /* ignore */ }
  }, [files])

  // Subscribe to chart crosshair for live Data Window
  useEffect(() => {
    const chart = getActiveChart()
    if (!chart) return
    return chart.on('crosshair', evt => {
      if (typeof evt.dataIndex === 'number' && evt.dataIndex >= 0) {
        setHoveredBarIdx(evt.dataIndex)
      }
    })
  }, [getActiveChart, tab])

  // Debounced live compile + AST symbol extraction
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const res = compilePineScript(code)
        setCompiled(res)
        setLocalSymbols(extractPineSymbols(res.ast))
        setLiveError(null)
      } catch (err) {
        setCompiled(null)
        if (err instanceof PineError) {
          setLiveError({ message: err.message, line: err.line, column: err.column })
        } else {
          setLiveError({ message: err instanceof Error ? err.message : String(err), line: 1, column: 1 })
        }
      }
    }, 200)
    return () => clearTimeout(timer)
  }, [code])

  const updateActiveCode = useCallback((nextCode: string, recordUndo = true) => {
    setFiles(prev => prev.map(f => {
      if (f.id !== activeFile.id || f.code === nextCode) return f
      return {
        ...f,
        code: nextCode,
        undoStack: recordUndo ? [...f.undoStack.slice(-59), f.code] : f.undoStack,
        redoStack: recordUndo ? [] : f.redoStack
      }
    }))
  }, [activeFile?.id])

  const undoEdit = useCallback(() => {
    setFiles(prev => prev.map(f => {
      if (f.id !== activeFile.id || f.undoStack.length === 0) return f
      const prevCode = f.undoStack[f.undoStack.length - 1]
      return {
        ...f,
        code: prevCode,
        undoStack: f.undoStack.slice(0, -1),
        redoStack: [...f.redoStack.slice(-59), f.code]
      }
    }))
  }, [activeFile?.id])

  const redoEdit = useCallback(() => {
    setFiles(prev => prev.map(f => {
      if (f.id !== activeFile.id || f.redoStack.length === 0) return f
      const nextCode = f.redoStack[f.redoStack.length - 1]
      return {
        ...f,
        code: nextCode,
        undoStack: [...f.undoStack.slice(-59), f.code],
        redoStack: f.redoStack.slice(0, -1)
      }
    }))
  }, [activeFile?.id])

  const updateCursorFromEl = (el: HTMLTextAreaElement) => {
    const pos = el.selectionStart
    const before = el.value.slice(0, pos)
    const lines = before.split('\n')
    setCursor({ line: lines.length, col: lines[lines.length - 1].length + 1, pos })
  }

  const syncScroll = () => {
    const ta = textareaRef.current
    if (!ta) return
    if (highlightRef.current) {
      highlightRef.current.scrollTop = ta.scrollTop
      highlightRef.current.scrollLeft = ta.scrollLeft
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = ta.scrollTop
    }
  }

  // Inline signature help
  const signatureHelp = useMemo(
    () => lookupSignatureHelp(code, cursor.pos, localSymbols.functions),
    [code, cursor.pos, localSymbols.functions]
  )

  // Context-aware autocomplete (built-ins + script-local variables, functions, UDT fields, enums)
  const computeAutocomplete = useCallback((text: string, caret: number, force = false) => {
    const before = text.slice(0, caret)

    // 1. Check `object.prefix`
    const nsMatch = before.match(/([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z0-9_]*)$/)
    if (nsMatch) {
      const ns = nsMatch[1]
      const prefix = nsMatch[2].toLowerCase()
      const candidates: PineCompletionItem[] = []

      if (NAMESPACE_COMPLETIONS[ns]) {
        candidates.push(...NAMESPACE_COMPLETIONS[ns])
      }
      // Local enum members (`Trend.bull`)
      const enumDef = localSymbols.enums.find(e => e.name === ns)
      if (enumDef) {
        for (const m of enumDef.members) {
          candidates.push({ label: m, insertText: m, kind: 'const', detail: `${ns}.${m} (enum)` })
        }
      }
      // Local UDT static `.new(...)`
      const typeDef = localSymbols.types.find(t => t.name === ns)
      if (typeDef) {
        candidates.push({
          label: 'new',
          insertText: `new(${typeDef.fields.map(f => f.name).join(', ')})`,
          kind: 'fn',
          detail: `${ns}.new(...) constructor`
        })
      }
      // Local variable typed as a UDT (`p.field` + methods)
      const varDef = localSymbols.variables.find(v => v.name === ns)
      if (varDef?.type) {
        const varType = localSymbols.types.find(t => t.name === varDef.type)
        if (varType) {
          for (const f of varType.fields) {
            candidates.push({ label: f.name, insertText: f.name, kind: 'series', detail: `${varType.name}.${f.name}${f.type ? `: ${f.type}` : ''}` })
          }
          candidates.push({ label: 'copy', insertText: 'copy()', kind: 'fn', detail: 'Shallow copy UDT' })
        }
        for (const m of localSymbols.functions.filter(fn => fn.isMethod)) {
          candidates.push({ label: m.name, insertText: `${m.name}()`, kind: 'fn', detail: `method ${m.name}(${m.params.join(', ')})` })
        }
      }

      const filtered = candidates.filter(it => it.label.toLowerCase().startsWith(prefix))
      if (filtered.length > 0) {
        setAcItems(filtered.slice(0, 14))
        setAcIdx(0)
        setAcReplaceStart(caret - nsMatch[2].length)
        setAcOpen(true)
        return
      }
    }

    // 2. Top-level completions (built-ins + local symbols)
    const wordMatch = before.match(/(?:^|[^A-Za-z0-9_.])([A-Za-z_][A-Za-z0-9_]*)$/)
    if (wordMatch && (force || wordMatch[1].length >= 2)) {
      const prefix = wordMatch[1].toLowerCase()
      const localItems: PineCompletionItem[] = [
        ...localSymbols.variables.map(v => ({
          label: v.name,
          insertText: v.name,
          kind: 'series' as const,
          detail: `${v.storage} ${v.type ?? 'var'} (L${v.line})`
        })),
        ...localSymbols.functions.filter(f => !f.isMethod).map(f => ({
          label: f.name,
          insertText: `${f.name}(${f.params.map(p => p.split(' ').pop()).join(', ')})`,
          kind: 'fn' as const,
          detail: `fn ${f.name}(${f.params.join(', ')})`
        })),
        ...localSymbols.types.map(t => ({
          label: t.name,
          insertText: `${t.name}.`,
          kind: 'ns' as const,
          detail: `type ${t.name}`
        })),
        ...localSymbols.enums.map(e => ({
          label: e.name,
          insertText: `${e.name}.`,
          kind: 'ns' as const,
          detail: `enum ${e.name}`
        }))
      ]
      const merged = [...localItems, ...GLOBAL_COMPLETIONS]
      const filtered = merged.filter(it => it.label.toLowerCase().startsWith(prefix) && it.label.toLowerCase() !== prefix)
      if (filtered.length > 0) {
        setAcItems(filtered.slice(0, 14))
        setAcIdx(0)
        setAcReplaceStart(caret - wordMatch[1].length)
        setAcOpen(true)
        return
      }
    }

    if (force) {
      setAcItems(GLOBAL_COMPLETIONS.slice(0, 14))
      setAcIdx(0)
      setAcReplaceStart(caret)
      setAcOpen(true)
      return
    }
    setAcOpen(false)
  }, [localSymbols])

  const applyCompletion = useCallback((item: PineCompletionItem) => {
    const ta = textareaRef.current
    if (!ta) return
    const end = ta.selectionEnd
    const next = code.slice(0, acReplaceStart) + item.insertText + code.slice(end)
    updateActiveCode(next)
    setAcOpen(false)
    const nextPos = acReplaceStart + item.insertText.length
    requestAnimationFrame(() => {
      ta.focus()
      ta.selectionStart = ta.selectionEnd = nextPos
      updateCursorFromEl(ta)
      if (item.insertText.endsWith('.')) {
        computeAutocomplete(next, nextPos, true)
      }
    })
  }, [acReplaceStart, code, computeAutocomplete, updateActiveCode])

  // Run script on active chart
  const runOnChart = useCallback((overrideMap?: Record<string, number | boolean | string>) => {
    const chart = getActiveChart()
    if (!chart) {
      pushLog('error', 'Chart instance is not ready yet.')
      return
    }
    const overrides = overrideMap ?? activeFile.inputOverrides
    try {
      if (activeFile.chartIndicatorId) {
        chart.removeIndicator(activeFile.chartIndicatorId)
      }
      const preCompiled = compilePineScript(activeFile.code)
      const calcParams = preCompiled.inputs.map(inp =>
        inp.id in overrides ? overrides[inp.id] : inp.defval
      )
      const { id, compiled: c } = chart.addPineScript(activeFile.code, {
        calcParams,
        runOptions: { libraries: workspaceLibraries },
        onExecute: (res: PineExecutionResult, bars: KLineData[]) => {
          setLastResult(res)
          setLastBars(bars)
          const ms = res.durationMs.toFixed(1)
          if (res.strategy) {
            setStrategyReport(res.strategy)
            pushLog(
              'ok',
              `Strategy "${res.meta.title}" · ${ms}ms · ${res.strategy.metrics.totalTrades} trades · Net ${res.strategy.metrics.netProfit.toFixed(2)} (${res.strategy.metrics.netProfitPercent.toFixed(2)}%)`
            )
          } else {
            setStrategyReport(null)
            pushLog(
              'ok',
              `"${res.meta.title}" · ${ms}ms · ${res.plots.length} plot(s), ${res.shapes.length} shape(s), ${res.lines.length + res.boxes.length + res.labels.length + res.tables.length} drawing(s) on ${res.barCount} bars`
            )
          }
          if (res.durationMs > 50) {
            pushLog('warn', `Slow execution (${ms}ms, ${res.stepsUsed.toLocaleString()} steps). Consider simplifying loops.`)
          }
          for (const d of res.diagnostics) {
            pushLog('warn', d.message, { line: d.line, column: d.column })
          }
          // Surface Pine `log.info / warning / error` entries in Console
          const tailLogs = res.logs.slice(-30)
          for (const l of tailLogs) {
            pushLog(
              l.level === 'warning' ? 'warn' : l.level,
              `[Bar ${l.barIndex}] ${l.message}`,
              { barTimestamp: l.time }
            )
          }
        },
        onError: err => {
          setLiveError({ message: err.message, line: err.line, column: err.column })
          pushLog('error', err.message, { line: err.line, column: err.column })
        }
      })
      setFiles(prev => prev.map(f => f.id === activeFile.id ? { ...f, chartIndicatorId: id } : f))
      setCompiled(c)
      setLiveError(null)
      if (c.meta.kind === 'strategy' && tab === 'editor') {
        setTab('strategy')
      }
    } catch (err) {
      if (err instanceof PineError) {
        setLiveError({ message: err.message, line: err.line, column: err.column })
        pushLog('error', err.message, { line: err.line, column: err.column })
      } else {
        const msg = err instanceof Error ? err.message : String(err)
        setLiveError({ message: msg, line: 1, column: 1 })
        pushLog('error', msg)
      }
    }
  }, [activeFile, getActiveChart, pushLog, tab, workspaceLibraries])

  const handleRemoveFromChart = useCallback(() => {
    const chart = getActiveChart()
    if (chart && activeFile.chartIndicatorId) {
      chart.removeIndicator(activeFile.chartIndicatorId)
      setFiles(prev => prev.map(f => f.id === activeFile.id ? { ...f, chartIndicatorId: null } : f))
      setStrategyReport(null)
      pushLog('info', `Removed "${activeFile.name}" from chart.`)
    }
  }, [activeFile, getActiveChart, pushLog])

  // File operations (new, close, rename, upload, download, share)
  const createNewFile = (preset?: typeof PINE_PRESETS[number], custom?: { name: string; code: string }) => {
    const id = `pine-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const name = custom?.name ?? preset?.name ?? `Untitled ${files.length + 1}.pine`
    const nextCode = custom?.code ?? preset?.code ?? `//@version=5\nindicator("My Script", overlay=true)\nplot(ta.ema(close, 20), "EMA 20", color=color.blue, linewidth=2)\n`
    const file: PineFile = { id, name, code: nextCode, chartIndicatorId: null, inputOverrides: {}, undoStack: [], redoStack: [] }
    setFiles(prev => [...prev, file])
    setActiveFileId(id)
    setTab('editor')
  }

  const closeFile = (id: string) => {
    const target = files.find(f => f.id === id)
    if (target?.chartIndicatorId) {
      getActiveChart()?.removeIndicator(target.chartIndicatorId)
    }
    if (files.length <= 1) return
    const next = files.filter(f => f.id !== id)
    setFiles(next)
    if (activeFileId === id) setActiveFileId(next[0].id)
  }

  const commitRename = () => {
    if (renamingId && renameDraft.trim()) {
      const clean = renameDraft.trim().endsWith('.pine') ? renameDraft.trim() : `${renameDraft.trim()}.pine`
      setFiles(prev => prev.map(f => f.id === renamingId ? { ...f, name: clean } : f))
    }
    setRenamingId(null)
  }

  const handleUploadFile = async (file: File) => {
    const text = await file.text()
    createNewFile(undefined, { name: file.name || 'Imported.pine', code: text })
    pushLog('info', `Imported "${file.name}" (${text.split('\n').length} lines).`)
  }

  const handleDownloadActive = () => {
    const blob = new Blob([activeFile.code], { type: 'text/plain;charset=utf-8' })
    triggerDownload(blob, activeFile.name)
  }

  const handleShareLink = async () => {
    const encoded = encodePineShare(activeFile.code)
    const url = `${window.location.origin}${window.location.pathname}#pine=${encoded}`
    try {
      await navigator.clipboard.writeText(url)
      setShareCopied(true)
      pushLog('ok', 'Copied shareable Pine script URL to clipboard.')
      setTimeout(() => setShareCopied(false), 1800)
    } catch {
      window.location.hash = `pine=${encoded}`
      pushLog('info', 'Updated URL hash with encoded Pine script.')
    }
  }

  const handleFormat = () => {
    const formatted = formatPineCode(code)
    updateActiveCode(formatted)
    pushLog('info', 'Formatted Pine script indentation.')
  }

  // Jump editor cursor to a specific line
  const jumpToLine = (lineNum: number) => {
    setTab('editor')
    requestAnimationFrame(() => {
      const ta = textareaRef.current
      if (!ta) return
      const lines = code.split('\n')
      const clamped = Math.max(1, Math.min(lines.length, lineNum))
      let offset = 0
      for (let i = 0; i < clamped - 1; i++) offset += lines[i].length + 1
      ta.focus()
      ta.selectionStart = offset
      ta.selectionEnd = offset + lines[clamped - 1].length
      ta.scrollTop = Math.max(0, (clamped - 4) * 19)
      syncScroll()
      updateCursorFromEl(ta)
    })
  }

  // Find & Replace
  const findMatches = useMemo(() => {
    if (!findQuery) return [] as number[]
    const q = findQuery.toLowerCase()
    const hay = code.toLowerCase()
    const hits: number[] = []
    let idx = 0
    while ((idx = hay.indexOf(q, idx)) !== -1) {
      hits.push(idx)
      idx += q.length
    }
    return hits
  }, [code, findQuery])

  const jumpFind = (dir: 1 | -1) => {
    if (findMatches.length === 0 || !textareaRef.current) return
    const ta = textareaRef.current
    const cur = ta.selectionStart
    let target = findMatches[0]
    if (dir === 1) {
      target = findMatches.find(m => m > cur) ?? findMatches[0]
    } else {
      for (let i = findMatches.length - 1; i >= 0; i--) {
        if (findMatches[i] < cur) { target = findMatches[i]; break }
      }
      if (target >= cur) target = findMatches[findMatches.length - 1]
    }
    ta.focus()
    ta.selectionStart = target
    ta.selectionEnd = target + findQuery.length
    const lineNum = code.slice(0, target).split('\n').length
    ta.scrollTop = Math.max(0, (lineNum - 4) * 19)
    syncScroll()
    updateCursorFromEl(ta)
  }

  const handleReplaceOne = () => {
    const ta = textareaRef.current
    if (!ta || !findQuery) return
    const selected = code.slice(ta.selectionStart, ta.selectionEnd)
    if (selected.toLowerCase() === findQuery.toLowerCase()) {
      updateActiveCode(code.slice(0, ta.selectionStart) + replaceQuery + code.slice(ta.selectionEnd))
    } else {
      jumpFind(1)
    }
  }

  const handleReplaceAll = () => {
    if (!findQuery) return
    const escaped = findQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    updateActiveCode(code.replace(new RegExp(escaped, 'gi'), replaceQuery))
  }

  // Keyboard shortcuts & auto-pairs
  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const ta = e.currentTarget

    if (acOpen) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setAcIdx(i => (i + 1) % acItems.length); return }
      if (e.key === 'ArrowUp') { e.preventDefault(); setAcIdx(i => (i - 1 + acItems.length) % acItems.length); return }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); applyCompletion(acItems[acIdx]); return }
      if (e.key === 'Escape') { e.preventDefault(); setAcOpen(false); return }
    }

    if (e.ctrlKey && e.code === 'Space') {
      e.preventDefault()
      computeAutocomplete(code, ta.selectionStart, true)
      return
    }

    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      if (e.shiftKey) redoEdit()
      else undoEdit()
      return
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault()
      redoEdit()
      return
    }

    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault()
      runOnChart()
      return
    }

    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault()
      setFindOpen(true)
      requestAnimationFrame(() => findInputRef.current?.focus())
      return
    }

    if ((e.metaKey || e.ctrlKey) && e.key === '/') {
      e.preventDefault()
      const start = ta.selectionStart
      const end = ta.selectionEnd
      const lineStart = code.lastIndexOf('\n', start - 1) + 1
      const lineEndIdx = code.indexOf('\n', end)
      const lineEnd = lineEndIdx === -1 ? code.length : lineEndIdx
      const block = code.slice(lineStart, lineEnd).split('\n')
      const allCommented = block.every(l => l.trim().startsWith('//'))
      const transformed = block.map(l =>
        allCommented ? l.replace(/^(\s*)\/\/\s?/, '$1') : `// ${l}`
      ).join('\n')
      updateActiveCode(code.slice(0, lineStart) + transformed + code.slice(lineEnd))
      requestAnimationFrame(() => { ta.selectionStart = lineStart; ta.selectionEnd = lineStart + transformed.length })
      return
    }

    // Auto-close pairs
    if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key in AUTO_PAIRS) {
      const closeChar = AUTO_PAIRS[e.key]
      const start = ta.selectionStart
      const end = ta.selectionEnd
      e.preventDefault()
      const selected = code.slice(start, end)
      const next = code.slice(0, start) + e.key + selected + closeChar + code.slice(end)
      updateActiveCode(next)
      requestAnimationFrame(() => {
        ta.selectionStart = start + 1
        ta.selectionEnd = end + 1
        updateCursorFromEl(ta)
      })
      return
    }

    if (e.key === 'Tab') {
      e.preventDefault()
      const start = ta.selectionStart
      const end = ta.selectionEnd
      if (start === end && !e.shiftKey) {
        updateActiveCode(code.slice(0, start) + '    ' + code.slice(end))
        requestAnimationFrame(() => { ta.selectionStart = ta.selectionEnd = start + 4 })
      } else {
        const lineStart = code.lastIndexOf('\n', start - 1) + 1
        const lineEndIdx = code.indexOf('\n', end)
        const lineEnd = lineEndIdx === -1 ? code.length : lineEndIdx
        const lines = code.slice(lineStart, lineEnd).split('\n')
        const updated = lines.map(l => e.shiftKey ? l.replace(/^ {1,4}/, '') : `    ${l}`).join('\n')
        updateActiveCode(code.slice(0, lineStart) + updated + code.slice(lineEnd))
        requestAnimationFrame(() => { ta.selectionStart = lineStart; ta.selectionEnd = lineStart + updated.length })
      }
      return
    }

    if (e.key === 'Enter') {
      e.preventDefault()
      const start = ta.selectionStart
      const end = ta.selectionEnd
      const lineStart = code.lastIndexOf('\n', start - 1) + 1
      const currentLine = code.slice(lineStart, start)
      const indentMatch = currentLine.match(/^(\s*)/)
      let nextIndent = indentMatch ? indentMatch[1] : ''
      const trimmed = currentLine.trim()
      if (trimmed.endsWith('=>') || /^(if|else|for|while|switch|type|enum)\b/.test(trimmed)) {
        nextIndent += '    '
      }
      updateActiveCode(code.slice(0, start) + '\n' + nextIndent + code.slice(end))
      const nextPos = start + 1 + nextIndent.length
      requestAnimationFrame(() => {
        ta.selectionStart = ta.selectionEnd = nextPos
        updateCursorFromEl(ta)
      })
    }
  }

  // Drag-resize handle (supports both bottom and right dock!)
  const startResize = (e: React.MouseEvent) => {
    e.preventDefault()
    const startPos = dock === 'bottom' ? e.clientY : e.clientX
    const startSize = sizePx
    const onMove = (ev: MouseEvent) => {
      const delta = startPos - (dock === 'bottom' ? ev.clientY : ev.clientX)
      const maxSz = dock === 'bottom'
        ? Math.max(300, Math.floor(window.innerHeight * 0.78))
        : Math.max(360, Math.floor(window.innerWidth * 0.65))
      setMaximized(false)
      setSizePx(Math.max(dock === 'bottom' ? 180 : 320, Math.min(maxSz, startSize + delta)))
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const handleInputOverride = (inp: PineInputDef, val: number | boolean | string) => {
    const nextOverrides = { ...activeFile.inputOverrides, [inp.id]: val }
    setFiles(prev => prev.map(f => f.id === activeFile.id ? { ...f, inputOverrides: nextOverrides } : f))
    if (activeFile.chartIndicatorId) runOnChart(nextOverrides)
  }

  const applyOptimizerParams = (nextOverrides: Record<string, number | boolean | string>) => {
    setFiles(prev => prev.map(f => f.id === activeFile.id ? { ...f, inputOverrides: nextOverrides } : f))
    runOnChart(nextOverrides)
    setTab('strategy')
  }

  const codeLines = useMemo(() => code.split('\n'), [code])
  const highlightedLines = useMemo(() => codeLines.map(highlightPineLine), [codeLines])
  const drawerStyle = dock === 'bottom'
    ? { height: maximized ? '72vh' : `${sizePx}px` }
    : { width: maximized ? '62vw' : `${Math.max(380, sizePx)}px` }

  const inspectIdx = hoveredBarIdx !== null && lastResult
    ? Math.max(0, Math.min(lastResult.barCount - 1, hoveredBarIdx))
    : (lastResult ? lastResult.barCount - 1 : -1)

  const stepBudgetPct = lastResult ? Math.min(100, (lastResult.stepsUsed / 5_000_000) * 100) : 0

  return (
    <section
      className={`sc-ide-drawer dock-${dock}`}
      style={drawerStyle}
      aria-label="Pine Script IDE"
      onDragOver={e => e.preventDefault()}
      onDrop={e => {
        e.preventDefault()
        const file = e.dataTransfer.files?.[0]
        if (file) void handleUploadFile(file)
      }}
    >
      <div className={`sc-ide-resizer dock-${dock}`} onMouseDown={startResize} title="Drag to resize Pine IDE" />

      <input
        ref={fileInputRef}
        type="file"
        accept=".pine,.txt"
        style={{ display: 'none' }}
        onChange={e => {
          const f = e.target.files?.[0]
          if (f) void handleUploadFile(f)
          e.target.value = ''
        }}
      />

      {/* File Tabs Bar */}
      <div className="sc-ide-filebar">
        <div className="sc-ide-filetabs" role="tablist" aria-label="Open Pine scripts">
          {files.map(f => {
            const isLib = /library\s*\(/.test(f.code)
            return (
              <div
                key={f.id}
                role="tab"
                aria-selected={f.id === activeFile.id}
                className={`sc-ide-filetab${f.id === activeFile.id ? ' active' : ''}`}
                onClick={() => setActiveFileId(f.id)}
                onDoubleClick={() => { setRenamingId(f.id); setRenameDraft(f.name) }}
              >
                {f.chartIndicatorId && <span className="sc-ide-live-dot" title="Active on chart" />}
                {isLib && <span className="sc-ide-lib-tag" title="Library tab (auto-importable by other tabs)">LIB</span>}
                {renamingId === f.id ? (
                  <input
                    className="sc-ide-rename-input"
                    value={renameDraft}
                    autoFocus
                    onChange={e => setRenameDraft(e.target.value)}
                    onBlur={commitRename}
                    onKeyDown={e => { if (e.key === 'Enter') commitRename(); if (e.key === 'Escape') setRenamingId(null) }}
                    onClick={e => e.stopPropagation()}
                  />
                ) : (
                  <span className="sc-ide-filename">{f.name}</span>
                )}
                {files.length > 1 && (
                  <button
                    type="button"
                    className="sc-ide-fileclose"
                    onClick={e => { e.stopPropagation(); closeFile(f.id) }}
                    aria-label={`Close ${f.name}`}
                  >
                    ×
                  </button>
                )}
              </div>
            )
          })}
          <button type="button" className="sc-ide-newfile" onClick={() => createNewFile()} title="New Pine script">
            +
          </button>
        </div>

        <div className="sc-ide-actions">
          <select
            className="sc-ide-select"
            value=""
            onChange={e => {
              const p = PINE_PRESETS.find(pr => pr.id === e.target.value)
              if (p) createNewFile(p)
            }}
            aria-label="Open template"
          >
            <option value="" disabled>Templates…</option>
            {PINE_PRESETS.map(p => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
          </select>

          <button type="button" className="sc-ide-btn" onClick={handleFormat} title="Format indentation">Format</button>
          <button type="button" className={`sc-ide-btn${findOpen ? ' active' : ''}`} onClick={() => { setFindOpen(v => !v); requestAnimationFrame(() => findInputRef.current?.focus()) }} title="Find & Replace (Ctrl/⌘+F)">Find</button>
          <button type="button" className="sc-ide-btn" onClick={() => fileInputRef.current?.click()} title="Import .pine file">Import</button>
          <button type="button" className="sc-ide-btn" onClick={handleDownloadActive} title="Download .pine file">Save</button>
          <button type="button" className="sc-ide-btn" onClick={() => { void handleShareLink() }} title="Copy shareable URL">
            {shareCopied ? 'Copied!' : 'Share'}
          </button>

          <button
            type="button"
            className="sc-ide-btn primary"
            onClick={() => runOnChart()}
            title="Compile & Add/Update on active chart (Ctrl/⌘+Enter)"
          >
            {activeFile.chartIndicatorId ? 'Update chart' : 'Add to chart'}
          </button>

          {activeFile.chartIndicatorId && (
            <button type="button" className="sc-ide-btn" onClick={handleRemoveFromChart}>Remove</button>
          )}

          <button
            type="button"
            className="sc-ide-iconbtn"
            onClick={onToggleDock}
            title={dock === 'bottom' ? 'Dock IDE to right split pane' : 'Dock IDE to bottom drawer'}
            aria-label="Toggle IDE dock position"
          >
            {dock === 'bottom' ? '◧' : '⬓'}
          </button>

          <button
            type="button"
            className="sc-ide-iconbtn"
            onClick={() => setMaximized(v => !v)}
            title={maximized ? 'Restore size' : 'Maximize IDE'}
            aria-label={maximized ? 'Restore size' : 'Maximize IDE'}
          >
            {maximized ? '▾' : '▴'}
          </button>

          <button type="button" className="sc-ide-iconbtn" onClick={onClose} title="Close Pine IDE" aria-label="Close Pine IDE">
            ✕
          </button>
        </div>
      </div>

      {/* Tool Tabs Bar */}
      <div className="sc-ide-toolbar">
        <div className="sc-ide-tooltabs">
          <button type="button" className={`sc-ide-tooltab${tab === 'editor' ? ' active' : ''}`} onClick={() => setTab('editor')}>Editor</button>
          <button type="button" className={`sc-ide-tooltab${tab === 'inputs' ? ' active' : ''}`} onClick={() => setTab('inputs')}>
            Inputs{compiled?.inputs.length ? ` (${compiled.inputs.length})` : ''}
          </button>
          <button type="button" className={`sc-ide-tooltab${tab === 'data' ? ' active' : ''}`} onClick={() => setTab('data')}>Data Window</button>
          <button type="button" className={`sc-ide-tooltab${tab === 'strategy' ? ' active' : ''}`} onClick={() => setTab('strategy')}>
            Strategy{strategyReport ? ` (${strategyReport.metrics.totalTrades})` : ''}
          </button>
          <button type="button" className={`sc-ide-tooltab${tab === 'optimizer' ? ' active' : ''}`} onClick={() => setTab('optimizer')}>Optimizer</button>
          <button type="button" className={`sc-ide-tooltab${tab === 'console' ? ' active' : ''}`} onClick={() => setTab('console')}>
            Console{liveError ? ' •' : ''}
          </button>
        </div>

        <div className="sc-ide-meta">
          <span className="sc-ide-badge">v{compiled?.meta.version ?? 5}</span>
          <span className="sc-ide-badge">{compiled?.meta.kind ?? 'indicator'}</span>
          {Object.keys(workspaceLibraries).length > 0 && (
            <span className="sc-ide-meta-dim" title="Open library tabs available for import">
              {Object.keys(workspaceLibraries).length / 2 | 0} lib(s)
            </span>
          )}
        </div>
      </div>

      {/* Inline Signature Help Strip */}
      {tab === 'editor' && signatureHelp && (
        <div className="sc-ide-sigbar">
          <span className="sc-ide-sig-icon">ƒ</span>
          <span>{signatureHelp}</span>
        </div>
      )}

      {/* Find & Replace Strip */}
      {findOpen && tab === 'editor' && (
        <div className="sc-ide-findbar">
          <input
            ref={findInputRef}
            className="sc-ide-findinput"
            placeholder="Find…"
            value={findQuery}
            onChange={e => setFindQuery(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') jumpFind(e.shiftKey ? -1 : 1); if (e.key === 'Escape') setFindOpen(false) }}
          />
          <span className="sc-ide-findcount">{findQuery ? `${findMatches.length} match${findMatches.length === 1 ? '' : 'es'}` : ''}</span>
          <button type="button" className="sc-ide-findbtn" onClick={() => jumpFind(-1)} title="Previous">↑</button>
          <button type="button" className="sc-ide-findbtn" onClick={() => jumpFind(1)} title="Next">↓</button>
          <input className="sc-ide-findinput" placeholder="Replace…" value={replaceQuery} onChange={e => setReplaceQuery(e.target.value)} />
          <button type="button" className="sc-ide-findbtn" onClick={handleReplaceOne}>Replace</button>
          <button type="button" className="sc-ide-findbtn" onClick={handleReplaceAll}>All</button>
          <button type="button" className="sc-ide-findbtn" onClick={() => setFindOpen(false)}>✕</button>
        </div>
      )}

      {/* Main Content Area */}
      <div className="sc-ide-content">
        {tab === 'editor' && (
          <div className="sc-ide-editor-wrap">
            <div ref={gutterRef} className="sc-ide-gutter" aria-hidden="true">
              {codeLines.map((_, idx) => {
                const ln = idx + 1
                const isErr = liveError?.line === ln
                const isCur = cursor.line === ln
                return (
                  <div key={ln} className={`sc-ide-ln${isCur ? ' active' : ''}${isErr ? ' error' : ''}`}>{ln}</div>
                )
              })}
            </div>

            <div className="sc-ide-code-layer">
              <div ref={highlightRef} className="sc-ide-highlight" aria-hidden="true">
                {highlightedLines.map((html, idx) => {
                  const ln = idx + 1
                  const isErr = liveError?.line === ln
                  const isCur = cursor.line === ln
                  return (
                    <div key={ln} className={`sc-ide-hl-line${isCur ? ' active' : ''}${isErr ? ' error' : ''}`} dangerouslySetInnerHTML={{ __html: html }} />
                  )
                })}
              </div>
              <textarea
                ref={textareaRef}
                className="sc-ide-textarea"
                value={code}
                onChange={e => {
                  updateActiveCode(e.target.value)
                  updateCursorFromEl(e.target)
                  computeAutocomplete(e.target.value, e.target.selectionStart, false)
                }}
                onKeyDown={handleEditorKeyDown}
                onKeyUp={e => updateCursorFromEl(e.currentTarget)}
                onClick={e => { updateCursorFromEl(e.currentTarget); setAcOpen(false) }}
                onScroll={syncScroll}
                spellCheck={false}
                autoCapitalize="off"
                autoComplete="off"
                autoCorrect="off"
                aria-label="Pine Script code editor"
              />

              {acOpen && acItems.length > 0 && (
                <div className="sc-ide-ac" role="listbox" aria-label="Pine Script completions">
                  {acItems.map((it, idx) => (
                    <button
                      key={`${it.kind}-${it.label}-${idx}`}
                      type="button"
                      role="option"
                      aria-selected={idx === acIdx}
                      className={`sc-ide-ac-item${idx === acIdx ? ' active' : ''}`}
                      onMouseDown={e => { e.preventDefault(); applyCompletion(it) }}
                    >
                      <span className={`sc-ide-ac-kind k-${it.kind}`}>{it.kind}</span>
                      <span className="sc-ide-ac-label">{it.label}</span>
                      <span className="sc-ide-ac-detail">{it.detail}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'inputs' && (
          <div className="sc-ide-panel-pad">
            {!compiled || compiled.inputs.length === 0 ? (
              <div className="sc-ide-empty">No <code>input.*</code> declarations found in this script.</div>
            ) : (
              <div className="sc-ide-inputs-grid">
                {compiled.inputs.map(inp => {
                  const val = inp.id in activeFile.inputOverrides ? activeFile.inputOverrides[inp.id] : inp.defval
                  return (
                    <label key={inp.id} className="sc-ide-input-row">
                      <span className="sc-ide-input-label">{inp.title}<small>{inp.type}</small></span>
                      {inp.type === 'bool' ? (
                        <input type="checkbox" checked={Boolean(val)} onChange={e => handleInputOverride(inp, e.target.checked)} />
                      ) : inp.type === 'source' ? (
                        <select className="sc-ide-select" value={String(val)} onChange={e => handleInputOverride(inp, e.target.value)}>
                          {SOURCES.map(s => <option key={s} value={s}>{s}</option>)}
                        </select>
                      ) : inp.type === 'color' ? (
                        <input type="color" value={typeof val === 'string' && val.startsWith('#') ? val.slice(0, 7) : '#2196f3'} onChange={e => handleInputOverride(inp, e.target.value)} />
                      ) : inp.type === 'int' || inp.type === 'float' ? (
                        <input type="number" className="sc-ide-numinput" value={Number(val)} min={inp.minval} max={inp.maxval} step={inp.step ?? (inp.type === 'int' ? 1 : 0.1)} onChange={e => handleInputOverride(inp, Number(e.target.value))} />
                      ) : (
                        <input type="text" className="sc-ide-numinput" value={String(val)} onChange={e => handleInputOverride(inp, e.target.value)} />
                      )}
                    </label>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'data' && (
          <div className="sc-ide-panel-pad">
            {!lastResult || inspectIdx < 0 ? (
              <div className="sc-ide-empty">Run a script on the chart, then hover any candle to inspect live values.</div>
            ) : (
              <div className="sc-ide-datawin">
                <div className="sc-ide-datawin-head">
                  <span>Bar #{inspectIdx}</span>
                  {lastBars[inspectIdx] && (
                    <span>
                      {new Date(lastBars[inspectIdx].timestamp).toISOString().replace('T', ' ').slice(0, 19)} UTC · O:{lastBars[inspectIdx].open} H:{lastBars[inspectIdx].high} L:{lastBars[inspectIdx].low} C:{lastBars[inspectIdx].close}
                    </span>
                  )}
                </div>
                <div className="sc-ide-inputs-grid">
                  {lastResult.plots.map(p => {
                    const v = p.values[inspectIdx]
                    const col = p.colors[inspectIdx] ?? p.defaultColor
                    return (
                      <div key={p.key} className="sc-ide-input-row">
                        <span className="sc-ide-input-label">
                          <span><i className="pk-swatch" style={{ background: col }} />{p.title}</span>
                          <small>plot ({p.style})</small>
                        </span>
                        <strong>{v !== undefined ? v.toFixed(4) : 'na'}</strong>
                      </div>
                    )
                  })}
                  {lastResult.alertConditions.map((a, idx) => (
                    <div key={`alert-${idx}`} className="sc-ide-input-row">
                      <span className="sc-ide-input-label">{a.title}<small>alertcondition</small></span>
                      <strong className={a.triggers[inspectIdx] ? 'pos' : ''}>{a.triggers[inspectIdx] ? 'TRUE' : 'false'}</strong>
                    </div>
                  ))}
                  {lastResult.strategy && (
                    <div className="sc-ide-input-row">
                      <span className="sc-ide-input-label">Strategy Equity<small>strategy.equity</small></span>
                      <strong>{lastResult.strategy.equityCurve[inspectIdx]?.toFixed(2) ?? '—'}</strong>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'strategy' && (
          <div className="sc-ide-panel-pad sc-ide-strategy">
            {!strategyReport ? (
              <div className="sc-ide-empty">Run a <code>strategy(...)</code> script to view backtest metrics, equity curve, and trade list.</div>
            ) : (
              <>
                <div className="sc-ide-strat-head">
                  <div className="sc-ide-metrics">
                    <div className="sc-ide-metric">
                      <span>Net Profit</span>
                      <strong className={strategyReport.metrics.netProfit >= 0 ? 'pos' : 'neg'}>
                        {strategyReport.metrics.netProfit.toFixed(2)} ({strategyReport.metrics.netProfitPercent.toFixed(2)}%)
                      </strong>
                    </div>
                    <div className="sc-ide-metric">
                      <span>Win Rate</span>
                      <strong>{strategyReport.metrics.winRate.toFixed(1)}%</strong>
                    </div>
                    <div className="sc-ide-metric">
                      <span>Profit Factor</span>
                      <strong>{Number.isFinite(strategyReport.metrics.profitFactor) ? strategyReport.metrics.profitFactor.toFixed(2) : '∞'}</strong>
                    </div>
                    <div className="sc-ide-metric">
                      <span>Max Drawdown</span>
                      <strong className="neg">{strategyReport.metrics.maxDrawdown.toFixed(2)} ({strategyReport.metrics.maxDrawdownPercent.toFixed(2)}%)</strong>
                    </div>
                    <div className="sc-ide-metric">
                      <span>Trades</span>
                      <strong>{strategyReport.metrics.totalTrades} ({strategyReport.metrics.winningTrades}W / {strategyReport.metrics.losingTrades}L)</strong>
                    </div>
                    <div className="sc-ide-metric">
                      <span>Sharpe</span>
                      <strong>{strategyReport.metrics.sharpeRatio.toFixed(2)}</strong>
                    </div>
                  </div>
                  <div className="sc-ide-export-row">
                    <button type="button" className="sc-ide-findbtn" onClick={() => downloadTradesCsv(strategyReport.trades, activeFile.name)}>Export CSV</button>
                    <button type="button" className="sc-ide-findbtn" onClick={() => downloadTradesJson(strategyReport, activeFile.name)}>Export JSON</button>
                  </div>
                </div>

                <InteractiveEquityChart report={strategyReport} bars={lastBars} />

                {strategyReport.trades.length > 0 && (
                  <div className="sc-ide-trades-wrap">
                    <table className="sc-ide-trades">
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Dir</th>
                          <th>Entry</th>
                          <th>Exit</th>
                          <th>Qty</th>
                          <th>Comm</th>
                          <th>PnL</th>
                          <th>PnL %</th>
                        </tr>
                      </thead>
                      <tbody>
                        {strategyReport.trades.slice(-60).reverse().map((tr, i) => (
                          <tr
                            key={`${tr.entryBarIndex}-${i}`}
                            className="clickable"
                            title="Click to scroll chart to this trade"
                            onClick={() => { void getActiveChart()?.scrollToTimestamp(tr.entryTime) }}
                          >
                            <td>{strategyReport.trades.length - i}</td>
                            <td className={tr.direction === 'long' ? 'pos' : 'neg'}>{tr.direction.toUpperCase()}</td>
                            <td>{tr.entryPrice.toFixed(2)}</td>
                            <td>{tr.exitPrice.toFixed(2)}</td>
                            <td>{tr.qty.toFixed(3)}</td>
                            <td>{tr.commission.toFixed(2)}</td>
                            <td className={tr.pnl >= 0 ? 'pos' : 'neg'}>{tr.pnl.toFixed(2)}</td>
                            <td className={tr.pnlPercent >= 0 ? 'pos' : 'neg'}>{tr.pnlPercent.toFixed(2)}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {tab === 'optimizer' && (
          <div className="sc-ide-panel-pad">
            <StrategyOptimizer
              compiled={compiled}
              bars={lastBars.length > 0 ? lastBars : (getActiveChart()?.getChart()?.getDataList() ?? [])}
              baseOverrides={activeFile.inputOverrides}
              libraries={workspaceLibraries}
              onApplyParams={applyOptimizerParams}
            />
          </div>
        )}

        {tab === 'console' && (
          <div className="sc-ide-console">
            <div className="sc-ide-console-bar">
              <span>Output, Diagnostics &amp; log.*</span>
              <button type="button" className="sc-ide-findbtn" onClick={() => setLogs([])}>Clear</button>
            </div>
            <div className="sc-ide-console-list">
              {logs.map(entry => (
                <div
                  key={entry.id}
                  className={`sc-ide-log ${entry.level}${entry.line || entry.barTimestamp ? ' clickable' : ''}`}
                  onClick={() => {
                    if (entry.line) jumpToLine(entry.line)
                    else if (entry.barTimestamp) void getActiveChart()?.scrollToTimestamp(entry.barTimestamp)
                  }}
                >
                  <span className="sc-ide-log-time">{entry.time}</span>
                  <span className="sc-ide-log-msg">{entry.message}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Bottom IDE Status & Profiler Bar */}
      <div className={`sc-ide-statusbar${liveError ? ' error' : ''}`}>
        <div className="sc-ide-status-left">
          {liveError ? (
            <button type="button" className="sc-ide-err-jump" onClick={() => jumpToLine(liveError.line)}>
              ✕ {liveError.message}
            </button>
          ) : (
            <span>✓ {compiled ? `${compiled.meta.title} · Ready` : 'Ready'}</span>
          )}
        </div>
        <div className="sc-ide-status-right">
          {lastResult && (
            <span title="Execution duration & sandbox step budget">
              {lastResult.durationMs.toFixed(1)}ms · {stepBudgetPct.toFixed(1)}% budget
            </span>
          )}
          <span>Ln {cursor.line}, Col {cursor.col}</span>
          <span>Ctrl+Space: Autocomplete</span>
        </div>
      </div>
    </section>
  )
}

export { decodePineShare }
