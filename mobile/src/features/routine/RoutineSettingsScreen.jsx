import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { routinesApi } from '../../api/endpoints';
import { Button, Card, Chips, ErrorState, FieldRow, FormError, Loading, Screen, TextField } from '../../components';
import { useAuth } from '../../context/AuthContext';
import { colors, createStyles, font, spacing, useTheme } from '../../theme';
import { confirm, notify } from '../../utils/confirm';
import { today } from '../../utils/dates';
import { fmt } from '../../utils/format';
import { DOW_NAMES, DOW_SHORT, goBack, INTENSITY } from './helpers';
import { permissionStatus, requestPermission, syncReminders, testNotification } from './reminders';

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const num = (v) => (v === '' || v === null || v === undefined ? null : Number(String(v).replace(',', '.')));
const str = (v) => (v === null || v === undefined ? '' : String(v));

/** Selector de días de la semana (L M M J V S D). */
function DayPicker({ value, onChange }) {
  useTheme();
  return (
    <View style={styles.dayRow}>
      {DOW_SHORT.map((l, i) => {
        const d = i + 1;
        const on = value.includes(d);
        return (
          <Pressable
            key={d}
            onPress={() => onChange(on ? value.filter((x) => x !== d) : [...value, d].sort())}
            style={[styles.dayBtn, on && styles.dayBtnOn]}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            accessibilityLabel={DOW_NAMES[i]}
          >
            <Text style={[styles.dayText, on && { color: colors.onPrimary }]}>{l}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Configuración de la rutina: perfil, objetivos, horarios, días especiales, recordatorios,
 * bicicleta, fuerza y lecturas. Cada sección se guarda por separado.
 */
export default function RoutineSettingsScreen() {
  useTheme();
  const router = useRouter();
  const { user, updateProfile } = useAuth();
  const [routine, setRoutine] = useState(null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(null);
  const [errors, setErrors] = useState({});
  const [profile, setProfile] = useState(null);
  const [goals, setGoals] = useState(() => ({ kcal: str(user.goals?.kcal), protein: str(user.goals?.protein), carbs: str(user.goals?.carbs), fat: str(user.goals?.fat) }));
  const [schedule, setSchedule] = useState([]);
  const [special, setSpecial] = useState([]);
  const [newSpecial, setNewSpecial] = useState({ date: today(), label: '', note: '', skip: [] });
  const [reminders, setReminders] = useState([]);
  const [settings, setSettings] = useState(null);
  const [activities, setActivities] = useState([]);
  const [readings, setReadings] = useState([]);
  const [permission, setPermission] = useState('default');
  const [loaded, setLoaded] = useState(false);
  const [fit, setFit] = useState(null);

  const load = (r) => {
    setRoutine(r);
    setLoaded(true);
    if (!r) return;
    const p = r.profile ?? {};
    setProfile({ age: str(p.age), heightCm: str(p.heightCm), startWeightKg: str(p.startWeightKg), referenceWeightKg: str(p.referenceWeightKg), goal: p.goal ?? '', referenceNote: p.referenceNote ?? '' });
    setSchedule(r.schedule.map((s) => ({ ...s, end: s.end ?? '' })));
    setSpecial(r.specialDays);
    setReminders(r.reminders);
    setSettings({ ...r.settings, waterGoalMl: str(r.settings.waterGoalMl), sleepGoalHours: str(r.settings.sleepGoalHours), fiberGoal: str(r.settings.fiberGoal), commuteKm: str(r.settings.commuteKm), strengthFrom: r.settings.strength?.from ?? '', strengthDays: r.settings.strength?.days ?? [] });
    setActivities([1, 2, 3, 4, 5, 6, 7].map((dow) => {
      const a = r.activities.find((x) => x.dow === dow) ?? { dow, label: 'Descanso', kmMin: 0, kmMax: 0, intensity: 'descanso', optional: true };
      return { ...a, kmMin: str(a.kmMin), kmMax: str(a.kmMax) };
    }));
    setReadings([1, 2, 3, 4, 5, 6, 7].map((dow) => r.readings.find((x) => x.dow === dow) ?? { dow, ref: '', url: '', reflection: '' }));
  };

  useEffect(() => {
    routinesApi.current().then(load).catch(setError);
    permissionStatus().then(setPermission).catch(() => {});
  }, []);  

  if (error) return <ErrorState error={error} />;
  if (!loaded || !goals) return <Loading />;
  if (!routine) return <ErrorState error={{ message: 'Primero creá tu rutina desde la pestaña Rutina.' }} />;

  const save = async (section, body) => {
    setSaving(section);
    setErrors({});
    try {
      const r = await routinesApi.updateConfig(routine.id, body);
      load(r);
      if (body.reminders || body.settings) syncReminders(r.reminders, r.settings.notifications).catch(() => {});
      notify('Guardado', 'Los cambios ya están en tu rutina.');
    } catch (err) {
      setErrors({ [section]: err.message });
    } finally {
      setSaving(null);
    }
  };

  const saveProfile = () =>
    save('profile', {
      profile: {
        age: num(profile.age),
        heightCm: num(profile.heightCm),
        startWeightKg: num(profile.startWeightKg),
        referenceWeightKg: num(profile.referenceWeightKg),
        goal: profile.goal.trim() || null,
        referenceNote: profile.referenceNote.trim() || null,
      },
    });

  const saveGoals = async () => {
    setSaving('goals');
    setErrors({});
    try {
      const g = { kcal: num(goals.kcal), protein: num(goals.protein), carbs: num(goals.carbs), fat: num(goals.fat) };
      if (!(g.kcal >= 800)) throw new Error('Las calorías deben ser al menos 800');
      await updateProfile({ goals: g });
      const r = await routinesApi.updateConfig(routine.id, {
        settings: { fiberGoal: num(settings.fiberGoal), waterGoalMl: num(settings.waterGoalMl), sleepGoalHours: num(settings.sleepGoalHours) },
      });
      load(r);
      notify('Guardado', 'Objetivos actualizados.');
    } catch (err) {
      setErrors({ goals: err.message });
    } finally {
      setSaving(null);
    }
  };

  const fitPlan = async () => {
    const kcal = num(goals.kcal) ?? user.goals?.kcal;
    if (!(kcal >= 800)) return setErrors({ fit: 'Primero guardá tu objetivo de calorías.' });
    const ok = await confirm(
      'Ajustar porciones',
      `Se achican las porciones de las comidas caseras para acercar cada día a ${fmt(kcal)} kcal, cuidando la proteína. Las viandas quedan igual. Podés retocar cualquier comida después.`,
      { confirmText: 'Ajustar', destructive: false },
    );
    if (!ok) return;
    setSaving('fit');
    setErrors({});
    try {
      const res = await routinesApi.fitGoal(routine.id, kcal);
      load(res.routine);
      setFit(res);
    } catch (err) {
      setErrors({ fit: err.message });
    } finally {
      setSaving(null);
    }
  };

  const saveSchedule = () => {
    const bad = schedule.find((s) => !TIME_RE.test(s.time) || (s.end && !TIME_RE.test(s.end)));
    if (bad) return setErrors({ schedule: `Revisá la hora de "${bad.label}" (formato HH:MM).` });
    save('schedule', { schedule: schedule.map((s) => ({ key: s.key, time: s.time, end: s.end || null, label: s.label, kind: s.kind })) });
  };

  const addSpecial = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(newSpecial.date)) return setErrors({ special: 'Fecha en formato AAAA-MM-DD' });
    if (newSpecial.label.trim().length < 2) return setErrors({ special: 'Poné un nombre al día (ej. "Feriado", "Cumpleaños").' });
    const list = [...special.filter((d) => d.date !== newSpecial.date), { date: newSpecial.date, label: newSpecial.label.trim(), note: newSpecial.note.trim() || null, skip: newSpecial.skip }];
    setNewSpecial({ date: today(), label: '', note: '', skip: [] });
    save('special', { specialDays: list });
  };

  const enableNotifications = async () => {
    const status = await requestPermission();
    setPermission(status);
    if (status !== 'granted') notify('Notificaciones desactivadas', 'Activá los permisos de notificaciones del navegador o del teléfono para esta app.');
    else syncReminders(reminders, settings.notifications).catch(() => {});
  };

  const saveReminders = () => {
    const bad = reminders.find((r) => !TIME_RE.test(r.time) || !r.days.length);
    if (bad) return setErrors({ reminders: `Revisá "${bad.label}": hora HH:MM y al menos un día.` });
    save('reminders', { reminders, settings: { notifications: settings.notifications } });
  };

  const saveBike = () => {
    const list = activities.map((a) => ({ dow: a.dow, label: a.label.trim() || INTENSITY[a.intensity], kmMin: num(a.kmMin) ?? 0, kmMax: num(a.kmMax) ?? 0, intensity: a.intensity, optional: Boolean(a.optional) }));
    const bad = list.find((a) => a.kmMin > a.kmMax);
    if (bad) return setErrors({ bike: `${DOW_NAMES[bad.dow - 1]}: el mínimo no puede superar al máximo.` });
    save('bike', {
      activities: list,
      settings: { bikeStartGentle: settings.bikeStartGentle, commuteKm: num(settings.commuteKm) ?? 0, workDays: settings.workDays },
    });
  };

  const saveStrength = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(settings.strengthFrom)) return setErrors({ strength: 'Fecha de inicio en formato AAAA-MM-DD' });
    save('strength', { settings: { strength: { from: settings.strengthFrom, days: settings.strengthDays } } });
  };

  const saveReadings = () => {
    const list = readings.filter((r) => r.ref.trim());
    const bad = list.find((r) => !/^https:\/\/\S+$/.test(r.url.trim()));
    if (bad) return setErrors({ readings: `${DOW_NAMES[bad.dow - 1]}: el enlace debe empezar con https://` });
    save('readings', { readings: list.map((r) => ({ dow: r.dow, ref: r.ref.trim(), url: r.url.trim(), reflection: r.reflection.trim() })) });
  };

  const restart = async () => {
    if (!(await confirm('Nueva rutina con el plan base', 'La rutina actual se archiva (tus registros no se borran) y se crea una nueva desde hoy con el plan base.', { confirmText: 'Crear' }))) return;
    try {
      await routinesApi.create({ template: 'forma', startDate: today() });
      goBack(router);
    } catch (err) {
      notify('No se pudo crear', err.message);
    }
  };

  const setS = (patch) => setSettings((s) => ({ ...s, ...patch }));

  return (
    <Screen>
      <Card title="Perfil">
        <FieldRow minWidth={100}>
          <TextField label="Edad" value={profile.age} onChangeText={(v) => setProfile((p) => ({ ...p, age: v }))} keyboardType="number-pad" />
          <TextField label="Altura (cm)" value={profile.heightCm} onChangeText={(v) => setProfile((p) => ({ ...p, heightCm: v }))} keyboardType="decimal-pad" />
        </FieldRow>
        <FieldRow minWidth={120}>
          <TextField label="Peso inicial (kg)" value={profile.startWeightKg} onChangeText={(v) => setProfile((p) => ({ ...p, startWeightKg: v }))} keyboardType="decimal-pad" />
          <TextField label="Peso de referencia (kg)" value={profile.referenceWeightKg} onChangeText={(v) => setProfile((p) => ({ ...p, referenceWeightKg: v }))} keyboardType="decimal-pad" />
        </FieldRow>
        <TextField label="Nota sobre el peso de referencia" value={profile.referenceNote} onChangeText={(v) => setProfile((p) => ({ ...p, referenceNote: v }))} multiline maxLength={300} />
        <TextField label="Objetivo" value={profile.goal} onChangeText={(v) => setProfile((p) => ({ ...p, goal: v }))} multiline maxLength={300} />
        <Text style={styles.sub}>La app no fija un déficit ni una fecha para llegar al peso de referencia: eso requiere una evaluación nutricional individual.</Text>
        <FormError message={errors.profile} />
        <Button title="Guardar perfil" small loading={saving === 'profile'} onPress={saveProfile} />
      </Card>

      <Card title="Objetivos diarios">
        <FieldRow minWidth={100}>
          <TextField label="Calorías (kcal)" value={goals.kcal} onChangeText={(v) => setGoals((g) => ({ ...g, kcal: v }))} keyboardType="number-pad" />
          <TextField label="Proteínas (g)" value={goals.protein} onChangeText={(v) => setGoals((g) => ({ ...g, protein: v }))} keyboardType="number-pad" />
        </FieldRow>
        <FieldRow minWidth={100}>
          <TextField label="Carbohidratos (g)" value={goals.carbs} onChangeText={(v) => setGoals((g) => ({ ...g, carbs: v }))} keyboardType="number-pad" />
          <TextField label="Grasas (g)" value={goals.fat} onChangeText={(v) => setGoals((g) => ({ ...g, fat: v }))} keyboardType="number-pad" />
        </FieldRow>
        <FieldRow minWidth={100}>
          <TextField label="Fibra (g)" value={settings.fiberGoal} onChangeText={(v) => setS({ fiberGoal: v })} keyboardType="number-pad" />
          <TextField label="Agua (ml)" value={settings.waterGoalMl} onChangeText={(v) => setS({ waterGoalMl: v })} keyboardType="number-pad" />
          <TextField label="Sueño (h)" value={settings.sleepGoalHours} onChangeText={(v) => setS({ sleepGoalHours: v })} keyboardType="decimal-pad" />
        </FieldRow>
        <Text style={styles.sub}>Son las metas contra las que se comparan los gráficos. Si tu entrenador te las asignó, coordiná los cambios con él.</Text>
        <FormError message={errors.goals} />
        <Button title="Guardar objetivos" small loading={saving === 'goals'} onPress={saveGoals} />
      </Card>

      <Card title="Ajustar el plan a mi objetivo">
        <Text style={styles.sub}>
          Achica las porciones de las comidas caseras de toda la semana para acercar cada día a tu objetivo de calorías.
          Primero recorta pan, arroz, fideos, papa y aceite; la carne, el pollo, el pescado y los huevos se recortan poco, y las verduras quedan igual.
          Las viandas no se tocan.
        </Text>
        {fit ? (
          <View style={styles.fitList}>
            <Text style={styles.label}>
              {fit.changed ? `Listo: ${fit.changed} ingredientes ajustados a ${fmt(fit.target)} kcal` : 'Tu plan ya estaba cerca del objetivo: no hubo cambios'}
            </Text>
            {fit.days.map((d) => (
              <View key={d.dayOfWeek} style={styles.fitRow}>
                <Text style={[styles.body, styles.fitDay]}>{DOW_NAMES[d.dayOfWeek - 1]}</Text>
                <Text style={[styles.sub, styles.fitValues]}>
                  {d.before === d.after ? `${fmt(d.after)} kcal` : `${fmt(d.before)} → ${fmt(d.after)} kcal`} · {fmt(d.proteinAfter)} g prot.
                </Text>
                <Ionicons name={d.reached ? 'checkmark-circle' : 'alert-circle-outline'} size={18} color={d.reached ? colors.success : colors.warning} />
              </View>
            ))}
            {fit.days.some((d) => !d.reached) ? (
              <Text style={styles.subXs}>Los días marcados quedan por encima porque las viandas pesan mucho en el total. Podés elegir una vianda más liviana o cambiarla por una comida casera.</Text>
            ) : null}
          </View>
        ) : null}
        <FormError message={errors.fit} />
        <Button title="Ajustar porciones a mi objetivo" icon="options-outline" variant="secondary" small loading={saving === 'fit'} onPress={fitPlan} />
      </Card>

      <Card title="Horarios habituales">
        {schedule.map((s, i) => (
          <View key={s.key} style={styles.timeRow}>
            <Text style={[styles.body, { flex: 1 }]}>{s.label}</Text>
            <TextField
              style={styles.timeField}
              value={s.time}
              onChangeText={(v) => setSchedule((list) => list.map((x, idx) => (idx === i ? { ...x, time: v } : x)))}
              placeholder="HH:MM"
              maxLength={5}
              accessibilityLabel={`Hora de ${s.label}`}
            />
            {s.end !== '' || s.key === 'trabajo' || s.key === 'almuerzo' ? (
              <TextField
                style={styles.timeField}
                value={s.end}
                onChangeText={(v) => setSchedule((list) => list.map((x, idx) => (idx === i ? { ...x, end: v } : x)))}
                placeholder="fin"
                maxLength={5}
                accessibilityLabel={`Fin de ${s.label}`}
              />
            ) : (
              <View style={styles.timeField} />
            )}
          </View>
        ))}
        <FormError message={errors.schedule} />
        <Button title="Guardar horarios" small loading={saving === 'schedule'} onPress={saveSchedule} />
      </Card>

      <Card title="Días especiales">
        <Text style={styles.sub}>Feriados, cumpleaños, viajes: el día se marca en el calendario y podés ocultar lo que no aplica.</Text>
        {special.map((d) => (
          <View key={d.date} style={styles.listRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.body}>
                {d.date} · {d.label}
              </Text>
              {d.skip?.length ? <Text style={styles.sub}>Sin: {d.skip.map((k) => schedule.find((s) => s.key === k)?.label ?? k).join(', ')}</Text> : null}
            </View>
            <Pressable onPress={() => save('special', { specialDays: special.filter((x) => x.date !== d.date) })} hitSlop={8} accessibilityLabel={`Quitar ${d.label}`}>
              <Ionicons name="trash-outline" size={19} color={colors.danger} />
            </Pressable>
          </View>
        ))}
        <FieldRow minWidth={120}>
          <TextField label="Fecha" value={newSpecial.date} onChangeText={(v) => setNewSpecial((n) => ({ ...n, date: v }))} placeholder="AAAA-MM-DD" />
          <TextField label="Nombre" value={newSpecial.label} onChangeText={(v) => setNewSpecial((n) => ({ ...n, label: v }))} placeholder="Feriado" maxLength={60} />
        </FieldRow>
        <TextField label="Nota" value={newSpecial.note} onChangeText={(v) => setNewSpecial((n) => ({ ...n, note: v }))} placeholder="Opcional" maxLength={300} />
        <Text style={styles.label}>Ocultar ese día</Text>
        <View style={styles.wrap}>
          {schedule.map((s) => {
            const on = newSpecial.skip.includes(s.key);
            return (
              <Pressable
                key={s.key}
                onPress={() => setNewSpecial((n) => ({ ...n, skip: on ? n.skip.filter((k) => k !== s.key) : [...n.skip, s.key] }))}
                style={[styles.tag, on && styles.tagOn]}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
              >
                <Text style={[styles.tagText, on && { color: colors.onPrimary }]}>{s.label}</Text>
              </Pressable>
            );
          })}
        </View>
        <FormError message={errors.special} />
        <Button title="Agregar día especial" icon="add" small variant="tinted" loading={saving === 'special'} onPress={addSpecial} />
      </Card>

      <Card title="Recordatorios">
        <View style={styles.switchRow}>
          <Text style={[styles.body, { flex: 1 }]}>Notificaciones</Text>
          <Switch value={settings.notifications} onValueChange={(v) => setS({ notifications: v })} trackColor={{ true: colors.primary }} />
        </View>
        <Text style={styles.sub}>
          {permission === 'granted'
            ? 'Permiso concedido en este dispositivo.'
            : permission === 'unsupported'
              ? 'Este navegador no admite notificaciones. En iPhone, agregá la app a la pantalla de inicio (Compartir › Agregar a inicio) y abrila desde ahí.'
              : 'Falta el permiso de notificaciones en este dispositivo.'}
        </Text>
        {permission !== 'granted' && permission !== 'unsupported' ? <Button title="Permitir notificaciones" icon="notifications-outline" small variant="tinted" onPress={enableNotifications} /> : null}
        {reminders.map((r, i) => (
          <View key={r.key} style={styles.reminder}>
            <View style={styles.switchRow}>
              <Text style={[styles.body, { flex: 1 }]}>{r.label}</Text>
              <TextField style={styles.timeField} value={r.time} onChangeText={(v) => setReminders((list) => list.map((x, idx) => (idx === i ? { ...x, time: v } : x)))} maxLength={5} accessibilityLabel={`Hora de ${r.label}`} />
              <Switch value={r.enabled} onValueChange={(v) => setReminders((list) => list.map((x, idx) => (idx === i ? { ...x, enabled: v } : x)))} trackColor={{ true: colors.primary }} />
            </View>
            <DayPicker value={r.days} onChange={(days) => setReminders((list) => list.map((x, idx) => (idx === i ? { ...x, days } : x)))} />
          </View>
        ))}
        <Text style={styles.subXs}>
          Son avisos propios de MacroEntreno, independientes de cualquier otra app o asistente. En la web solo llegan mientras la app está abierta o en segundo plano; en la app instalada llegan siempre.
        </Text>
        <FormError message={errors.reminders} />
        <View style={styles.btnRow}>
          <Button title="Guardar" small style={{ flex: 1 }} loading={saving === 'reminders'} onPress={saveReminders} />
          <Button
            title="Probar aviso"
            small
            variant="secondary"
            style={{ flex: 1 }}
            onPress={() => testNotification().then((ok) => !ok && notify('Sin permiso', 'Activá las notificaciones para esta app.'))}
          />
        </View>
      </Card>

      <Card title="Bicicleta">
        <View style={styles.switchRow}>
          <Text style={[styles.body, { flex: 1 }]}>Empezar suave (vengo sin entrenar)</Text>
          <Switch value={settings.bikeStartGentle} onValueChange={(v) => setS({ bikeStartGentle: v })} trackColor={{ true: colors.primary }} />
        </View>
        <Text style={styles.sub}>Las primeras 2 semanas desde el inicio de la rutina ({routine.startDate}) son 3-4 salidas suaves; después sigue esta tabla.</Text>
        <FieldRow minWidth={120}>
          <TextField label="Traslado por trayecto (km)" value={settings.commuteKm} onChangeText={(v) => setS({ commuteKm: v })} keyboardType="decimal-pad" />
        </FieldRow>
        <Text style={styles.label}>Días de trabajo</Text>
        <DayPicker value={settings.workDays} onChange={(v) => setS({ workDays: v })} />
        {activities.map((a, i) => (
          <View key={a.dow} style={styles.reminder}>
            <Text style={styles.label}>{DOW_NAMES[a.dow - 1]}</Text>
            <TextField value={a.label} onChangeText={(v) => setActivities((l) => l.map((x, idx) => (idx === i ? { ...x, label: v } : x)))} maxLength={60} accessibilityLabel={`Actividad del ${DOW_NAMES[a.dow - 1]}`} />
            <FieldRow minWidth={90}>
              <TextField label="Km mín." value={a.kmMin} onChangeText={(v) => setActivities((l) => l.map((x, idx) => (idx === i ? { ...x, kmMin: v } : x)))} keyboardType="decimal-pad" />
              <TextField label="Km máx." value={a.kmMax} onChangeText={(v) => setActivities((l) => l.map((x, idx) => (idx === i ? { ...x, kmMax: v } : x)))} keyboardType="decimal-pad" />
            </FieldRow>
            <Chips options={Object.entries(INTENSITY).map(([value, label]) => ({ value, label }))} value={a.intensity} onChange={(v) => setActivities((l) => l.map((x, idx) => (idx === i ? { ...x, intensity: v } : x)))} />
            <View style={styles.switchRow}>
              <Text style={[styles.sub, { flex: 1 }]}>Opcional</Text>
              <Switch value={Boolean(a.optional)} onValueChange={(v) => setActivities((l) => l.map((x, idx) => (idx === i ? { ...x, optional: v } : x)))} trackColor={{ true: colors.primary }} />
            </View>
          </View>
        ))}
        <FormError message={errors.bike} />
        <Button title="Guardar bicicleta" small loading={saving === 'bike'} onPress={saveBike} />
      </Card>

      <Card title="Fuerza (gimnasio)">
        <TextField label="Desde" value={settings.strengthFrom} onChangeText={(v) => setS({ strengthFrom: v })} placeholder="AAAA-MM-DD" hint="Desde esa fecha, esos días aparece la sesión de fuerza en la agenda." />
        <DayPicker value={settings.strengthDays} onChange={(v) => setS({ strengthDays: v })} />
        <Text style={styles.sub}>{settings.strengthDays.length} sesiones por semana. Se registran en la pestaña Entrenos.</Text>
        <FormError message={errors.strength} />
        <Button title="Guardar fuerza" small loading={saving === 'strength'} onPress={saveStrength} />
      </Card>

      <Card title="Lectura bíblica">
        {readings.map((r, i) => (
          <View key={r.dow} style={styles.reminder}>
            <Text style={styles.label}>{DOW_NAMES[r.dow - 1]}</Text>
            <TextField value={r.ref} onChangeText={(v) => setReadings((l) => l.map((x, idx) => (idx === i ? { ...x, ref: v } : x)))} placeholder="Ej. Salmo 23" maxLength={80} accessibilityLabel={`Lectura del ${DOW_NAMES[r.dow - 1]}`} />
            <TextField value={r.url} onChangeText={(v) => setReadings((l) => l.map((x, idx) => (idx === i ? { ...x, url: v } : x)))} placeholder="https://www.jw.org/es/…" autoCapitalize="none" keyboardType="url" accessibilityLabel="Enlace" />
            <TextField value={r.reflection} onChangeText={(v) => setReadings((l) => l.map((x, idx) => (idx === i ? { ...x, reflection: v } : x)))} placeholder="Reflexión breve" multiline maxLength={400} accessibilityLabel="Reflexión" />
          </View>
        ))}
        <FormError message={errors.readings} />
        <Button title="Guardar lecturas" small loading={saving === 'readings'} onPress={saveReadings} />
      </Card>

      <Card title="Rutina">
        <Text style={styles.sub}>
          {routine.title} · desde el {routine.startDate}. Objetivo de fibra {fmt(routine.settings.fiberGoal)} g.
        </Text>
        <Button title="Empezar una rutina nueva con el plan base" icon="refresh-outline" variant="secondary" small onPress={restart} />
      </Card>
    </Screen>
  );
}

const styles = createStyles(() => StyleSheet.create({
  sub: { color: colors.muted, fontSize: font.sm },
  subXs: { color: colors.muted, fontSize: font.xs, lineHeight: 16 },
  body: { color: colors.text, fontSize: font.md },
  label: { color: colors.text, fontSize: font.md, fontWeight: '600' },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  timeField: { width: 78 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44 },
  reminder: { gap: spacing.sm, paddingTop: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44 },
  fitList: { gap: 6 },
  fitRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 28 },
  fitDay: { width: 90 },
  fitValues: { flex: 1 },
  btnRow: { flexDirection: 'row', gap: spacing.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tag: { paddingHorizontal: spacing.md, minHeight: 34, justifyContent: 'center', borderRadius: 999, backgroundColor: colors.fill },
  tagOn: { backgroundColor: colors.primary },
  tagText: { color: colors.text, fontSize: font.sm, fontWeight: '500' },
  dayRow: { flexDirection: 'row', gap: 6 },
  dayBtn: { flex: 1, minHeight: 40, borderRadius: 10, backgroundColor: colors.fill, alignItems: 'center', justifyContent: 'center' },
  dayBtnOn: { backgroundColor: colors.primary },
  dayText: { color: colors.text, fontSize: font.md, fontWeight: '600' },
}));
