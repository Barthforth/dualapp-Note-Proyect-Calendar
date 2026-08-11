import * as Crypto from 'expo-crypto';

// El PIN nunca se guarda tal cual: se guarda su hash SHA-256. No es
// criptografía a prueba de todo (es solo un candado de acceso casual,
// AsyncStorage sigue sin cifrar el contenido de las notas), pero evita
// tener el número en texto plano en el dispositivo.
export async function hashPin(pin) {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, pin);
}

export async function verifyPin(pin, hash) {
  if (!hash) return false;
  const candidate = await hashPin(pin);
  return candidate === hash;
}

export function isValidPinFormat(pin) {
  return /^[0-9]{4}$/.test(pin);
}
