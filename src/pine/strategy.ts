import type { KLineData } from 'klinecharts'
import { arg, toNum, toStr, type ResolvedArgs } from './stdlib'
import type {
  PineStrategyConfig,
  PineStrategyMarker,
  PineStrategyMetrics,
  PineStrategyReport,
  PineStrategyTrade,
  PineValue
} from './types'

export const DEFAULT_STRATEGY_CONFIG: PineStrategyConfig = {
  initialCapital: 100_000,
  defaultQtyType: 'fixed',
  defaultQtyValue: 1,
  commissionType: 'percent',
  commissionValue: 0,
  slippage: 0,
  pyramiding: 1
}

interface OpenLot {
  id: string
  direction: 'long' | 'short'
  qty: number
  entryPrice: number
  entryBarIndex: number
  entryTime: number
  entryCommission: number
  comment: string
}

interface PendingOrder {
  kind: 'entry' | 'order' | 'close'
  id: string
  direction?: 'long' | 'short'
  qty?: number
  qtyPercent?: number
  limit?: number
  stop?: number
  comment: string
}

interface PendingExit {
  id: string
  fromEntry: string
  qty?: number
  qtyPercent?: number
  limit?: number
  stop?: number
  profit?: number
  loss?: number
  comment: string
}

export class PineStrategyBroker {
  readonly config: PineStrategyConfig
  private cash: number
  private openLots: OpenLot[] = []
  private pendingOrders: PendingOrder[] = []
  private pendingExits: PendingExit[] = []
  private trades: PineStrategyTrade[] = []
  private markers: PineStrategyMarker[] = []
  private equityCurve: number[] = []
  private grossProfit = 0
  private grossLoss = 0
  private realizedPnl = 0
  private winCount = 0
  private lossCount = 0
  private evenCount = 0

  constructor (config: Partial<PineStrategyConfig> = {}) {
    this.config = { ...DEFAULT_STRATEGY_CONFIG, ...config }
    this.cash = this.config.initialCapital
  }

  // -------------------------------------------------------------------------
  // Readable Pine strategy.* state properties
  // -------------------------------------------------------------------------

  get positionSize (): number {
    let size = 0
    for (const lot of this.openLots) {
      size += lot.direction === 'long' ? lot.qty : -lot.qty
    }
    return size
  }

  get positionAvgPrice (): number {
    let totalQty = 0
    let totalCost = 0
    for (const lot of this.openLots) {
      totalQty += lot.qty
      totalCost += lot.qty * lot.entryPrice
    }
    return totalQty > 0 ? totalCost / totalQty : 0
  }

  openProfitAt (markPrice: number): number {
    let pnl = 0
    for (const lot of this.openLots) {
      const diff = lot.direction === 'long'
        ? markPrice - lot.entryPrice
        : lot.entryPrice - markPrice
      pnl += diff * lot.qty
    }
    return pnl
  }

  equityAt (markPrice: number): number {
    return this.cash + this.openProfitAt(markPrice)
  }

  getProperty (prop: string, markPrice: number): PineValue {
    switch (prop) {
      case 'position_size': return this.positionSize
      case 'position_avg_price': return this.positionAvgPrice
      case 'equity': return this.equityAt(markPrice)
      case 'netprofit': return this.realizedPnl
      case 'openprofit': return this.openProfitAt(markPrice)
      case 'grossprofit': return this.grossProfit
      case 'grossloss': return this.grossLoss
      case 'closedtrades': return this.trades.length
      case 'opentrades': return this.openLots.length
      case 'wintrades': return this.winCount
      case 'losstrades': return this.lossCount
      case 'eventrades': return this.evenCount
      case 'initial_capital': return this.config.initialCapital
      default: return null
    }
  }

  // -------------------------------------------------------------------------
  // Script API calls (queued on current bar, filled on next bar's open / range)
  // -------------------------------------------------------------------------

