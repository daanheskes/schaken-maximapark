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

interface MomentRoute {
  eventId: string
  time: string
}

function parseEventDate(eventId: string): Date | null {
  const isoMatch = /^(?:event-|maximapark-)(\d{4})-(\d{2})-(\d{2})(?:-(\d{2})(\d{2}))?$/i.exec(eventId)
  if (isoMatch) {
    const [, year, month, day, hour = '13', minute = '00'] = isoMatch
    return new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute))
  }

  const compactMatch = /^maximapark-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})$/i.exec(eventId)
  if (compactMatch) {
    const [, year, month, day, hour, minute] = compactMatch
    return new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute))
  }

  return null
}

function getMomentRoute(): MomentRoute | null {
  const match = window.location.pathname.match(/^\/(?:moment|evenement)\/([^/]+)\/?$/i)
  if (!match) return null

  try {
    const value = decodeURIComponent(match[1])

    const datedTimeMatch = /^event-(\d{2})-(\d{2})-(\d{4})-(\d{2})(\d{2})$/.exec(value)
    if (datedTimeMatch) {
      const [, day, month, year, hour, minute] = datedTimeMatch
      return { eventId: `event-${year}-${month}-${day}`, time: `${hour}:${minute}` }
    }

    const compactMaximaMatch = /^maximapark-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})$/i.exec(value)
    if (compactMaximaMatch) {
      const [, year, month, day, hour, minute] = compactMaximaMatch
      return {
        eventId: value.toLowerCase(),
        time: `${hour}:${minute}`,
      }
    }

    const isoMaximaMatch = /^maximapark-(\d{4})-(\d{2})-(\d{2})(?:-(\d{2})(\d{2}))?$/i.exec(value)
    if (isoMaximaMatch) {
      const [, year, month, day, hour = '13', minute = '00'] = isoMaximaMatch
      return {
        eventId: value.toLowerCase(),
        time: `${hour}:${minute}`,
      }
    }

    if (/^event-\d{4}-\d{2}-\d{2}$/.test(value)) return { eventId: value, time: '13:00' }
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return { eventId: `event-${value}`, time: '13:00' }
    if (/^[a-z0-9_-]+$/i.test(value)) return { eventId: value, time: '13:00' }
  } catch {
    return null
  }
  return null
}

function formatMomentBreadcrumb(eventId: string, time: string): string {
  const date = parseEventDate(eventId)
  if (!date || Number.isNaN(date.getTime())) return 'Speelmoment'
  const weekday = date.toLocaleDateString('nl-NL', { weekday: 'short' }).replace('.', '').toLowerCase()
  const dateLabel = date.toLocaleDateString('nl-NL', { day: 'numeric', month: 'long' })
  return `${weekday} ${dateLabel} - ${time}`
}

function getPreviousSunday(): Date {
  const today = new Date()
  const previous = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const daysSinceSunday = previous.getDay() === 0 ? 7 : previous.getDay()
  previous.setDate(previous.getDate() - daysSinceSunday)
  return previous
}

function getMomentDate(eventId: string): Date | null {
  const parsed = parseEventDate(eventId)
  if (!parsed) return null
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate())
}

function App() {
  const [userId, setUserId] = useState<string | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [accountMode, setAccountMode] = useState<'edit' | 'delete' | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [adminOpen, setAdminOpen] = useState(false)
  const [momentRoute, setMomentRoute] = useState<MomentRoute | null>(() => getMomentRoute())
  const selectedEventId = momentRoute?.eventId ?? null
  const momentDate = selectedEventId ? getMomentDate(selectedEventId) : null
  const previousSunday = getPreviousSunday()
  const momentIsTooOld = momentDate !== null &&
    momentDate.getTime() < new Date(previousSunday.getFullYear(), previousSunday.getMonth(), previousSunday.getDate()).getTime()

  useEffect(() => {
    const updateRoute = (): void => setMomentRoute(getMomentRoute())
    window.addEventListener('popstate', updateRoute)
    return () => window.removeEventListener('popstate', updateRoute)
  }, [])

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
        {selectedEventId && (
          <nav aria-label="Breadcrumb" className="mx-auto mb-5 max-w-3xl text-sm text-zinc-400">
            <ol className="flex items-center gap-2">
              <li><a className="hover:text-zinc-100" href="/">Alle speelmomenten</a></li>
              <li aria-hidden="true">/</li>
              <li className="text-zinc-200" aria-current="page">{formatMomentBreadcrumb(selectedEventId, momentRoute?.time ?? '13:00')}</li>
            </ol>
          </nav>
        )}
        {momentIsTooOld ? (
          <section className="mx-auto max-w-3xl rounded-lg border border-zinc-800 bg-zinc-900 p-6 text-center">
            <h1 className="text-xl font-bold text-white">Dit speelmoment is niet meer beschikbaar</h1>
            <p className="mt-2 text-zinc-400">
              Sorry, dit speelmoment is te lang geleden en de data is niet meer beschikbaar.
            </p>
            <a
              href="/"
              className="mt-5 inline-flex rounded-md bg-green-600 px-4 py-2 font-semibold text-white hover:bg-green-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-500"
            >
              Naar de huidige speelmomenten
            </a>
          </section>
        ) : (
          <Timeline
            isAuthenticated={Boolean(userId)}
            userId={userId}
            profile={profile}
            isAdmin={isAdmin}
            selectedEventId={selectedEventId}
            selectedEventTime={momentRoute?.time ?? null}
            onRequireAuth={(eventId) => void signInWithGoogle(eventId)}
            onOpenAccount={() => setAccountMode('edit')}
          />
        )}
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