import * as Crypto from 'expo-crypto';
import { API_URL, ApiError, publicApi } from './client';
import { authApi } from './endpoints';

/**
 * Login social en la web, sin ventana emergente: las páginas de Google cortan el vínculo entre la
 * ventana emergente y la app (Cross-Origin-Opener-Policy), así que la emergente no puede devolver
 * el resultado. En cambio la pestaña entera va al proveedor y vuelve a /oauth-callback, que canjea
 * el código con el code_verifier guardado en sessionStorage (PKCE, igual que en el teléfono).
 * En Android/iOS se usa socialLogin.js.
 */
const VERIFIER_KEY = 'macroentreno.oauth.verifier';

const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

/** Qué proveedores tiene configurados el backend: [{ id, label, configured }]. */
export const fetchProviders = () => publicApi('/auth/oauth/providers').then((json) => json.data);

export async function socialLogin(provider) {
  const verifier = toHex(Crypto.getRandomBytes(32));
  const challenge = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, {
    encoding: Crypto.CryptoEncoding.HEX,
  });
  window.sessionStorage.setItem(VERIFIER_KEY, verifier);
  const apiBase = API_URL.startsWith('/') ? `${window.location.origin}${API_URL}` : API_URL;
  const startUrl = `${apiBase}/auth/oauth/${provider}/start?${new URLSearchParams({
    redirect_uri: `${window.location.origin}/oauth-callback`,
    code_challenge: challenge,
  })}`;
  window.location.assign(startUrl);
  // La página se va al proveedor: esta promesa no se resuelve (el botón queda "cargando").
  return new Promise(() => {});
}

/** En /oauth-callback: canjea el código que devolvió el backend por la sesión. */
export async function finishSocialLogin({ code, error, message }) {
  const verifier = window.sessionStorage.getItem(VERIFIER_KEY);
  window.sessionStorage.removeItem(VERIFIER_KEY);
  if (error) {
    throw new ApiError(error === 'cancelled' ? 'Se canceló el inicio de sesión' : message || 'No se pudo iniciar sesión', {
      code: String(error),
    });
  }
  if (!code || !verifier) {
    throw new ApiError('El inicio de sesión se interrumpió. Volvé a intentarlo.', { code: 'SOCIAL_LOGIN_FAILED' });
  }
  return authApi.oauthExchange({ code: String(code), codeVerifier: verifier });
}
