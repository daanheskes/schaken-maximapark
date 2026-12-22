import { useEffect, useState } from 'react'
import { Button } from '@ui/button'
import { supabase } from '@/lib/supabase'

interface Profile {
  nickname: string
  rating: 'Beginner' | 'Gevorderd' | 'Expert'
}

interface AccountModalProps {
  open: boolean
  userId: string | null
  onClose: () => void
  onSaved: (profile: Profile) => void
}

export default function AccountModal({ open, userId, onClose, onSaved }: AccountModalProps) {
  const [nickname, setNickname] = useState('')
  const [rating, setRating] = useState<Profile['rating']>('Beginner')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open || !userId || !supabase) return
    void supabase.from('profiles').select('nickname, rating').eq('id', userId).single()
      .then(({ data }) => {
        if (!data) return
        setNickname(data.nickname)
        setRating(data.rating as Profile['rating'])
      })
  }, [open, userId])

  if (!open) return null

  const save = async (): Promise<void> => {
    if (!supabase || !userId || !nickname.trim()) return
    setSaving(true)
    const profile = { nickname: nickname.trim(), rating }
    await supabase.from('profiles').upsert({ id: userId, ...profile, updated_at: new Date().toISOString() })
    onSaved(profile)
    setSaving(false)
    onClose()
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4" onMouseDown={onClose}>
      <div className="w-full max-w-md rounded-lg border border-zinc-700 bg-zinc-950 p-5" onMouseDown={(event) => event.stopPropagation()}>
        <h2 className="text-xl font-semibold text-white">Mijn account</h2>
        <div className="mt-4 grid gap-4">
          <label className="grid gap-1.5 text-sm text-zinc-300">
            Getoonde naam
            <input value={nickname} onChange={(event) => setNickname(event.target.value)} className="h-10 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-white" />
          </label>
          <label className="grid gap-1.5 text-sm text-zinc-300">
            Niveau
            <select value={rating} onChange={(event) => setRating(event.target.value as Profile['rating'])} className="h-10 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-white">
              <option value="Beginner">Beginner</option>
              <option value="Gevorderd">Gevorderd</option>
              <option value="Expert">Expert</option>
            </select>
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>Annuleren</Button>
            <Button onClick={() => void save()} disabled={saving || !nickname.trim()}>{saving ? 'Opslaan...' : 'Opslaan'}</Button>
          </div>
        </div>
      </div>
    </div>
  )
}
