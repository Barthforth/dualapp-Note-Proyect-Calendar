import * as Google from 'expo-auth-session/providers/google';
import * as AuthSession from 'expo-auth-session';
import * as SecureStore from 'expo-secure-store';

// ID de cliente OAuth (tipo Android) creado en Google Cloud Console.
// No es secreto: los clientes Android no usan client secret, se validan
// por nombre de paquete + huella SHA-1 del keystore.
const ANDROID_CLIENT_ID = '106352439424-8c9hku7vuheuv9kulscaq05ek7hob2gt.apps.googleusercontent.com';

// Solo lectura por ahora. Si mas adelante quieres crear/editar eventos
// desde la app, cambia esto a '.../auth/calendar' y hay que volver a
// pasar por la pantalla de consentimiento.
const SCOPES = ['https://www.googleapis.com/auth/calendar.readonly'];

const TOKENS_KEY = 'dualapp_google_tokens';

const discovery = {
  authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenEndpoint: 'https://oauth2.googleapis.com/token',
  revocationEndpoint: 'https://oauth2.googleapis.com/revoke',
};

// Hook de React: arma la solicitud de login usando el proveedor de Google
// de Expo, que genera el redirect en el formato que Google exige para
// clientes Android (com.tu.paquete:/oauthredirect) y canjea el codigo solo.
// access_type=offline + prompt=consent son necesarios para que Google
// devuelva un refresh token la primera vez.
export function useGoogleAuthRequest() {
  return Google.useAuthRequest({
    androidClientId: ANDROID_CLIENT_ID,
    scopes: SCOPES,
    extraParams: { access_type: 'offline' },
    prompt: AuthSession.Prompt.Consent,
  });
}

// El access token expira (normalmente en 1 hora). Con el refresh token
// pedimos uno nuevo sin que el usuario tenga que volver a loguearse.
export async function refreshAccessTokenAsync(refreshToken) {
  return AuthSession.refreshAsync({ clientId: ANDROID_CLIENT_ID, refreshToken }, discovery);
}

// --- Almacenamiento seguro de los tokens (cifrado por el sistema, no AsyncStorage) ---

export async function saveTokens(tokens) {
  const expiresAt = Date.now() + (tokens.expiresIn ? tokens.expiresIn * 1000 : 3600 * 1000);
  await SecureStore.setItemAsync(
    TOKENS_KEY,
    JSON.stringify({
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresAt,
    })
  );
}

export async function loadTokens() {
  const raw = await SecureStore.getItemAsync(TOKENS_KEY);
  return raw ? JSON.parse(raw) : null;
}

export async function clearTokens() {
  await SecureStore.deleteItemAsync(TOKENS_KEY);
}

// Devuelve un access token listo para usar, refrescandolo si ya vencio.
// Devuelve null si el usuario nunca conecto su cuenta o no se pudo refrescar
// (ej. revoco el acceso desde su cuenta de Google).
export async function getValidAccessToken() {
  const tokens = await loadTokens();
  if (!tokens) return null;

  const stillValid = tokens.expiresAt && Date.now() < tokens.expiresAt - 60 * 1000;
  if (stillValid) return tokens.accessToken;

  if (!tokens.refreshToken) return null;

  try {
    const refreshed = await refreshAccessTokenAsync(tokens.refreshToken);
    const merged = {
      accessToken: refreshed.accessToken,
      refreshToken: refreshed.refreshToken || tokens.refreshToken,
      expiresIn: refreshed.expiresIn,
    };
    await saveTokens(merged);
    return merged.accessToken;
  } catch (e) {
    // Refresh token invalido o revocado: hay que volver a loguearse.
    await clearTokens();
    return null;
  }
}

// --- Lectura de calendarios y eventos ---

// Ignoramos los calendarios de festivos de Google porque la app ya trae su
// propia lista local (holidays.js), que funciona aunque no conectes la cuenta.
function isHolidayCalendar(cal) {
  return typeof cal.id === 'string' && cal.id.includes('holiday@group.v.calendar.google.com');
}

async function googleGet(accessToken, url) {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Calendar API ${res.status}: ${body}`);
  }
  return res.json();
}

// Lista de calendarios a los que el usuario tiene acceso.
export async function fetchCalendarList(accessToken) {
  const data = await googleGet(accessToken, 'https://www.googleapis.com/calendar/v3/users/me/calendarList');
  return data.items || [];
}

// Trae los eventos de todos los calendarios del usuario (menos los de festivos)
// en un rango de fechas, marcando de que calendario viene cada uno.
export async function fetchAllCalendarEvents(accessToken, timeMinISO, timeMaxISO) {
  const calendars = (await fetchCalendarList(accessToken)).filter((c) => !isHolidayCalendar(c));
  const perCalendar = await Promise.all(
    calendars.map(async (cal) => {
      const params = new URLSearchParams({
        timeMin: timeMinISO,
        timeMax: timeMaxISO,
        singleEvents: 'true',
        orderBy: 'startTime',
        maxResults: '250',
      });
      const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(cal.id)}/events?${params.toString()}`;
      try {
        const data = await googleGet(accessToken, url);
        return (data.items || []).map((ev) => ({
          ...ev,
          _calendarName: cal.summary,
          _calendarColor: cal.backgroundColor,
        }));
      } catch (e) {
        // Un calendario que falle no debe tumbar la sincronizacion completa.
        return [];
      }
    })
  );
  return perCalendar.flat();
}

export async function isGoogleConnected() {
  const tokens = await loadTokens();
  return !!(tokens && tokens.refreshToken);
}