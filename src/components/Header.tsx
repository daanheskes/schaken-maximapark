import { Button } from '@ui/button'
import { ChevronDownIcon, UserIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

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
      <div className="container mx-auto flex items-center justify-between gap-3 px-4 py-4">
        <div className="flex flex-col text-xl sm:text-2xl font-bold tracking-tight text-white">
          <span>Schaken</span>
          <span className="text-zinc-400">Maximapark</span>
        </div>
        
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
                  Naam/rating wijzigen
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
            <UserIcon className="h-4 w-4" />
            Inloggen
          </Button>
        )}
      </div>
    </header>
  )
}