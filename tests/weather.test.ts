import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getWindWarning, summarizeWeather, toBeaufort } from '../src/components/timeline/weather.ts'
import { eventForecast } from '../supabase/functions/refresh-weather/snapshot.ts'

const first = Date.parse('2027-01-03T12:00:00+01:00')
const series = (...values: number[]) => values
const hourly = {
  time: [0, 1, 2, 3].map((hour) => first / 1000 + hour * 3600),
  temperature_2m: series(4, 6, 8, 20),
  apparent_temperature: series(0, 2, 4, 20),
  precipitation_probability: series(99, 10, 30, 99),
  precipitation: series(9, 0, 0.6, 9),
  weather_code: series(3, 3, 61, 0),
  wind_speed_10m: series(10, 12, 14, 90),
  wind_gusts_10m: series(90, 20, 55, 90),
}
const now = new Date(first - 1000)

test('summarizes exactly the hours of the event', () => {
  const weather = summarizeWeather(hourly, new Date(first), 120, now)
  assert.equal(weather?.temperature, 5)
  assert.equal(weather?.apparentTemperature, 1)
  assert.deepEqual(weather?.hourlyPrecipitation, [0, 0.6])
  assert.equal(weather?.windSpeed, 14)
  assert.equal(weather?.windGusts, 55)
  assert.equal(weather?.tooWindy, true)
  assert.deepEqual(weather?.hourlyWindWarnings, [null, 'Te harde windstoten om prettig in het park te schaken.'])
})

test('marks only the hours affected by strong wind or gusts', () => {
  const forecast = {
    ...hourly,
    wind_speed_10m: series(10, 10, 39, 10),
    wind_gusts_10m: series(90, 50, 20, 20),
  }
  const weather = summarizeWeather(forecast, new Date(first), 180, now)
  assert.deepEqual(weather?.hourlyWindWarnings, [
    'Te harde windstoten om prettig in het park te schaken.',
    'Te veel wind om prettig in het park te schaken.',
    'Te veel wind om prettig in het park te schaken.',
  ])
})

test('only warns about wind that is too strong', () => {
  assert.equal(summarizeWeather(hourly, new Date(first), 60, now)?.tooWindy, false)
  assert.equal(toBeaufort(38), 5)
  assert.equal(toBeaufort(39), 6)
})

test('identifies whether wind, gusts or both cause the warning', () => {
  assert.equal(getWindWarning({ windSpeed: 38, windGusts: 49 }), null)
  assert.equal(getWindWarning({ windSpeed: 39, windGusts: 49 }), 'Te veel wind om prettig in het park te schaken.')
  assert.equal(getWindWarning({ windSpeed: 28, windGusts: 50 }), 'Te harde windstoten om prettig in het park te schaken.')
  assert.equal(getWindWarning({ windSpeed: 39, windGusts: 50 }), 'Te veel wind en te harde windstoten om prettig in het park te schaken.')
  assert.equal(getWindWarning({ windGusts: 50 }), 'Te harde windstoten om prettig in het park te schaken.')
})

test('returns nothing when the forecast does not cover the whole event', () => {
  assert.equal(summarizeWeather(hourly, new Date(first + 2 * 3600_000), 120, now), null)
  assert.equal(summarizeWeather(hourly, new Date(first - 3600_000), 120, now), null)
})

test('stores only the event hours and the following hour needed for precipitation', () => {
  const snapshot = eventForecast(hourly, new Date(first + 30 * 60_000).toISOString(), 120)
  assert.deepEqual(snapshot?.time, hourly.time)
  assert.deepEqual(snapshot?.precipitation, hourly.precipitation)
  assert.deepEqual(
    summarizeWeather(snapshot, new Date(first + 30 * 60_000), 120, now),
    summarizeWeather(hourly, new Date(first + 30 * 60_000), 120, now),
  )

  const shorter = eventForecast(hourly, new Date(first).toISOString(), 120)
  assert.deepEqual(shorter?.time, hourly.time.slice(0, 3))
})

test('does not store incomplete or invalid event forecasts', () => {
  assert.equal(eventForecast(hourly, new Date(first + 2 * 3600_000).toISOString(), 120), null)
  assert.equal(eventForecast(hourly, 'not a date', 120), null)
  assert.equal(eventForecast(hourly, new Date(first + 30 * 60_000).toISOString(), 0), null)
  assert.equal(eventForecast({ ...hourly, temperature_2m: [null, 6, 8, 20] }, new Date(first).toISOString(), 60), null)
})
