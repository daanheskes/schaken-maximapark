import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { Button } from '@ui/button'

interface AdminProfile {
  id: string
  nickname: string
  rating: string
  banned: boolean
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

  const loadProfiles = async (): Promise<void> => {
    if (!supabase) return
    setLoading(true)
    setError(null)
    const { data, error: loadError } = await supabase
      .from('profiles')
      .select('id,nickname,rating,banned')
      .order('nickname')
    setLoading(false)
    if (loadError) {
      setError(`Spelers konden niet worden geladen: ${loadError.message}`)
      return
    }
    setProfiles((data ?? []) as AdminProfile[])
  }

  useEffect(() => {
    if (open) void loadProfiles()
  }, [open])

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
          {loading ? (
            <p className="text-sm text-zinc-400">Laden...</p>
          ) : (
            <div className="grid gap-2">
              {profiles.map((profile) => (
                <div key={profile.id} className="flex items-center justify-between gap-3 rounded-md border border-zinc-800 p-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-white">{profile.nickname}</p>
                    <p className="text-xs text-zinc-500">{profile.rating}{profile.banned ? ' · gebanned' : ''}</p>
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
          )}
        </div>
      </div>
    </div>
  )
}
