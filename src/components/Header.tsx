import { Button } from '@ui/button'
import { UserIcon } from 'lucide-react'

interface HeaderProps {
  isAuthenticated: boolean
  onSignIn: () => void
  onSignOut: () => void
  onOpenAccount: () => void
}

export default function Header({ isAuthenticated, onSignIn, onSignOut, onOpenAccount }: HeaderProps) {
  return (
    <header className="sticky top-0 z-50 border-b border-zinc-800 bg-zinc-950/80 backdrop-blur">
      <div className="container mx-auto flex items-center justify-between gap-3 px-4 py-4">
        <div className="flex flex-col text-xl sm:text-2xl font-bold tracking-tight text-white">
          <span>Schaken</span>
          <span className="text-zinc-400">Maximapark</span>
        </div>
        
        {isAuthenticated ? (
          <div className="flex gap-2">
            <Button onClick={onOpenAccount} variant="outline" className="gap-2"><UserIcon className="h-4 w-4" />Account</Button>
            <Button onClick={onSignOut} variant="ghost">Uitloggen</Button>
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