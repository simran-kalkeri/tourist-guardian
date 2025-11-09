import { Platform } from 'react-native'
import Constants from 'expo-constants'

// Centralized API config for the mobile app
// Prefer EXPO_PUBLIC_API_BASE_URL for Expo builds; try to infer LAN host from Expo during development;
// fallback to emulator/localhost defaults as a last resort
function inferHostFromExpo() {
  try {
    const hostUri = Constants.expoConfig?.hostUri || Constants.manifest?.debuggerHost || ''
    const host = hostUri.split(':')[0]
    if (host) return host
  } catch {}
  return null
}

const inferredHost = inferHostFromExpo()
const defaultAndroidHost = '10.0.2.2' // Android emulator special localhost
const defaultIOSHost = '127.0.0.1'

export const API_BASE_URL =
  // Highest priority: explicit value from app config (app.json/app.config.js)
  Constants.expoConfig?.extra?.apiBaseUrl ||
  // Or environment variable passed at start time
  process.env.EXPO_PUBLIC_API_BASE_URL ||
  // Or infer from Expo host
  (inferredHost ? `http://${inferredHost}:5000` : (Platform.OS === 'android' ? `http://${defaultAndroidHost}:5000` : `http://${defaultIOSHost}:5000`))
