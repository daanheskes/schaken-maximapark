export interface HourlyForecast {
  time: number[]
  temperature_2m: Array<number | null>
  apparent_temperature: Array<number | null>
  precipitation_probability: Array<number | null>
  precipitation: Array<number | null>
  weather_code: Array<number | null>
  wind_speed_10m: Array<number | null>
  wind_gusts_10m: Array<number | null>
}

export function eventForecast(hourly: HourlyForecast, startsAt: string, durationMinutes: number): HourlyForecast | null {
  const start = Date.parse(startsAt)
  const firstHour = Math.floor(start / 3_600_000) * 3600
  const end = (start + durationMinutes * 60_000) / 1000
  if (!Number.isFinite(firstHour) || !Number.isFinite(end) || durationMinutes <= 0) return null

  const indices: number[] = []
  for (let time = firstHour; time < end + 3600; time += 3600) {
    const index = hourly.time.indexOf(time)
    if (index < 0 || (time < end && hourly.temperature_2m[index] == null)) return null
    indices.push(index)
  }

  return {
    time: indices.map((index) => hourly.time[index]),
    temperature_2m: indices.map((index) => hourly.temperature_2m[index]),
    apparent_temperature: indices.map((index) => hourly.apparent_temperature[index]),
    precipitation_probability: indices.map((index) => hourly.precipitation_probability[index]),
    precipitation: indices.map((index) => hourly.precipitation[index]),
    weather_code: indices.map((index) => hourly.weather_code[index]),
    wind_speed_10m: indices.map((index) => hourly.wind_speed_10m[index]),
    wind_gusts_10m: indices.map((index) => hourly.wind_gusts_10m[index]),
  }
}