  handleCall (fn: string, args: ResolvedArgs): PineValue {
    switch (fn) {
      case 'entry': {
        const id = toStr(arg(args, 0, 'id', 'Entry'))
        const dirRaw = toStr(arg(args, 1, 'direction', 'long'))
        const direction: 'long' | 'short' = dirRaw === 'short' ? 'short' : 'long'
        const qty = toNum(arg(args, 2, 'qty')) ?? undefined
        const limit = toNum(arg(args, 3, 'limit')) ?? undefined
        const stop = toNum(arg(args, 4, 'stop')) ?? undefined
        const comment = toStr(arg(args, -1, 'comment', ''))
        // Replace existing pending entry with same id
        this.pendingOrders = this.pendingOrders.filter(o => !(o.kind === 'entry' && o.id === id))
        this.pendingOrders.push({ kind: 'entry', id, direction, qty, limit, stop, comment })
        return null
      }

      case 'order': {
        const id = toStr(arg(args, 0, 'id', 'Order'))
        const dirRaw = toStr(arg(args, 1, 'direction', 'long'))
        const direction: 'long' | 'short' = dirRaw === 'short' ? 'short' : 'long'
        const qty = toNum(arg(args, 2, 'qty')) ?? undefined
        const limit = toNum(arg(args, 3, 'limit')) ?? undefined
        const stop = toNum(arg(args, 4, 'stop')) ?? undefined
        const comment = toStr(arg(args, -1, 'comment', ''))
        this.pendingOrders = this.pendingOrders.filter(o => !(o.kind === 'order' && o.id === id))
        this.pendingOrders.push({ kind: 'order', id, direction, qty, limit, stop, comment })
        return null
      }

      case 'exit': {
        const id = toStr(arg(args, 0, 'id', 'Exit'))
        const fromEntry = toStr(arg(args, 1, 'from_entry', ''))
        const qty = toNum(arg(args, 2, 'qty')) ?? undefined
        const qtyPercent = toNum(arg(args, 3, 'qty_percent')) ?? undefined
        const profit = toNum(arg(args, 4, 'profit')) ?? undefined
        const limit = toNum(arg(args, 5, 'limit')) ?? undefined
        const loss = toNum(arg(args, 6, 'loss')) ?? undefined
        const stop = toNum(arg(args, 7, 'stop')) ?? undefined
        const comment = toStr(arg(args, -1, 'comment', ''))
        this.pendingExits = this.pendingExits.filter(e => e.id !== id)
        this.pendingExits.push({ id, fromEntry, qty, qtyPercent, profit, limit, stop, loss, comment })
        return null
      }

      case 'close': {
        const id = toStr(arg(args, 0, 'id', ''))
        const comment = toStr(arg(args, 1, 'comment', ''))
        const qty = toNum(arg(args, 2, 'qty')) ?? undefined
        const qtyPercent = toNum(arg(args, 3, 'qty_percent')) ?? undefined
        this.pendingOrders.push({ kind: 'close', id, qty, qtyPercent, comment })
        return null
      }

      case 'close_all': {
        const comment = toStr(arg(args, 0, 'comment', ''))
        this.pendingOrders.push({ kind: 'close', id: '', comment })
        return null
      }

      case 'cancel': {
        const id = toStr(arg(args, 0, 'id', ''))
        this.pendingOrders = this.pendingOrders.filter(o => o.id !== id)
        this.pendingExits = this.pendingExits.filter(e => e.id !== id)
        return null
      }

      case 'cancel_all': {
        this.pendingOrders = []
        this.pendingExits = []
        return null
      }

      default:
        return null
    }
  }

  // -------------------------------------------------------------------------
  // Deterministic bar-by-bar order execution
  // -------------------------------------------------------------------------

  private computeCommission (qty: number, price: number): number {
    const { commissionType, commissionValue } = this.config
    if (commissionValue <= 0) return 0
    if (commissionType === 'percent') return qty * price * (commissionValue / 100)
    if (commissionType === 'cash_per_contract') return qty * commissionValue
    return commissionValue // cash_per_order
  }

  private applySlippage (price: number, isBuy: boolean): number {
    const slip = this.config.slippage
    if (slip <= 0) return price
    return isBuy ? price + slip : Math.max(0, price - slip)
  }

