import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

const inappropriateNameParts = [
  // Nederlandse ziektes & klassieke scheldwoorden
  'kanker', 'kk', 'kkr', 'tering', 'tyfus', 'tiefus', 'pleuris', 'cholera', 'kolere', 'pest', 'pokken', 'tuberculose', 'aids', 'hiv',
  'godver', 'godverd', 'godverdomme', 'verdomme', 'gvd', 'jezus', 'christus', 'jodenstreek',
  'klootzak', 'kloot', 'klote', 'kloten', 'kut', 'kutzooi', 'kutwijf', 'kutkind', 'lul', 'lullo', 'eikel',
  'hoer', 'hoeren', 'slet', 'sletten', 'sletje', 'teef', 'bitch', 'wijf', 'trut', 'kreng', 'schoft',
  'stront', 'drol', 'poep', 'kak', 'schijt', 'schijten', 'pis', 'pissen', 'zeik', 'zeiken', 'zeikerd',
  'zakkenwasser', 'hufter', 'klaplopers', 'randdebiel', 'debiel', 'mongool', 'mongooltje', 'idioot', 'sukkel', 'loser', 'kneus', 'sucker', 'mafkees', 'halve', 'zot', 'gek', 'idioot', 'achterlijk', 'zwakzinnig',

  // Nederlandse discriminerende / haatzaaiende / ernstige termen
  'flikker', 'poot', 'pot', 'homo', 'gay', 'lesbo', 'neger', 'nikker', 'zwartje', 'bounty', 'aap', 'kutmarokkaan', 'kutturk', 'mof', 'kankerjood', 'jood', 'nazi', 'hitler', 'pedo', 'pedofiel', 'kinderlokker', 'verkrachter', 'verkracht', 'verkrachten', 'aanrander', 'aanranden', 'zelfmoord', 'suicide',

  // Nederlandse seksuele termen & lichaamsdelen
  'piemel', 'pik', 'pimmel', 'penis', 'lul', 'zak', 'ballen', 'teelbal', 'kloten', 'eikel', 'voorhuid',
  'vagina', 'vulva', 'clitoris', 'clit', 'kut', 'prut', 'spleet', 'doos', 'muts', 'foef',
  'tieten', 'tetten', 'borsten', 'tepel', 'tepels', 'kont', 'reet', 'anus', 'poepgat', 'bil', 'billen', 'bilnaad',
  'neuken', 'neuk', 'neuker', 'nuken', 'seks', 'sex', 'seksen', 'sexen', 'pijpen', 'pijp', 'beffen', 'bef', 'rukken', 'ruk', 'rukker', 'aftrekken', 'vingeren', 'fisten', 'anaal', 'oraal', 'triootje', 'gangbang', 'orgie', 'orgasm', 'klaarkomen', 'sperma', 'zaad', 'kwakje', 'vocht', 'geil', 'geilerd', 'opgewonden', 'porn', 'porno', 'hentai', 'naakt', 'bloot', 'stripper', 'hoerenloper', 'pooier', 'escort', 'prostituee',

  // Engelse scheldwoorden & beledigingen
  'fuck', 'fucking', 'fucker', 'fucked', 'motherfucker', 'mf', 'mofo', 'shit', 'shitty', 'bullshit',
  'bitch', 'bitches', 'sonofabitch', 'bastard', 'asshole', 'arsehole', 'ass', 'arse', 'dumbass', 'jackass',
  'dick', 'dickhead', 'cock', 'cocksucker', 'prick', 'twat', 'wanker', 'tosser', 'bollocks',
  'cunt', 'pussy', 'whore', 'slut', 'skank', 'thot', 'tramp', 'hooker', 'pimp', 'crap', 'piss', 'pissed', 'douche', 'douchebag', 'scumbag', 'loser', 'idiot', 'moron', 'retard', 'retarded', 'spaz', 'freak',

  // Engelse discriminerende & seksuele termen
  'nigger', 'nigga', 'fag', 'faggot'
];

const normalizeNameForFilter = (name: string): string => name
  .normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/\u0131/g, 'i')
  .toLowerCase()
  .replace(/[0]/g, 'o')
  .replace(/[1!]/g, 'i')
  .replace(/[2]/g, 'z')
  .replace(/[3]/g, 'e')
  .replace(/[4]/g, 'a')
  .replace(/[5]/g, 's')
  .replace(/[6]/g, 'g')
  .replace(/[7]/g, 't')
  .replace(/[8]/g, 'b')
  .replace(/[9]/g, 'g')
  .replace(/[@]/g, 'a')
  .replace(/[$]/g, 's')
  .replace(/ph/g, 'f')

export function containsInappropriateName(name: string): boolean {
  const normalized = normalizeNameForFilter(name)
  const compact = normalized.replace(/[^a-z]/g, '')
  const collapsedCompact = compact.replace(/(.)\1+/g, '$1')
  const words = normalized.split(/[^a-z]+/)

  return inappropriateNameParts.some((part) => {
    if (part.length <= 3) {
      return compact === part || words.includes(part)
    }
    return compact.includes(part)
      || collapsedCompact.includes(part)
      || words.some((word) => word.includes(part))
  })
}

export function getSafeDisplayName(name?: string | null): string {
  const trimmed = name?.trim()
  if (!trimmed || containsInappropriateName(trimmed)) return 'Speler'
  return Array.from(trimmed).slice(0, 16).join('')
}
