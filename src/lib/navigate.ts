/** Client-side navigation; App listens for popstate to pick up the new route. */
export function navigate(path: string, { replace = false }: { replace?: boolean } = {}): void {
  window.history[replace ? 'replaceState' : 'pushState']({}, '', path)
  window.dispatchEvent(new PopStateEvent('popstate'))
  window.scrollTo(0, 0)
}

export const tournamentPath = (eventId: string): string => `/toernooi/${encodeURIComponent(eventId)}`
