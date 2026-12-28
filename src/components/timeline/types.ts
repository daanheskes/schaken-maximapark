export type EventRole = 'player' | 'barista'
export type PlayerRating = 'Beginner' | 'Gevorderd' | 'Expert'
export type EventTag = 'Standaard' | 'Toernooi' | 'Simultaan' | 'Workshop' | 'Masterclass'
export type EventVisibility = 'private' | 'public'
export type MatchScore = '1-0' | '0.5-0.5' | '0-1'
export type TournamentBracket = 'swiss' | 'winners' | 'losers' | 'grand_final'
export type MatchStatus = 'pending' | 'disputed' | 'confirmed'

export interface RatingOption {
  id: string
  name: string
}

export interface Participant {
  id: string
  name: string
  email?: string
  isRegistered: boolean
  isBaristaEligible: boolean
  bringsCoffeeCart: boolean
  role: EventRole
  rating?: string
  org?: string
  hasPieces: boolean
  hasClock: boolean
  attended?: boolean
}

export interface EventItem {
  id: string
  title: string
  startsAt: Date
  durationMinutes: number
  tag: EventTag
  visibility: EventVisibility
  createdBy: string | null
  publishedByAdmin: boolean
  isArchived?: boolean
  deletedAt?: Date | null
  participants: Participant[]
  manualPlayerCount?: number | null
}

export interface ChatMessage {
  id: string
  event_id: string
  user_id: string | null
  message: string
  kind: 'preset' | 'withdrawal'
  created_at: string
}

export interface WeatherSummary {
  temperature?: number
  precipitationProbability?: number
  precipitation?: number
  weatherCode?: number
  hourlyTemperatures: number[]
  hourlyPrecipitation: number[]
  hourlyPrecipitationProbability: number[]
  hourlyWeatherCodes: number[]
  isPast: boolean
}

export interface TournamentMatch {
  id: string
  tournament_id: string
  round: number
  bracket: TournamentBracket
  table_number: number | null
  white_user_id: string | null
  black_user_id: string | null
  white_reported: MatchScore | null
  black_reported: MatchScore | null
  result: MatchScore | 'bye' | null
  status: MatchStatus
}

export interface TournamentStanding {
  tournament_id: string
  user_id: string
  swiss_points: number
  buchholz: number
  wins: number
  draws: number
  losses: number
  eliminated_round: number | null
  final_rank: number | null
}

export interface TournamentBundle {
  id: string
  event_id: string
  phase: 'swiss' | 'bracket' | 'finished'
  current_round: number
  swiss_rounds: number
  matches: TournamentMatch[]
  standings: TournamentStanding[]
}

export interface CreateEventInput {
  title: string
  date: string
  startTime: string
  durationHours: number
  tag: EventTag
  visibility: EventVisibility
}

export interface TimelineProps {
  isAuthenticated: boolean
  userId: string | null
  profile: { nickname: string; rating: PlayerRating } | null
  isAdmin: boolean
  selectedEventId?: string | null
  selectedEventTime?: string | null
  onRequireAuth: (eventId: string) => void
  onOpenAccount: () => void
}