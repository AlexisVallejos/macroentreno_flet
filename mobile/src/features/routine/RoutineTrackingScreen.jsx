import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { routinesApi } from '../../api/endpoints';
import { Button, Card, Chips, ErrorState, FieldRow, FormError, Loading, Screen, TextField } from '../../components';
import { useResource } from '../../hooks/useResource';
import { colors, continuous, createStyles, font, numeric, radius, spacing, useTheme } from '../../theme';
import { confirm, notify } from '../../utils/confirm';
import { addDays, formatDayLabel, today } from '../../utils/dates';
import { fmt } from '../../utils/format';
import { pickImage } from '../../utils/media';
import { saveText } from '../../utils/saveText';
import { Bars, LineChart } from './parts';

const PERIODS = [
  { value: 30, label: '30 días' },
  { value: 90, label: '3 meses' },
  { value: 180, label: '6 meses' },
];
const num = (v) => (v === '' ? null : Number(String(v).replace(',', '.')));
const shortDate = (iso) => `${Number(iso.slice(8))}/${Number(iso.slice(5, 7))}`;
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/**
 * Seguimiento físico: peso, cintura, sueño, energía, hambre, rendimiento, km y gimnasio, con
 * vistas semanales y mensuales. Sin cálculos de grasa corporal ni mensajes negativos: el peso
 * fluctúa día a día y lo que importa es la tendencia.
 */
const chipRow = { flexDirection: 'row', flexWrap: 'wrap', gap: 8 };

