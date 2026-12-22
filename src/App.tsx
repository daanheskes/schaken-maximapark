import Header from '@components/Header'
import Timeline from '@components/Timeline'
import AccountModal from '@components/AccountModal'
import { useEffect, useState } from 'react'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'

interface Profile {
  nickname: string
  rating: 'Beginner' | 'Gevorderd' | 'Expert'
  avatar_url?: string | null
}

function App() {
  const [userId, setUserId] = useState<string | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [accountOpen, setAccountOpen] = useState(false)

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
      return
    }
    void supabase.from('profiles').select('nickname, rating, avatar_url').eq('id', userId).single()
      .then(({ data }) => {
        if (data) setProfile({ nickname: data.nickname, rating: data.rating as Profile['rating'], avatar_url: data.avatar_url })
      })
  }, [userId])

  const signOut = async (): Promise<void> => {
    await supabase?.auth.signOut()
  }

  const signInWithGoogle = async (): Promise<void> => {
    if (!supabase) return
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    })
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 font-sans">
      <Header
        isAuthenticated={Boolean(userId)}
        onSignIn={() => void signInWithGoogle()}
        onSignOut={() => void signOut()}
        onOpenAccount={() => setAccountOpen(true)}
      />
      <main className="container mx-auto px-4 py-8">
        <Timeline
          isAuthenticated={Boolean(userId)}
          userId={userId}
          profile={profile}
          onRequireAuth={() => void signInWithGoogle()}
          onOpenAccount={() => setAccountOpen(true)}
        />
      </main>
      {!isSupabaseConfigured && (
        <div className="fixed bottom-4 left-4 rounded-md border border-amber-700 bg-amber-950 px-3 py-2 text-sm text-amber-200">
          Supabase is niet geconfigureerd.
        </div>
      )}
      <AccountModal open={accountOpen} userId={userId} onClose={() => setAccountOpen(false)} onSaved={setProfile} />
    </div>
  )
}

export default App