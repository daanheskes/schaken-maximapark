import { Button } from '@ui/button'
import { ChevronDownIcon, UserIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

function GoogleIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 18 18" className="h-4 w-4">
      <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.26-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.71-1.58 2.68-3.9 2.68-6.62z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.81.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.71H.96v2.33A9 9 0 0 0 9 18z" />
      <path fill="#FBBC05" d="M3.97 10.71A5.41 5.41 0 0 1 3.68 9c0-.59.1-1.16.29-1.71V4.96H.96A9 9 0 0 0 0 9c0 1.45.35 2.82.96 4.04l3.01-2.33z" />
      <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A8.65 8.65 0 0 0 9 0 9 9 0 0 0 .96 4.96l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z" />
    </svg>
  )
}

interface HeaderProps {
  isAuthenticated: boolean
  isAdmin: boolean
  onSignIn: () => void
  onSignOut: () => void
  onEditAccount: () => void
  onDeleteAccount: () => void
  onOpenAdmin: () => void
}

export default function Header({ isAuthenticated, isAdmin, onSignIn, onSignOut, onEditAccount, onDeleteAccount, onOpenAdmin }: HeaderProps) {
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
  const accountMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const closeMenu = (event: MouseEvent) => {
      if (!accountMenuRef.current?.contains(event.target as Node)) setAccountMenuOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAccountMenuOpen(false)
    }
    document.addEventListener('mousedown', closeMenu)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('mousedown', closeMenu)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [])

  return (
    <header className="sticky top-0 z-50 border-b border-zinc-800 bg-zinc-950/80 backdrop-blur">
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-2 lg:px-0">
        <a
          href="/"
          aria-label="Naar de homepage"
          className="flex flex-col rounded-sm text-lg sm:text-xl font-bold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600"
          style={{ lineHeight: '1.5rem' }}
        >
          <span>Schaken</span>
          <span className="text-zinc-400">Máximapark</span>
        </a>
        
        {isAuthenticated ? (
          <div ref={accountMenuRef} className="relative">
            <Button
              onClick={() => setAccountMenuOpen((open) => !open)}
              variant="outline"
              className="gap-2"
              aria-expanded={accountMenuOpen}
            >
              <UserIcon className="h-4 w-4" />
              Account
              <ChevronDownIcon className="h-4 w-4" />
            </Button>
            {accountMenuOpen && (
              <div className="absolute right-0 mt-2 w-56 overflow-hidden rounded-md border border-zinc-700 bg-zinc-950 shadow-xl">
                <button
                  type="button"
                  className="w-full px-4 py-3 text-left text-sm hover:bg-zinc-800"
                  onClick={() => {
                    setAccountMenuOpen(false)
                    onEditAccount()
                  }}
                >
                  Naam/niveau wijzigen
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    className="w-full border-t border-zinc-800 px-4 py-3 text-left text-sm hover:bg-zinc-800"
                    onClick={() => {
                      setAccountMenuOpen(false)
                      onOpenAdmin()
                    }}
                  >
                    Beheerpaneel
                  </button>
                )}
                <button
                  type="button"
                  className="w-full border-t border-zinc-800 px-4 py-3 text-left text-sm hover:bg-zinc-800"
                  onClick={() => {
                    setAccountMenuOpen(false)
                    onSignOut()
                  }}
                >
                  Uitloggen
                </button>
                <button
                  type="button"
                  className="w-full border-t border-zinc-800 px-4 py-3 text-left text-sm text-red-400 hover:bg-red-950"
                  onClick={() => {
                    setAccountMenuOpen(false)
                    onDeleteAccount()
                  }}
                >
                  Account verwijderen
                </button>
              </div>
            )}
          </div>
        ) : (
          <Button onClick={onSignIn} variant="outline" className="gap-2 border-zinc-700 bg-zinc-900 text-zinc-100 hover:bg-zinc-800 hover:text-white">
            <GoogleIcon />
            Inloggen
          </Button>
        )}
      </div>
    </header>
  )
}