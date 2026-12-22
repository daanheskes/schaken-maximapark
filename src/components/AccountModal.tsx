import { useEffect, useState } from 'react'
import { Button } from '@ui/button'
import { supabase } from '@/lib/supabase'

interface Profile {
  nickname: string
  rating: 'Beginner' | 'Gevorderd' | 'Expert'
  avatar_url?: string | null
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
  const [saveError, setSaveError] = useState<string | null>(null)
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [avatarFile, setAvatarFile] = useState<File | null>(null)
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !userId || !supabase) return
    void supabase.from('profiles').select('nickname, rating, avatar_url').eq('id', userId).single()
      .then(({ data, error }) => {
        if (error) {
          if (error.code !== 'PGRST116') {
            console.error('Profiel laden mislukt', error)
          }
          return
        }
        if (!data) return
        setNickname(data.nickname)
        setRating(data.rating as Profile['rating'])
        setAvatarUrl(data.avatar_url)
      })
  }, [open, userId])

  if (!open) return null

  const save = async (): Promise<void> => {
    if (!supabase || !userId || !nickname.trim()) return
    setSaving(true)
    setSaveError(null)
    let nextAvatarUrl = avatarUrl
    if (avatarFile) {
      if (avatarFile.size > 2 * 1024 * 1024) {
        setSaving(false)
        setSaveError('Je profielfoto mag maximaal 2 MB zijn.')
        return
      }
      const extension = avatarFile.name.split('.').pop()?.toLowerCase() || 'jpg'
      const path = `${userId}/avatar.${extension}`
      const { error: uploadError } = await supabase.storage.from('avatars').upload(path, avatarFile, {
        upsert: true,
        contentType: avatarFile.type,
      })
      if (uploadError) {
        setSaving(false)
        setSaveError(`Je profielfoto kon niet worden geüpload (${uploadError.message})`)
        return
      }
      nextAvatarUrl = `${supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl}?t=${Date.now()}`
    }
    const profile = { nickname: nickname.trim(), rating, avatar_url: nextAvatarUrl }
    const { error } = await supabase
      .from('profiles')
      .upsert({ id: userId, ...profile, updated_at: new Date().toISOString() })
    setSaving(false)
    if (error) {
      console.error('Profiel opslaan mislukt', error)
      setSaveError(`Je profiel kon niet worden opgeslagen (${error.code ?? 'onbekende fout'}): ${error.message}`)
      return
    }
    onSaved(profile)
    onClose()
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4" onMouseDown={onClose}>
      <div className="w-full max-w-md rounded-lg border border-zinc-700 bg-zinc-950 p-5" onMouseDown={(event) => event.stopPropagation()}>
        <h2 className="text-xl font-semibold text-white">Mijn account</h2>
        <div className="mt-4 grid gap-4">
          <div className="flex items-center gap-3">
            {avatarPreview || avatarUrl ? (
              <img src={avatarPreview ?? avatarUrl ?? undefined} alt="" className="h-16 w-16 rounded-full border border-zinc-700 object-cover" />
            ) : (
              <div className="flex h-16 w-16 items-center justify-center rounded-full border border-zinc-700 bg-zinc-800 text-xl font-semibold text-zinc-300">
                {nickname.trim().charAt(0).toUpperCase() || '?'}
              </div>
            )}
            <label className="cursor-pointer rounded-md border border-zinc-700 px-3 py-2 text-sm text-zinc-200 hover:bg-zinc-800">
              Foto kiezen
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0] ?? null
                  setAvatarFile(file)
                  setAvatarPreview(file ? URL.createObjectURL(file) : null)
                }}
              />
            </label>
          </div>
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
          {saveError && <p role="alert" className="text-sm text-red-300">{saveError}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>Annuleren</Button>
            <Button onClick={() => void save()} disabled={saving || !nickname.trim()}>{saving ? 'Opslaan...' : 'Opslaan'}</Button>
          </div>
        </div>
      </div>
    </div>
  )
}
