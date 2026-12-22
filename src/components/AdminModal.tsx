import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { Button } from '@ui/button'

interface AdminProfile {
  id: string
  nickname: string
  rating: string
  banned: boolean
  last_active_at: string | null
  email: string | null
}

interface AdminModalProps {
  open: boolean
  onClose: () => void
  currentUserId: string | null
}

export default function AdminModal({ open, onClose, currentUserId }: AdminModalProps) {
  const [profiles, setProfiles] = useState<AdminProfile[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busyUserId, setBusyUserId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [page, setPage] = useState(0)
  const [total, setTotal] = useState(0)
  const [activeTab, setActiveTab] = useState<'all' | 'banned'>('all')
  const pageSize = 25

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setDebouncedSearch(search)
      setPage(0)
    }, 300)
    return () => window.clearTimeout(timeout)
  }, [search])

  const loadProfiles = async (): Promise<void> => {
    if (!supabase) return
    setLoading(true)
    setError(null)
    const { data, error: loadError } = await supabase.rpc('admin_list_profiles', {
      search_term: debouncedSearch.trim(),
      banned_only: activeTab === 'banned',
      page_number: page,
      page_size: pageSize,
    })

    setLoading(false)
    if (loadError) {
      setError(`Spelers konden niet worden geladen: ${loadError.message}`)
      return
    }
    const rows = (data ?? []) as Array<{
      profile_id: string
      profile_nickname: string
      profile_rating: string
      profile_banned: boolean
      profile_last_active_at: string | null
      profile_email: string | null
      total_count: number
    }>
    setProfiles(rows.map((row) => ({
      id: row.profile_id,
      nickname: row.profile_nickname,
      rating: row.profile_rating,
      banned: row.profile_banned,
      last_active_at: row.profile_last_active_at,
      email: row.profile_email,
    })))
    setTotal(rows[0]?.total_count ?? 0)
  }

  useEffect(() => {
    if (open) void loadProfiles()
  }, [open, debouncedSearch, page, activeTab])

  if (!open) return null

  const changeBan = async (profile: AdminProfile): Promise<void> => {
    if (!supabase) return
    const action = profile.banned ? 'unban' : 'ban'
    const reason = action === 'ban' ? window.prompt('Reden voor de ban (optioneel):') : ''
    if (action === 'ban' && reason === null) return
    if (!window.confirm(`${profile.nickname} ${action === 'ban' ? 'permanent bannen' : 'de-ban uitvoeren'}?`)) return

    setBusyUserId(profile.id)
    setError(null)
    const { error: actionError } = await supabase.functions.invoke('admin-actions', {
      body: { action, targetUserId: profile.id, reason },
    })
    setBusyUserId(null)
    if (actionError) {
      setError(`Beheeractie mislukt: ${actionError.message}`)
      return
    }
    await loadProfiles()
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4" onMouseDown={onClose}>
      <div
        className="max-h-[85vh] w-full max-w-2xl overflow-hidden rounded-lg border border-zinc-700 bg-zinc-950"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <h2 className="text-xl font-semibold text-white">Beheerpaneel</h2>
          <Button variant="ghost" onClick={onClose}>Sluiten</Button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto p-5">
          {error && <p role="alert" className="mb-4 text-sm text-red-300">{error}</p>}
          <div className="mb-4 flex gap-2">
            <Button
              variant={activeTab === 'all' ? 'default' : 'outline'}
              onClick={() => {
                setActiveTab('all')
                setPage(0)
              }}
            >
              Alle spelers
            </Button>
            <Button
              variant={activeTab === 'banned' ? 'default' : 'outline'}
              onClick={() => {
                setActiveTab('banned')
                setPage(0)
              }}
            >
              Verbannen spelers
            </Button>
          </div>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Zoek op naam of e-mailadres..."
            className="mb-4 w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white outline-none focus:border-green-600"
          />
          {loading ? (
            <p className="text-sm text-zinc-400">Laden...</p>
          ) : (
            <>
              <div className="grid gap-2">
                {profiles.map((profile) => (
                  <div key={profile.id} className="flex items-center justify-between gap-3 rounded-md border border-zinc-800 p-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-white">{profile.nickname}</p>
                      <p className="text-xs text-zinc-500">
                        {profile.rating}
                        {profile.email ? ` · ${profile.email}` : ''}
                        {profile.last_active_at
                          ? ` · actief ${new Intl.DateTimeFormat('nl-NL', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(profile.last_active_at))}`
                          : ' · nog niet actief'}
                        {profile.banned ? ' · gebanned' : ''}
                      </p>
                    </div>
                    {profile.id !== currentUserId && (
                      <Button
                        variant={profile.banned ? 'outline' : 'default'}
                        className={!profile.banned ? 'bg-red-700 hover:bg-red-600' : ''}
                        disabled={busyUserId === profile.id}
                        onClick={() => void changeBan(profile)}
                      >
                        {busyUserId === profile.id ? 'Bezig...' : profile.banned ? 'Debannen' : 'Bannen'}
                      </Button>
                    )}
                  </div>
                ))}
              </div>
              {profiles.length === 0 && <p className="text-sm text-zinc-400">Geen spelers gevonden.</p>}
              {total > pageSize && (
                <div className="mt-4 flex items-center justify-between text-sm text-zinc-400">
                  <Button variant="outline" disabled={page === 0} onClick={() => setPage((current) => current - 1)}>Vorige</Button>
                  <span>Pagina {page + 1} van {Math.ceil(total / pageSize)}</span>
                  <Button variant="outline" disabled={(page + 1) * pageSize >= total} onClick={() => setPage((current) => current + 1)}>Volgende</Button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