  private resolveOrderQty (explicitQty: number | undefined, price: number): number {
    if (explicitQty !== undefined && explicitQty > 0) return explicitQty
    const { defaultQtyType, defaultQtyValue } = this.config
    if (defaultQtyType === 'fixed') return Math.max(0, defaultQtyValue)
    if (defaultQtyType === 'cash') return price > 0 ? defaultQtyValue / price : 0
    // percent_of_equity
    const eq = Math.max(0, this.equityAt(price))
    return price > 0 ? (eq * (defaultQtyValue / 100)) / price : 0
  }

  private closeLots (
    barIndex: number,
    time: number,
    rawPrice: number,
    exitId: string,
    comment: string,
    filterId?: string,
    targetQty?: number,
    qtyPercent?: number
  ): void {
    const matching = filterId
      ? this.openLots.filter(l => l.id === filterId)
      : [...this.openLots]
    if (matching.length === 0) return

    const totalAvail = matching.reduce((s, l) => s + l.qty, 0)
    let remaining = targetQty !== undefined
      ? Math.min(totalAvail, targetQty)
      : qtyPercent !== undefined
        ? totalAvail * (Math.max(0, Math.min(100, qtyPercent)) / 100)
        : totalAvail
    if (remaining <= 0) return

    let closedQty = 0
    let closedPnl = 0
    const dir = matching[0].direction
    const fillPrice = this.applySlippage(rawPrice, dir === 'short')

    for (const lot of matching) {
      if (remaining <= 0) break
      const take = Math.min(lot.qty, remaining)
      const ratio = take / lot.qty
      const entryCommShare = lot.entryCommission * ratio
      const exitComm = this.computeCommission(take, fillPrice)
      const grossPnl = (lot.direction === 'long' ? fillPrice - lot.entryPrice : lot.entryPrice - fillPrice) * take
      const netPnl = grossPnl - entryCommShare - exitComm
      const notional = lot.entryPrice * take

      this.cash += grossPnl - exitComm
      this.realizedPnl += netPnl
      if (netPnl > 0) { this.grossProfit += netPnl; this.winCount++ }
      else if (netPnl < 0) { this.grossLoss += Math.abs(netPnl); this.lossCount++ }
      else { this.evenCount++ }

      this.trades.push({
        id: lot.id,
        direction: lot.direction,
        entryBarIndex: lot.entryBarIndex,
        entryTime: lot.entryTime,
        entryPrice: lot.entryPrice,
        exitBarIndex: barIndex,
        exitTime: time,
        exitPrice: fillPrice,
        qty: take,
        commission: entryCommShare + exitComm,
        pnl: netPnl,
        pnlPercent: notional > 0 ? (netPnl / notional) * 100 : 0,
        entryComment: lot.comment,
        exitComment: comment || exitId
      })

      lot.qty -= take
      lot.entryCommission -= entryCommShare
      remaining -= take
      closedQty += take
      closedPnl += netPnl
    }

    this.openLots = this.openLots.filter(l => l.qty > 1e-12)
    if (closedQty > 0) {
      this.markers.push({
        barIndex,
        time,
        price: fillPrice,
        action: dir === 'long' ? 'exit_long' : 'exit_short',
        id: exitId || filterId || 'Exit',
        qty: closedQty,
        comment: comment || exitId,
        pnl: closedPnl
      })
    }
  }

  private openPosition (
    barIndex: number,
    time: number,
    rawPrice: number,
    id: string,
    direction: 'long' | 'short',
    explicitQty: number | undefined,
    comment: string,
    reverseOpposite: boolean
  ): void {
    // If reversing an opposite position (standard `strategy.entry` behavior)
    if (reverseOpposite && this.openLots.length > 0 && this.openLots[0].direction !== direction) {
      this.closeLots(barIndex, time, rawPrice, id, comment || `Reverse to ${direction}`)
    }

    // Enforce pyramiding limit for same direction
    const sameDirCount = this.openLots.filter(l => l.direction === direction).length
    if (sameDirCount >= this.config.pyramiding) return

    const fillPrice = this.applySlippage(rawPrice, direction === 'long')
    const qty = this.resolveOrderQty(explicitQty, fillPrice)
    if (qty <= 0) return

    const comm = this.computeCommission(qty, fillPrice)
    this.cash -= comm
    this.openLots.push({
      id,
      direction,
      qty,
      entryPrice: fillPrice,
      entryBarIndex: barIndex,
      entryTime: time,
      entryCommission: comm,
      comment
    })

    this.markers.push({
      barIndex,
      time,
      price: fillPrice,
      action: direction === 'long' ? 'entry_long' : 'entry_short',
      id,
      qty,
      comment: comment || id
    })
  }

