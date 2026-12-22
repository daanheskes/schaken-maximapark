import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

const inappropriateNameParts = [
  'kanker', 'tering', 'tyfus', 'godver', 'godverd', 'verdomme', 'klootzak',
  'kloot', 'kut', 'lul', 'eikel', 'hoer', 'slet', 'stront', 'drol', 'flikker',
  'mongool', 'debiel', 'idioot', 'klote', 'neuken', 'neuk', 'kont', 'pik',
  'pimmel', 'tieten', 'tetten', 'borsten', 'poep', 'zakkenwasser',
  'fuck', 'motherfucker', 'shit', 'bitch', 'bitches', 'bastard', 'asshole',
  'cunt', 'dick', 'cock', 'pussy', 'whore', 'slut', 'penis', 'vagina',
  'vulva', 'clitoris', 'anus', 'sperma', 'semen', 'porn', 'porno', 'boobs',
  'boob', 'tits', 'blowjob', 'handjob', 'nude', 'nudes', 'sext', 'sex',
  'nsfw', 'cum', 'fag', 'faggot', 'nigger', 'retard',
]

const normalizeNameForFilter = (name: string): string => name
  .normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[0]/g, 'o')
  .replace(/[1!]/g, 'i')
  .replace(/[3]/g, 'e')
  .replace(/[4]/g, 'a')
  .replace(/[5]/g, 's')
  .replace(/[7]/g, 't')
  .replace(/[@]/g, 'a')
  .replace(/[$]/g, 's')
  .replace(/ph/g, 'f')

export function containsInappropriateName(name: string): boolean {
  const normalized = normalizeNameForFilter(name)
  const compact = normalized.replace(/[^a-z]/g, '')
  const words = normalized.split(/[^a-z]+/)

  return inappropriateNameParts.some((part) => {
    if (part.length <= 3) {
      return compact === part
        || compact.startsWith(part)
        || compact.endsWith(part)
        || words.includes(part)
    }
    return compact.includes(part) || words.some((word) => word.includes(part))
  })
}

export function getSafeDisplayName(name?: string | null): string {
  const trimmed = name?.trim()
  if (!trimmed || containsInappropriateName(trimmed)) return 'Speler'
  return trimmed
}
