import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { Button, ErrorState, Loading } from '../components';
import { useAuth } from '../context/AuthContext';
import { colors, spacing, useTheme } from '../theme';

/**
 * Vuelta del login social.
 *  - Teléfono: destino del deep link macroentreno://oauth-callback. El código lo procesa
 *    WebBrowser.openAuthSessionAsync; esta ruta solo evita la pantalla "ruta no encontrada".
 *  - Web: la pestaña vuelve acá con ?code=… (o ?error=…) y se termina el inicio de sesión.
 */
export default function OAuthCallback() {
  if (Platform.OS !== 'web') return <Redirect href="/" />;
  return <WebCallback />;
}

function WebCallback() {
  useTheme();
  const router = useRouter();
  const { code, error, message } = useLocalSearchParams();
  const { completeSocialLogin } = useAuth();
  const [failure, setFailure] = useState(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // el código es de un solo uso
    started.current = true;
    completeSocialLogin({ code, error, message })
      .then(() => router.replace('/'))
      .catch((err) => setFailure(err));
  }, [code, error, message, completeSocialLogin, router]);

  if (!failure) return <Loading label="Iniciando sesión…" />;
  return (
    <View style={{ flex: 1, backgroundColor: colors.background, padding: spacing.lg }}>
      <ErrorState error={failure} />
      <Button title="Volver al inicio de sesión" icon="arrow-back" onPress={() => router.replace('/login')} />
    </View>
  );
}