  /**
   * Processes pending orders & exit brackets at the start of `bar` (before running the script on `bar`).
   */
  processBar (bar: KLineData, barIndex: number): void {
    // 1. Process pending market / limit / stop orders from previous bar
    const remainingOrders: PendingOrder[] = []
    for (const order of this.pendingOrders) {
      if (order.kind === 'close') {
        this.closeLots(barIndex, bar.timestamp, bar.open, order.id || 'Close', order.comment, order.id || undefined, order.qty, order.qtyPercent)
        continue
      }

      const dir = order.direction ?? 'long'
      let fillPrice: number | null = null

      if (order.limit === undefined && order.stop === undefined) {
        // Market order fills at bar open
        fillPrice = bar.open
      } else if (order.limit !== undefined && order.stop === undefined) {
        // Limit order
        if (dir === 'long' && bar.low <= order.limit) {
          fillPrice = Math.min(bar.open, order.limit)
        } else if (dir === 'short' && bar.high >= order.limit) {
          fillPrice = Math.max(bar.open, order.limit)
        }
      } else if (order.stop !== undefined && order.limit === undefined) {
        // Stop order
        if (dir === 'long' && bar.high >= order.stop) {
          fillPrice = Math.max(bar.open, order.stop)
        } else if (dir === 'short' && bar.low <= order.stop) {
          fillPrice = Math.min(bar.open, order.stop)
        }
      } else if (order.stop !== undefined && order.limit !== undefined) {
        // Stop-limit order
        if (dir === 'long' && bar.high >= order.stop && bar.low <= order.limit) {
          fillPrice = Math.min(order.limit, Math.max(bar.open, order.stop))
        } else if (dir === 'short' && bar.low <= order.stop && bar.high >= order.limit) {
          fillPrice = Math.max(order.limit, Math.min(bar.open, order.stop))
        }
      }

      if (fillPrice !== null) {
        this.openPosition(
          barIndex,
          bar.timestamp,
          fillPrice,
          order.id,
          dir,
          order.qty,
          order.comment,
          order.kind === 'entry'
        )
      } else {
        remainingOrders.push(order)
      }
    }
    this.pendingOrders = remainingOrders

    // 2. Process exit brackets (stop-loss checked conservatively before take-profit)
    if (this.openLots.length > 0 && this.pendingExits.length > 0) {
      const remainingExits: PendingExit[] = []
      for (const ex of this.pendingExits) {
        const targetLots = ex.fromEntry
          ? this.openLots.filter(l => l.id === ex.fromEntry)
          : this.openLots
        if (targetLots.length === 0) {
          remainingExits.push(ex)
          continue
        }
        const dir = targetLots[0].direction
        const avgEntry = targetLots.reduce((s, l) => s + l.entryPrice * l.qty, 0) /
          targetLots.reduce((s, l) => s + l.qty, 0)

        const stopPrice = ex.stop !== undefined
          ? ex.stop
          : ex.loss !== undefined
            ? (dir === 'long' ? avgEntry - ex.loss : avgEntry + ex.loss)
            : undefined
        const limitPrice = ex.limit !== undefined
          ? ex.limit
          : ex.profit !== undefined
            ? (dir === 'long' ? avgEntry + ex.profit : avgEntry - ex.profit)
            : undefined

        let hitPrice: number | null = null
        let hitComment = ex.comment

        // Conservative: check stop before limit
        if (stopPrice !== undefined) {
          if (dir === 'long' && bar.low <= stopPrice) {
            hitPrice = Math.min(bar.open, stopPrice)
            hitComment = hitComment || `${ex.id} (SL)`
          } else if (dir === 'short' && bar.high >= stopPrice) {
            hitPrice = Math.max(bar.open, stopPrice)
            hitComment = hitComment || `${ex.id} (SL)`
          }
        }
        if (hitPrice === null && limitPrice !== undefined) {
          if (dir === 'long' && bar.high >= limitPrice) {
            hitPrice = Math.max(bar.open, limitPrice)
            hitComment = hitComment || `${ex.id} (TP)`
          } else if (dir === 'short' && bar.low <= limitPrice) {
            hitPrice = Math.min(bar.open, limitPrice)
            hitComment = hitComment || `${ex.id} (TP)`
          }
        }

        if (hitPrice !== null) {
          this.closeLots(barIndex, bar.timestamp, hitPrice, ex.id, hitComment, ex.fromEntry || undefined, ex.qty, ex.qtyPercent)
        } else {
          remainingExits.push(ex)
        }
      }
      this.pendingExits = remainingExits
    }
  }

