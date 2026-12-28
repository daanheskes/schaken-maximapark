import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  Snowflake,
  Sun,
  type LucideIcon,
} from 'lucide-react'

export function getWeatherIcon(weatherCode?: number | null, hasRain = false): LucideIcon {
  if (weatherCode != null) {
    if (weatherCode >= 95) return CloudLightning
    if ((weatherCode >= 71 && weatherCode <= 77) || (weatherCode >= 85 && weatherCode <= 86)) return Snowflake
    if (weatherCode >= 51 && weatherCode <= 57) return CloudDrizzle
    if ((weatherCode >= 61 && weatherCode <= 67) || (weatherCode >= 80 && weatherCode <= 82) || hasRain) return CloudRain
    if (weatherCode >= 45 && weatherCode <= 48) return CloudFog
  }
  if (weatherCode === 3) return Cloud
  if (weatherCode === 1 || weatherCode === 2) return CloudSun
  if (weatherCode === 0) return Sun
  return hasRain ? CloudRain : Cloud
}

export function getWeatherDescription(weatherCode?: number | null): string {
  if (weatherCode == null) return 'Bewolkt'
  if (weatherCode === 0) return 'Zonnig'
  if (weatherCode === 1) return 'Overwegend zonnig'
  if (weatherCode === 2) return 'Licht bewolkt'
  if (weatherCode === 3) return 'Bewolkt'
  if (weatherCode >= 45 && weatherCode <= 48) return 'Mist'
  if (weatherCode >= 51 && weatherCode <= 57) return 'Motregen'
  if (weatherCode >= 61 && weatherCode <= 67) return 'Regen'
  if (weatherCode >= 71 && weatherCode <= 77) return 'Sneeuw'
  if (weatherCode >= 80 && weatherCode <= 82) return 'Regenbuien'
  if (weatherCode >= 85 && weatherCode <= 86) return 'Sneeuwbuien'
  if (weatherCode >= 95) return 'Onweer'
  return 'Bewolkt'
}