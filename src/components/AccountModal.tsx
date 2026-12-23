import { useEffect, useState } from 'react'
import { Button } from '@ui/button'
import { supabase } from '@/lib/supabase'
import { containsInappropriateName, getSafeDisplayName } from '@/lib/utils'

interface Profile {
  nickname: string
  rating: 'Beginner' | 'Gevorderd' | 'Expert'
}

interface AccountModalProps {
  open: boolean
  mode: 'edit' | 'delete'
  userId: string | null
  onClose: () => void
  onSaved: (profile: Profile) => void
  onDeleted: () => void
}

export default function AccountModal({ open, mode, userId, onClose, onSaved, onDeleted }: AccountModalProps) {
  const [nickname, setNickname] = useState('')
  const [rating, setRating] = useState<Profile['rating']>('Beginner')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleteName, setDeleteName] = useState('')

  useEffect(() => {
    if (!open || !userId || !supabase) return
    void supabase.from('profiles').select('nickname, rating').eq('id', userId).single()
      .then(({ data, error }) => {
        if (error) {
          if (error.code !== 'PGRST116') {
            console.error('Profiel laden mislukt', error)
          }
          return
        }
        if (!data) return
        setNickname(getSafeDisplayName(data.nickname))
        setRating(data.rating as Profile['rating'])
      })
    setDeleteName('')
  }, [open, userId, mode])

  if (!open) return null

  const save = async (): Promise<void> => {
    if (!supabase || !userId || !nickname.trim()) return
    if (Array.from(nickname.trim()).length > 16) {
      setSaveError('Je weergavenaam mag maximaal 16 tekens bevatten.')
      return
    }
    if (containsInappropriateName(nickname)) {
      setSaveError('Deze naam bevat ongepaste scheld- of seksueel getinte taal. Als je gekozen naam ongepast is, kan je account worden verwijderd.')
      return
    }
    setSaving(true)
    setSaveError(null)
    const profile = { nickname: nickname.trim(), rating }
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

  const deleteAccount = async (): Promise<void> => {
    if (!supabase || deleteName.trim() !== getSafeDisplayName(nickname)) return
    setDeleting(true)
    setDeleteError(null)
    const { error } = await supabase.rpc('delete_own_account', {})
    setDeleting(false)
    if (error) {
      console.error('Account verwijderen mislukt', error)
      setDeleteError(`Je account kon niet worden verwijderd (${error.message})`)
      return
    }
    await supabase.auth.signOut()
    onDeleted()
    onClose()
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4" onMouseDown={onClose}>
      <div className="w-full max-w-md rounded-lg border border-zinc-700 bg-zinc-950 p-5" onMouseDown={(event) => event.stopPropagation()}>
        <h2 className="text-xl font-semibold text-white">{mode === 'delete' ? 'Account verwijderen' : 'Mijn account'}</h2>
        <div className="mt-4 grid gap-4">
          {mode === 'edit' ? (
            <>
              <label className="grid gap-1.5 text-sm text-zinc-300">
                Getoonde naam
                <input
                  value={nickname}
                  maxLength={16}
                  onChange={(event) => setNickname(Array.from(event.target.value).slice(0, 16).join(''))}
                  className="h-10 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-white"
                />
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
            </>
          ) : (
            <div className="grid gap-3 rounded-md border border-red-900 bg-red-950/40 p-3">
              <p className="text-sm text-red-100">
                Je account wordt geanonimiseerd: je naam wordt "Verwijderd", je e-mailadres wordt verborgen en je huidige aanmeldingen worden verwijderd. Je gebruikers-ID blijft behouden. Bij een nieuwe login wordt je e-mailadres automatisch hersteld.
              </p>
              <label className="grid gap-1.5 text-sm text-zinc-300">
                Typ je gebruikersnaam ({getSafeDisplayName(nickname) || 'laden...'}) ter bevestiging
                <input value={deleteName} onChange={(event) => setDeleteName(event.target.value)} className="h-10 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-white" />
              </label>
              {deleteError && <p role="alert" className="text-sm text-red-300">{deleteError}</p>}
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={onClose}>Annuleren</Button>
                <Button
                  className="bg-red-700 hover:bg-red-600"
                  onClick={() => void deleteAccount()}
                  disabled={deleting || deleteName.trim() !== getSafeDisplayName(nickname) || !nickname.trim()}
                >
                  {deleting ? 'Verwijderen...' : 'Account verwijderen'}
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