export default function RoutineTrackingScreen() {
  useTheme();
  const [days, setDays] = useState(30);
  const [view, setView] = useState('weekly');
  const { data, error, loading, refreshing, reload } = useResource(() => Promise.all([routinesApi.tracking(days, today()), routinesApi.photos()]), [days]);
  const [form, setForm] = useState({ date: today(), weightKg: '', waistCm: '', notes: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [photo, setPhoto] = useState(null);
  const [busy, setBusy] = useState(null);

  if (error && !data) return <ErrorState error={error} onRetry={reload} />;
  if (loading || !data) return <Loading />;
  const [tracking, photos] = data;
  const groups = view === 'weekly' ? tracking.weekly : tracking.monthly;
  const groupLabel = (g) => (view === 'weekly' ? shortDate(g.key) : MONTHS[Number(g.key.slice(5, 7)) - 1]);

  const saveMeasure = async () => {
    const e = {};
    const w = num(form.weightKg);
    const c = num(form.waistCm);
    if (w === null && c === null) e.weightKg = 'Ingresá el peso o la cintura';
    if (w !== null && (!(w >= 30) || w > 300)) e.weightKg = 'Peso entre 30 y 300 kg';
    if (c !== null && (!(c >= 40) || c > 250)) e.waistCm = 'Cintura entre 40 y 250 cm';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date)) e.date = 'Fecha AAAA-MM-DD';
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    setFormError(null);
    try {
      await routinesApi.createMeasurement({ date: form.date, weightKg: w, waistCm: c, notes: form.notes.trim() || null });
      setForm({ date: today(), weightKg: '', waistCm: '', notes: '' });
      reload();
    } catch (err) {
      setErrors(err.fieldErrors ?? {});
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const removeMeasure = async (m) => {
    if (!(await confirm('Eliminar medida', `Se borra la medida del ${formatDayLabel(m.date)}.`))) return;
    await routinesApi.removeMeasurement(m.id).then(reload).catch((err) => notify('Error', err.message));
  };

  const addPhoto = async (source) => {
    setBusy('photo');
    try {
      const image = await pickImage(source);
      if (!image) return;
      const mime = image.slice(5, image.indexOf(';')) || 'image/jpeg';
      await routinesApi.createPhoto({ date: today(), image, mime: ['image/jpeg', 'image/png', 'image/webp'].includes(mime) ? mime : 'image/jpeg' });
      reload();
    } catch (err) {
      notify('No se pudo guardar la foto', err.message);
    } finally {
      setBusy(null);
    }
  };

  const openPhoto = async (p) => {
    setBusy(p.id);
    try {
      const full = await routinesApi.photo(p.id);
      setPhoto({ ...p, uri: `data:${full.mime};base64,${full.base64}` });
    } catch (err) {
      notify('No se pudo abrir la foto', err.message);
    } finally {
      setBusy(null);
    }
  };

  const removePhoto = async (p) => {
    if (!(await confirm('Eliminar foto', 'La foto se borra de forma definitiva.'))) return;
    await routinesApi.removePhoto(p.id).then(() => {
      setPhoto(null);
      reload();
    }).catch((err) => notify('Error', err.message));
  };

  const exportCsv = async () => {
    setBusy('csv');
    try {
      const file = await routinesApi.exportCsv(addDays(today(), -(days - 1)), today());
      await saveText(file);
    } catch (err) {
      notify('No se pudo exportar', err.message);
    } finally {
      setBusy(null);
    }
  };

  const { firstWeight, lastWeight } = tracking.summary;

  return (
    <Screen onRefresh={reload} refreshing={refreshing}>
      <View style={chipRow}><Chips options={PERIODS} value={days} onChange={setDays} scroll={false} /></View>

      <Card title="Registrar medida">
        <FieldRow minWidth={110}>
          <TextField label="Peso (kg)" value={form.weightKg} onChangeText={(v) => setForm((f) => ({ ...f, weightKg: v }))} keyboardType="decimal-pad" error={errors.weightKg} placeholder="75,5" />
          <TextField label="Cintura (cm)" value={form.waistCm} onChangeText={(v) => setForm((f) => ({ ...f, waistCm: v }))} keyboardType="decimal-pad" error={errors.waistCm} placeholder="Opcional" />
        </FieldRow>
        <TextField label="Fecha" value={form.date} onChangeText={(v) => setForm((f) => ({ ...f, date: v }))} error={errors.date} hint="Conviene pesarse en ayunas, siempre en las mismas condiciones." />
        <FormError message={formError} />
        <Button title="Guardar medida" icon="save-outline" loading={saving} onPress={saveMeasure} />
      </Card>

      <Card title="Peso">
        <LineChart
          points={tracking.daily.map((d) => ({ value: d.weightKg }))}
          trend={tracking.daily.map((d) => ({ value: d.weightTrend }))}
          unit=" kg"
        />
        {firstWeight && lastWeight ? (
          <Text style={styles.sub}>
            {shortDate(firstWeight.date)}: {fmt(firstWeight.kg)} kg{lastWeight.date !== firstWeight.date ? ` · ${shortDate(lastWeight.date)}: ${fmt(lastWeight.kg)} kg` : ''}
          </Text>
        ) : null}
        <Text style={styles.note}>
          La línea punteada es el promedio de 7 días. Que el peso suba o baje 1-2 kg entre un día y otro es normal (agua, sal, digestión): mirá la tendencia de varias semanas.
        </Text>
      </Card>

      <Card title="Cintura">
        <LineChart points={tracking.daily.map((d) => ({ value: d.waistCm }))} unit=" cm" color={colors.secondary} />
      </Card>

      <Card title="Resumen" right={<View style={chipRow}><Chips options={[{ value: 'weekly', label: 'Semanal' }, { value: 'monthly', label: 'Mensual' }]} value={view} onChange={setView} scroll={false} /></View>}>
        <Text style={styles.label}>Bicicleta (km)</Text>
        <Bars items={groups.map((g) => ({ key: g.key, label: groupLabel(g), value: g.km }))} />
        <Text style={styles.label}>Sesiones de gimnasio</Text>
        <Bars items={groups.map((g) => ({ key: g.key, label: groupLabel(g), value: g.workouts }))} color={colors.primary} height={80} />
        <View style={styles.table}>
          <View style={styles.tr}>
            {['', 'Sueño', 'Energía', 'Hambre', 'Rend.', 'kcal'].map((h) => (
              <Text key={h} style={[styles.th, h === '' && styles.firstCol]}>
                {h}
              </Text>
            ))}
          </View>
          {groups.map((g) => (
            <View key={g.key} style={styles.tr}>
              <Text style={[styles.td, styles.firstCol]}>{groupLabel(g)}</Text>
              <Text style={styles.td}>{g.sleepHours === null ? '—' : `${fmt(g.sleepHours)} h`}</Text>
              <Text style={styles.td}>{g.energy ?? '—'}</Text>
              <Text style={styles.td}>{g.hunger ?? '—'}</Text>
              <Text style={styles.td}>{g.performance ?? '—'}</Text>
              <Text style={styles.td}>{g.kcal === null ? '—' : fmt(Math.round(g.kcal))}</Text>
            </View>
          ))}
        </View>
        <Text style={styles.subXs}>Promedios de los días con dato. Energía, hambre y rendimiento en escala de 1 a 5.</Text>
      </Card>

      <Card title="Sueño (horas)">
        <LineChart points={tracking.daily.map((d) => ({ value: d.sleepHours }))} unit=" h" color={colors.protein} height={120} />
      </Card>

      <Card title="Medidas registradas">
        {tracking.measurements.length === 0 ? <Text style={styles.sub}>Todavía no registraste medidas en este período.</Text> : null}
        {tracking.measurements.map((m) => (
          <View key={m.id} style={styles.measure}>
            <Text style={[styles.body, { flex: 1 }]}>
              {formatDayLabel(m.date)} · {m.weightKg !== null ? `${fmt(m.weightKg)} kg` : ''}
              {m.weightKg !== null && m.waistCm !== null ? ' · ' : ''}
              {m.waistCm !== null ? `cintura ${fmt(m.waistCm)} cm` : ''}
            </Text>
            <Pressable onPress={() => removeMeasure(m)} hitSlop={8} accessibilityLabel="Eliminar medida">
              <Ionicons name="trash-outline" size={19} color={colors.danger} />
            </Pressable>
          </View>
        ))}
      </Card>

      <Card title="Fotos privadas" right={<Ionicons name="lock-closed-outline" size={18} color={colors.muted} />}>
        <Text style={styles.sub}>Solo vos las ves (ni tu entrenador ni el administrador). Sirven para comparar a simple vista: la app no estima grasa corporal con fotos.</Text>
        <View style={styles.btnRow}>
          <Button title="Sacar foto" icon="camera-outline" small variant="tinted" style={{ flex: 1 }} loading={busy === 'photo'} onPress={() => addPhoto('camera')} />
          <Button title="Galería" icon="images-outline" small variant="secondary" style={{ flex: 1 }} onPress={() => addPhoto('library')} />
        </View>
        {photos.map((p) => (
          <Pressable key={p.id} onPress={() => openPhoto(p)} style={styles.measure} accessibilityRole="button">
            <Ionicons name="image-outline" size={19} color={colors.primary} />
            <Text style={[styles.body, { flex: 1 }]}>
              {formatDayLabel(p.date)} · {fmt(p.bytes / 1024 / 1024)} MB
            </Text>
            <Text style={styles.link}>{busy === p.id ? 'Abriendo…' : 'Ver'}</Text>
          </Pressable>
        ))}
        {photo ? (
          <View style={{ gap: spacing.sm }}>
            <Image source={{ uri: photo.uri }} style={[styles.photo, continuous]} resizeMode="contain" accessibilityLabel={`Foto del ${photo.date}`} />
            <View style={styles.btnRow}>
              <Button title="Cerrar" small variant="secondary" style={{ flex: 1 }} onPress={() => setPhoto(null)} />
              <Button title="Eliminar" small variant="danger" style={{ flex: 1 }} onPress={() => removePhoto(photo)} />
            </View>
          </View>
        ) : null}
      </Card>

      <Card title="Exportar registros">
        <Text style={styles.sub}>
          Un CSV con comidas (con macros y fibra), tildes de la rutina, bicicleta, fuerza, hábitos y medidas de los últimos {days} días. Se abre con Excel o Google Sheets.
        </Text>
        <Button title="Descargar CSV" icon="download-outline" variant="tinted" loading={busy === 'csv'} onPress={exportCsv} />
      </Card>
    </Screen>
  );
}

const styles = createStyles(() => StyleSheet.create({
  sub: { color: colors.muted, fontSize: font.sm },
  subXs: { color: colors.muted, fontSize: font.xs },
  note: { color: colors.muted, fontSize: font.xs, lineHeight: 16 },
  body: { color: colors.text, fontSize: font.md },
  label: { color: colors.text, fontSize: font.md, fontWeight: '600' },
  link: { color: colors.primary, fontSize: font.sm, fontWeight: '600' },
  btnRow: { flexDirection: 'row', gap: spacing.sm },
  measure: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  photo: { width: '100%', aspectRatio: 3 / 4, borderRadius: radius.md, backgroundColor: colors.fill },
  table: { gap: 2 },
  tr: { flexDirection: 'row', alignItems: 'center', minHeight: 28 },
  th: { flex: 1, color: colors.muted, fontSize: font.xs, fontWeight: '600', textAlign: 'center' },
  td: { ...numeric, flex: 1, color: colors.text, fontSize: font.sm, textAlign: 'center' },
  firstCol: { flex: 0.9, textAlign: 'left' },
}));
