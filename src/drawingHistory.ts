export class DrawingHistory<T> {
  private states: string[] = []
  private labels: string[] = []
  private index = -1
  constructor (private readonly limit = 100) {}

  reset (state: T) { this.states = [JSON.stringify(state)]; this.labels = ['']; this.index = 0 }

  record (state: T, label = '') {
    const next = JSON.stringify(state)
    if (next === this.states[this.index]) return
    this.states = [...this.states.slice(0, this.index + 1), next]
    this.labels = [...this.labels.slice(0, this.index + 1), label]
    if (this.states.length > this.limit + 1) { this.states.shift(); this.labels.shift() }
    this.index = this.states.length - 1
  }

  get canUndo () { return this.index > 0 }
  get canRedo () { return this.index < this.states.length - 1 }
  get undoLabel () { return this.canUndo ? this.labels[this.index] : '' }
  get redoLabel () { return this.canRedo ? this.labels[this.index + 1] : '' }
  undo (): T | null { return this.canUndo ? JSON.parse(this.states[--this.index]) : null }
  redo (): T | null { return this.canRedo ? JSON.parse(this.states[++this.index]) : null }
}
