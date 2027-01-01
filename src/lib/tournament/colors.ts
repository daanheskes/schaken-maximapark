import type { Color, PairedGame } from './types.ts'

/** Number of white games minus number of black games per player. BYEs do not count. */
export function colorBalance(games: PairedGame[]): Map<string, number> {
  const balance = new Map<string, number>()
  for (const game of games) {
    if (game.blackId === null) continue
    balance.set(game.whiteId, (balance.get(game.whiteId) ?? 0) + 1)
    balance.set(game.blackId, (balance.get(game.blackId) ?? 0) - 1)
  }
  return balance
}

/** Colours per player in playing order, used to limit repeated colours (Swiss). */
export function colorHistory(games: PairedGame[]): Map<string, Color[]> {
  const history = new Map<string, Color[]>()
  const push = (id: string, color: Color) => {
    const list = history.get(id)
    if (list) list.push(color)
    else history.set(id, [color])
  }
  for (const game of [...games].sort((a, b) => a.round - b.round || a.matchIndex - b.matchIndex)) {
    if (game.blackId === null) continue
    push(game.whiteId, 'white')
    push(game.blackId, 'black')
  }
  return history
}

/**
 * Flips colours of `mutable` games (in place) until no player can be balanced any further,
 * taking the colours of the already played `fixed` games into account.
 */
export function balanceColors(mutable: PairedGame[], fixed: PairedGame[] = []): void {
  const balance = colorBalance([...fixed, ...mutable])
  const value = (id: string) => balance.get(id) ?? 0

  // Reverse a white -> black chain from a player with too many whites to one with too few.
  const findPath = (start: string): PairedGame[] | null => {
    const queue: Array<{ id: string; path: PairedGame[] }> = [{ id: start, path: [] }]
    const seen = new Set([start])
    for (let i = 0; i < queue.length; i++) {
      const { id, path } = queue[i]
      for (const game of mutable) {
        if (game.whiteId !== id || game.blackId === null || seen.has(game.blackId)) continue
        const next = [...path, game]
        // A difference of 2 would only swap the imbalance around and never terminate.
        if (value(start) - value(game.blackId) > 2) return next
        seen.add(game.blackId)
        queue.push({ id: game.blackId, path: next })
      }
    }
    return null
  }

  let changed = true
  while (changed) {
    changed = false
    for (const id of [...balance.keys()].sort((a, b) => value(b) - value(a))) {
      if (value(id) < 1) continue
      const path = findPath(id)
      if (!path) continue
      const end = path[path.length - 1].blackId as string
      balance.set(id, value(id) - 2)
      balance.set(end, value(end) + 2)
      for (const game of path) {
        const white = game.whiteId
        game.whiteId = game.blackId as string
        game.blackId = white
      }
      changed = true
      break
    }
  }
}
