export type EventRole = 'player' | 'barista'
export type PlayerRating = 'Beginner' | 'Gevorderd' | 'Expert'
export type EventTag = 'Standaard' | 'Toernooi' | 'Simultaan' | 'Workshop' | 'Masterclass'
export type EventVisibility = 'private' | 'public'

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
  bringsBoard: boolean
  /** Extra drinks the coffee cart offers besides coffee. */
  cartExtras: string[]
  attended?: boolean
}

export interface EventItem {
  id: string
  title: string
  startsAt: Date
  durationMinutes: number
  tag: EventTag
  tournamentStatus?: 'draft' | 'open' | 'started' | 'finished' | null
  visibility: EventVisibility
  createdBy: string | null
  publishedByAdmin: boolean
  isArchived?: boolean
  deletedAt?: Date | null
  participants: Participant[]
  manualPlayerCount?: number | null
  /** Extra offerings of the coffee cart at this event. */
  cartOfferings?: string[]
}

export interface ChatMessage {
  id: string
  event_id: string
  user_id: string | null
  message: string
  kind: 'preset' | 'withdrawal'
  created_at: string
}

/** Hourly Open-Meteo series; `time` is in unix seconds. */
export interface ForecastHourly {
  time: number[]
  temperature_2m: Array<number | null>
  apparent_temperature: Array<number | null>
  precipitation_probability: Array<number | null>
  precipitation: Array<number | null>
  weather_code: Array<number | null>
  wind_speed_10m: Array<number | null>
  wind_gusts_10m: Array<number | null>
}

export interface WeatherSummary {
  temperature?: number
  apparentTemperature?: number
  precipitationProbability?: number
  precipitation?: number
  weatherCode?: number
  windSpeed?: number
  windGusts?: number
  tooWindy: boolean
  hourlyTimes: number[]
  hourlyTemperatures: number[]
  hourlyWeatherCodes: Array<number | undefined>
  hourlyWindWarnings: Array<string | null>
  hourlyPrecipitation: number[]
  hourlyPrecipitationProbability: number[]
  isPast: boolean
  snapshotCapturedAt?: string
  snapshotForecastFetchedAt?: string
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
  /** Shows only the tournament of the selected event, on the full page width. */
  tournamentView?: boolean
  onRequireAuth: (eventId: string) => void
  onOpenAccount: () => void
}