  /**
   * Records bar-end equity after the script has evaluated `bar`.
   */
  recordBarClose (bar: KLineData): void {
    this.equityCurve.push(this.equityAt(bar.close))
  }

  buildReport (): PineStrategyReport {
    const init = this.config.initialCapital
    const finalEquity = this.equityCurve.length > 0
      ? this.equityCurve[this.equityCurve.length - 1]
      : init
    const netProfit = finalEquity - init
    const netProfitPercent = init > 0 ? (netProfit / init) * 100 : 0

    // Max drawdown from equity curve
    let peak = init
    let maxDD = 0
    let maxDDPct = 0
    for (const eq of this.equityCurve) {
      if (eq > peak) peak = eq
      const dd = peak - eq
      if (dd > maxDD) {
        maxDD = dd
        maxDDPct = peak > 0 ? (dd / peak) * 100 : 0
      }
    }

    // Trade statistics
    const totalTrades = this.trades.length
    const winRate = totalTrades > 0 ? (this.winCount / totalTrades) * 100 : 0
    const profitFactor = this.grossLoss > 0
      ? this.grossProfit / this.grossLoss
      : (this.grossProfit > 0 ? Infinity : 0)
    const avgTrade = totalTrades > 0 ? this.realizedPnl / totalTrades : 0
    const avgWin = this.winCount > 0 ? this.grossProfit / this.winCount : 0
    const avgLoss = this.lossCount > 0 ? -this.grossLoss / this.lossCount : 0

    // Simple per-bar return Sharpe ratio (unannualized)
    let sharpeRatio = 0
    if (this.equityCurve.length > 2) {
      const returns: number[] = []
      for (let i = 1; i < this.equityCurve.length; i++) {
        const prev = this.equityCurve[i - 1]
        if (prev > 0) returns.push((this.equityCurve[i] - prev) / prev)
      }
      if (returns.length > 1) {
        const mean = returns.reduce((a, b) => a + b, 0) / returns.length
        const variance = returns.reduce((s, r) => s + (r - mean) * (r - mean), 0) / returns.length
        const sd = Math.sqrt(variance)
        sharpeRatio = sd > 0 ? mean / sd : 0
      }
    }

    const metrics: PineStrategyMetrics = {
      initialCapital: init,
      finalEquity,
      netProfit,
      netProfitPercent,
      grossProfit: this.grossProfit,
      grossLoss: this.grossLoss,
      profitFactor,
      maxDrawdown: maxDD,
      maxDrawdownPercent: maxDDPct,
      totalTrades,
      winningTrades: this.winCount,
      losingTrades: this.lossCount,
      evenTrades: this.evenCount,
      winRate,
      avgTrade,
      avgWin,
      avgLoss,
      sharpeRatio
    }

    return {
      config: { ...this.config },
      trades: this.trades,
      markers: this.markers,
      equityCurve: this.equityCurve,
      metrics
    }
  }
}
