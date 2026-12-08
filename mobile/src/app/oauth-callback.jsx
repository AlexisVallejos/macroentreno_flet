import { Redirect } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';

// En la web esta página se abre en la ventana emergente del login: le pasa el resultado a la app
// que la abrió y se cierra.
WebBrowser.maybeCompleteAuthSession();

/**
 * Destino del deep link macroentreno://oauth-callback (o de /oauth-callback en la web). El código lo procesa
 * WebBrowser.openAuthSessionAsync; esta ruta solo evita la pantalla "ruta no encontrada".
 */
export default function OAuthCallback() {
  return <Redirect href="/" />;
}
