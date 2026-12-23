import Header from '@components/Header'
import Timeline from '@components/Timeline'
import AccountModal from '@components/AccountModal'
import AdminModal from '@components/AdminModal'
import { useEffect, useState } from 'react'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'

interface Profile {
  nickname: string
  rating: 'Beginner' | 'Gevorderd' | 'Expert'
}

const pendingRegistrationKey = 'pending-event-registration'

function App() {
  const [userId, setUserId] = useState<string | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [accountMode, setAccountMode] = useState<'edit' | 'delete' | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [adminOpen, setAdminOpen] = useState(false)

  useEffect(() => {
    if (!supabase) return
    void supabase.auth.getSession().then(({ data }) => setUserId(data.session?.user.id ?? null))
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user.id ?? null)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!supabase || !userId) {
      setProfile(null)
      setIsAdmin(false)
      return
    }
    void supabase.from('profiles').select('nickname, rating').eq('id', userId).single()
      .then(({ data }) => {
        if (data) setProfile({ nickname: data.nickname, rating: data.rating as Profile['rating'] })
      })
    void supabase.rpc('is_admin').then(({ data }) => setIsAdmin(data === true))
  }, [userId])

  useEffect(() => {
    if (!supabase || !userId) return

    const markActive = (): void => {
      void supabase?.rpc('mark_profile_active')
    }

    markActive()
    const interval = window.setInterval(markActive, 5 * 60 * 1000)
    return () => window.clearInterval(interval)
  }, [userId])

  useEffect(() => {
    if (!supabase || !userId) return

    const pendingEventId = window.localStorage.getItem(pendingRegistrationKey)
    if (!pendingEventId) return

    void supabase
      .from('registrations')
      .upsert(
        { event_id: pendingEventId, user_id: userId, has_pieces: false, has_clock: false },
        { onConflict: 'event_id,user_id' }
      )
      .then(({ error }) => {
        if (!error) window.localStorage.removeItem(pendingRegistrationKey)
      })
  }, [userId])

  const signOut = async (): Promise<void> => {
    await supabase?.auth.signOut()
  }

  const signInWithGoogle = async (pendingEventId?: string): Promise<void> => {
    if (!supabase) return
    if (pendingEventId) {
      window.localStorage.setItem(pendingRegistrationKey, pendingEventId)
    }
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    })
  }

  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100 font-sans">
      <Header
        isAuthenticated={Boolean(userId)}
        isAdmin={isAdmin}
        onSignIn={() => void signInWithGoogle()}
        onSignOut={() => void signOut()}
        onEditAccount={() => setAccountMode('edit')}
        onDeleteAccount={() => setAccountMode('delete')}
        onOpenAdmin={() => setAdminOpen(true)}
      />
      <main className="container mx-auto flex-1 px-4 py-8">
        <Timeline
          isAuthenticated={Boolean(userId)}
          userId={userId}
          profile={profile}
          isAdmin={isAdmin}
          onRequireAuth={(eventId) => void signInWithGoogle(eventId)}
          onOpenAccount={() => setAccountMode('edit')}
        />
      </main>
      <footer className="border-t border-zinc-800 px-4 py-6 text-center text-sm text-zinc-400">
        <a
          href="https://github.com/daanheskes/schaken-maximapark"
          target="_blank"
          rel="noreferrer"
          className="hover:text-zinc-100"
        >
          GitHub
        </a>
      </footer>
      {!isSupabaseConfigured && (
        <div className="fixed bottom-4 left-4 rounded-md border border-amber-700 bg-amber-950 px-3 py-2 text-sm text-amber-200">
          Supabase is niet geconfigureerd.
        </div>
      )}
      <AccountModal
        open={accountMode !== null}
        mode={accountMode ?? 'edit'}
        userId={userId}
        onClose={() => setAccountMode(null)}
        onSaved={setProfile}
        onDeleted={() => {
          setProfile(null)
          setAccountMode(null)
        }}
      />
      <AdminModal open={adminOpen} onClose={() => setAdminOpen(false)} currentUserId={userId} />
    </div>
  )
}

export default App