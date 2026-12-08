import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { routinesApi } from '../../api/endpoints';
import { Button, Card, Chips, FieldRow, FormError, Loading, Screen, TextField } from '../../components';
import { colors, createStyles, font, useTheme } from '../../theme';
import { confirm } from '../../utils/confirm';
import { formatDayLabel } from '../../utils/dates';
import { goBack } from './helpers';
import { ScalePicker } from './parts';

const num = (v) => (v === '' ? null : Number(String(v).replace(',', '.')));

/** Registrar (o corregir) una salida en bicicleta: distancia, tiempo, esfuerzo y recuperación. */
const chipRow = { flexDirection: 'row', flexWrap: 'wrap', gap: 8 };

export default function RoutineRideScreen() {
  useTheme();
  const router = useRouter();
  const { date, id } = useLocalSearchParams();
  const rideId = id ? Number(id) : null;
  const [form, setForm] = useState({ kind: 'salida', km: '', minutes: '', rpe: null, recovery: null, notes: '' });
  const [loading, setLoading] = useState(Boolean(rideId));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!rideId) return;
    routinesApi
      .day(String(date))
      .then((day) => {
        const r = day.rides.find((x) => x.id === rideId);
        if (r) setForm({ kind: r.kind, km: String(r.km), minutes: r.minutes ? String(r.minutes) : '', rpe: r.rpe, recovery: r.recovery, notes: r.notes ?? '' });
      })
      .catch((err) => setFormError(err.message))
      .finally(() => setLoading(false));
  }, [rideId, date]);

  if (loading) return <Loading />;
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const save = async () => {
    const e = {};
    const km = num(form.km);
    const minutes = num(form.minutes);
    if (!(km > 0) || km > 300) e.km = 'Ingresá los km (mayor a 0)';
    if (minutes !== null && (!(minutes >= 1) || minutes > 1440 || !Number.isInteger(minutes))) e.minutes = 'Minutos enteros, de 1 a 1440';
    setErrors(e);
    if (Object.keys(e).length) return;
    const body = { date: String(date), kind: form.kind, km, minutes, rpe: form.rpe, recovery: form.recovery, notes: form.notes.trim() || null };
    setSaving(true);
    setFormError(null);
    try {
      if (rideId) await routinesApi.updateRide(rideId, body);
      else await routinesApi.createRide(body);
      goBack(router);
    } catch (err) {
      setErrors(err.fieldErrors ?? {});
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!(await confirm('Eliminar salida', 'Se borra este registro de bicicleta.'))) return;
    await routinesApi.removeRide(rideId).then(() => goBack(router)).catch((err) => setFormError(err.message));
  };

  const pace = num(form.km) > 0 && num(form.minutes) > 0 ? (num(form.km) / (num(form.minutes) / 60)).toFixed(1) : null;

  return (
    <Screen>
      <Card title={`Bicicleta · ${formatDayLabel(String(date))}`}>
        <View style={chipRow}><Chips
          options={[
            { value: 'salida', label: 'Salida' },
            { value: 'traslado', label: 'Traslado' },
          ]}
          value={form.kind}
          onChange={(v) => set({ kind: v })}
          scroll={false}
        /></View>
        <FieldRow minWidth={120}>
          <TextField label="Distancia (km)" value={form.km} onChangeText={(v) => set({ km: v })} keyboardType="decimal-pad" error={errors.km} placeholder="6" />
          <TextField label="Tiempo (min)" value={form.minutes} onChangeText={(v) => set({ minutes: v })} keyboardType="number-pad" error={errors.minutes} placeholder="25" />
        </FieldRow>
        {pace ? <Text style={styles.sub}>Velocidad media: {pace} km/h</Text> : null}
        <ScalePicker label="Esfuerzo percibido (1-10)" value={form.rpe} onChange={(v) => set({ rpe: v })} low="Muy fácil" high="Máximo" max={10} />
        <ScalePicker label="Recuperación" value={form.recovery} onChange={(v) => set({ recovery: v })} low="Me costó" high="Como nuevo" />
        <TextField label="Notas" value={form.notes} onChangeText={(v) => set({ notes: v })} multiline maxLength={500} placeholder="Cómo te sentiste, viento, recorrido…" />
      </Card>
      <Text style={styles.sub}>Si te costó recuperarte, la próxima salida puede ser más corta o más suave: el plan es orientativo.</Text>
      <FormError message={formError} />
      <Button title={rideId ? 'Guardar cambios' : 'Registrar salida'} icon="checkmark-circle-outline" loading={saving} onPress={save} />
      {rideId ? <Button title="Eliminar" icon="trash-outline" variant="danger" onPress={remove} /> : null}
    </Screen>
  );
}

const styles = createStyles(() => StyleSheet.create({
  sub: { color: colors.muted, fontSize: font.sm },
}));
