import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { routinesApi } from '../../api/endpoints';
import { Button, Card, EmptyState, ErrorState, Loading, Screen } from '../../components';
import { useResource } from '../../hooks/useResource';
import { colors, continuous, createStyles, font, numeric, radius, spacing, tracking, useTheme } from '../../theme';
import { confirm, notify } from '../../utils/confirm';
import { addDays, today } from '../../utils/dates';
import { fmt } from '../../utils/format';
import { INTENSITY, keyIcon, longDate, mondayOfIso, pickNow } from './helpers';
import { CheckCircle, GoalBars, MacroDistribution, ScalePicker, TotalsLine, WeekStrip } from './parts';
import { useReminders } from './reminders';

/**
 * Pestaña "Rutina" del atleta: el día con lo que corresponde hacer ahora primero, el horario con
 * tildes, las comidas con sus valores, la bici, la lectura, el agua, el sueño y la semana.
 */
export default function RoutineScreen() {
  useTheme();
  const router = useRouter();
  const [date, setDate] = useState(today());
  const { data: day, error, loading, refreshing, reload, setData } = useResource(() => routinesApi.day(date), [date]);
  useReminders(day?.routine ? day : null);

  if (error && !day) return <ErrorState error={error} onRetry={reload} />;
  if (loading || !day) return <Loading />;
  if (!day.routine) return <CreateRoutine onCreated={reload} />;

  const isToday = date === today();
  const now = pickNow(day.timeline, date);
  const refresh = () => routinesApi.day(date).then(setData).catch(() => {});

  const openMeal = (mealId) => router.push({ pathname: '/routine-meal', params: { mealId, date } });

  const toggle = async (entry) => {
    try {
      if (entry.kind === 'meal') {
        if (!entry.mealId) return notify('Sin comida planificada', 'Agregala desde el plan semanal.');
        if (!entry.done) return openMeal(entry.mealId);
        if (!(await confirm('Deshacer comida', `Se quitan del diario los alimentos registrados en ${entry.label.toLowerCase()}.`, { confirmText: 'Deshacer' }))) return;
        await routinesApi.unlogMeal(date, entry.key);
      } else if (entry.key === 'bici' && !entry.done) {
        return router.push({ pathname: '/routine-ride', params: { date } });
      } else if (entry.key === 'fuerza') {
        return router.push({ pathname: '/workout-form', params: { date } });
      } else {
        await routinesApi.check(date, entry.key === 'lectura' ? 'lectura' : entry.key, !entry.done);
      }
      await refresh();
    } catch (err) {
      notify('No se pudo guardar', err.message);
    }
  };

  const saveHabits = async (patch) => {
    // Respuesta inmediata en pantalla; si falla, se recarga lo guardado.
    setData((d) => ({ ...d, habits: { ...d.habits, ...patch } }));
    try {
      await routinesApi.habits({ date, ...patch });
    } catch (err) {
      notify('No se pudo guardar', err.message);
      refresh();
    }
  };

  const settings = day.routine.settings;
  const water = day.habits.waterMl ?? 0;
  const week = day.week;

  return (
    <Screen onRefresh={reload} refreshing={refreshing}>
      <View>
        <Text style={styles.date}>{longDate(date)}</Text>
        <Text style={styles.sub}>
          {day.routine.title} · {day.mealsDone} de {day.mealsTotal} comidas · {fmt(day.km)} km
        </Text>
      </View>

      <WeekStrip
        days={week.days}
        selected={date}
        todayIso={today()}
        onSelect={setDate}
        onPrev={() => setDate(addDays(mondayOfIso(date), -7))}
        onNext={() => setDate(addDays(mondayOfIso(date), 7))}
      />
      {!isToday ? <Button title="Volver a hoy" icon="today-outline" variant="ghost" small onPress={() => setDate(today())} /> : null}

      {day.special ? (
        <View style={[styles.special, continuous]}>
          <Ionicons name="star-outline" size={18} color={colors.warning} />
          <View style={{ flex: 1 }}>
            <Text style={styles.specialTitle}>{day.special.label}</Text>
            {day.special.note ? <Text style={styles.sub}>{day.special.note}</Text> : null}
          </View>
        </View>
      ) : null}

      {now ? <NowCard entry={now} day={day} onPress={() => toggle(now)} onOpenMeal={openMeal} /> : null}

      <Card title="Macros del día" right={<Text style={styles.sub}>registrado / objetivo</Text>}>
        <TotalsLine totals={{ values: day.consumed.values, fiberPartial: day.consumed.fiberPartial }} size="lg" />
        <MacroDistribution split={day.consumed.split} />
        <GoalBars values={day.consumed.values} goals={day.goals} planned={day.planned?.values} />
        {day.planned ? (
          <View style={{ gap: 4 }}>
            <Text style={styles.label}>Planificado para el día</Text>
            <TotalsLine totals={day.planned} />
          </View>
        ) : null}
        <Button title="Ver el diario del día" icon="restaurant-outline" variant="tinted" small onPress={() => router.push('/diary')} />
      </Card>

      <Card title="Agenda" right={<Text style={styles.sub}>Tocá el círculo para marcar</Text>}>
        {day.timeline.map((entry) => {
          const meal = entry.kind === 'meal' ? day.meals.find((m) => m.slot === entry.key) : null;
          return (
            <Pressable
              key={entry.key}
              onPress={() => (meal ? openMeal(meal.id) : entry.key === 'lectura' && day.reading ? WebBrowser.openBrowserAsync(day.reading.url) : toggle(entry))}
              style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }, entry.planned === false && { opacity: 0.55 }]}
            >
              <Text style={[styles.time, entry.done && styles.timeDone]}>{entry.time}</Text>
              <View style={[styles.iconWrap, continuous]}>
                <Ionicons name={keyIcon(entry)} size={17} color={colors.primary} />
              </View>
              <View style={styles.rowText}>
                <Text style={[styles.rowTitle, entry.done && styles.rowTitleDone]} numberOfLines={2}>
                  {entry.label}
                  {entry.end ? <Text style={styles.sub}> · hasta {entry.end}</Text> : null}
                  {entry.optional ? <Text style={styles.sub}> · opcional</Text> : null}
                </Text>
                {entry.title ? (
                  <Text style={styles.sub} numberOfLines={2}>
                    {meal?.log?.title ?? entry.title}
                  </Text>
                ) : null}
                {meal ? <TotalsLine totals={meal.done && meal.log?.totals ? { values: meal.log.totals, estimated: meal.log.items?.some((i) => i.estimated) } : meal.totals} /> : null}
                {meal?.done && meal.log?.viaPhoto ? <Text style={styles.sub}>Registrada con foto (estimación de la IA)</Text> : null}
              </View>
              <CheckCircle done={entry.done} onPress={() => toggle(entry)} label={`${entry.label}: ${entry.done ? 'hecho' : 'pendiente'}`} />
            </Pressable>
          );
        })}
      </Card>

      <ActivityCard day={day} date={date} onChanged={refresh} />

      {day.reading ? (
        <Card title="Lectura bíblica" right={<Text style={styles.sub}>10–15 min</Text>}>
          <Text style={styles.readingRef}>{day.reading.ref}</Text>
          {day.reading.reflection ? <Text style={styles.body}>{day.reading.reflection}</Text> : null}
          <View style={styles.btnCol}>
            <Button title="Leer en jw.org" icon="open-outline" variant="tinted" onPress={() => WebBrowser.openBrowserAsync(day.reading.url)} />
            <Button
              title={day.reading.done ? 'Leída ✓' : 'Marcar como leída'}
              icon={day.reading.done ? 'checkmark-circle' : 'checkmark-circle-outline'}
              variant={day.reading.done ? 'primary' : 'secondary'}
              onPress={() => toggle({ key: 'lectura', kind: 'reading', done: day.reading.done })}
            />
          </View>
        </Card>
      ) : null}

      <Card title="Agua y descanso">
        <View style={styles.goalHead}>
          <Text style={styles.label}>Agua</Text>
          <Text style={styles.value}>
            {fmt(water / 1000)} <Text style={styles.sub}>/ {fmt(settings.waterGoalMl / 1000)} L</Text>
          </Text>
        </View>
        <View style={styles.track}>
          <View style={[styles.trackFill, { width: `${Math.min(water / settings.waterGoalMl, 1) * 100}%` }]} />
        </View>
        <View style={styles.btnRow}>
          <Button title="−250" small variant="secondary" style={{ flex: 1 }} onPress={() => saveHabits({ waterMl: Math.max(0, water - 250) })} />
          <Button title="+250 ml" small variant="tinted" icon="water-outline" style={{ flex: 2 }} onPress={() => saveHabits({ waterMl: water + 250 })} />
          <Button title="+500 ml" small variant="tinted" style={{ flex: 2 }} onPress={() => saveHabits({ waterMl: water + 500 })} />
        </View>

        <View style={[styles.goalHead, { marginTop: spacing.sm }]}>
          <Text style={styles.label}>Horas de sueño (noche anterior)</Text>
          <Text style={styles.value}>
            {day.habits.sleepHours === null ? '—' : fmt(day.habits.sleepHours)} <Text style={styles.sub}>/ {fmt(settings.sleepGoalHours)} h</Text>
          </Text>
        </View>
        <View style={styles.btnRow}>
          <Button title="−½ h" small variant="secondary" style={{ flex: 1 }} onPress={() => saveHabits({ sleepHours: Math.max(0, (day.habits.sleepHours ?? settings.sleepGoalHours) - 0.5) })} />
          <Button title="+½ h" small variant="secondary" style={{ flex: 1 }} onPress={() => saveHabits({ sleepHours: Math.min(24, (day.habits.sleepHours ?? settings.sleepGoalHours - 0.5) + 0.5) })} />
        </View>
        <ScalePicker label="Energía" value={day.habits.energy} onChange={(v) => saveHabits({ energy: v })} />
        <ScalePicker label="Hambre" value={day.habits.hunger} onChange={(v) => saveHabits({ hunger: v })} low="Poca" high="Mucha" />
        <ScalePicker label="Rendimiento" value={day.habits.performance} onChange={(v) => saveHabits({ performance: v })} />
      </Card>

      <Card title="Semana" right={<Text style={styles.sub}>{week.start.slice(8)}/{week.start.slice(5, 7)} – {week.end.slice(8)}/{week.end.slice(5, 7)}</Text>}>
        <View style={styles.weekStats}>
          <WeekStat icon="restaurant-outline" label="Comidas" value={`${week.summary.mealsDone}/${week.summary.mealsPlanned}`} />
          <WeekStat icon="bicycle-outline" label="Km" value={`${fmt(week.summary.km)}`} sub={week.summary.kmPlanned ? `de ~${fmt(week.summary.kmPlanned)}` : null} />
          <WeekStat icon="book-outline" label="Lecturas" value={`${week.summary.readings}/7`} />
          <WeekStat icon="barbell-outline" label="Fuerza" value={String(week.summary.workouts)} />
        </View>
        <Text style={styles.sub}>Cada día cuenta, pero lo que suma es la constancia de la semana. Ajustá el plan si algo no te resulta sostenible.</Text>
      </Card>

      <View style={{ gap: spacing.sm }}>
        <Button title="Plan semanal y macros" icon="calendar-outline" variant="tinted" onPress={() => router.push('/routine-plan')} />
        <Button title="Seguimiento físico" icon="trending-up-outline" variant="tinted" onPress={() => router.push('/routine-tracking')} />
        <Button title="Horarios, recordatorios y metas" icon="settings-outline" variant="tinted" onPress={() => router.push('/routine-settings')} />
      </View>
    </Screen>
  );
}

/** Lo que corresponde hacer ahora, primero y con la acción a un toque. */
function NowCard({ entry, day, onPress, onOpenMeal }) {
  useTheme();
  const meal = entry.kind === 'meal' ? day.meals.find((m) => m.slot === entry.key) : null;
  const action =
    entry.kind === 'meal' ? 'Registrar comida' : entry.key === 'bici' ? 'Registrar salida' : entry.key === 'fuerza' ? 'Cargar sesión' : entry.key === 'lectura' ? 'Marcar leída' : 'Marcar hecho';
  return (
    <View style={[styles.now, continuous]}>
      <View style={styles.nowHead}>
        <Ionicons name={keyIcon(entry)} size={18} color={colors.onPrimary} />
        <Text style={styles.nowKicker}>AHORA · {entry.time}</Text>
      </View>
      <Text style={styles.nowTitle}>{entry.label}</Text>
      {entry.title ? <Text style={styles.nowSub}>{entry.title}</Text> : null}
      {meal ? (
        <Text style={styles.nowSub}>
          ≈ {fmt(meal.totals.values.kcal)} kcal · P {fmt(meal.totals.values.protein)} g{meal.totals.estimated ? ' · estimación' : ''}
        </Text>
      ) : null}
      <Pressable
        onPress={meal ? () => onOpenMeal(meal.id) : onPress}
        accessibilityRole="button"
        style={({ pressed }) => [styles.nowBtn, continuous, pressed && { opacity: 0.85 }]}
      >
        <Text style={styles.nowBtnText}>{action}</Text>
        <Ionicons name="arrow-forward" size={18} color={colors.primary} />
      </Pressable>
    </View>
  );
}

/** Bicicleta del día: lo planificado (con la fase), el traslado, las salidas registradas y fuerza. */
function ActivityCard({ day, date, onChanged }) {
  useTheme();
  const router = useRouter();
  const { plan, phase, week } = day.activity;
  const rest = !plan || plan.intensity === 'descanso';
  const kmText = plan && !rest ? (plan.kmMin === plan.kmMax ? `${fmt(plan.kmMin)} km` : `${fmt(plan.kmMin)}–${fmt(plan.kmMax)} km`) : null;

  const quickCommute = async () => {
    try {
      await routinesApi.createRide({ date, kind: 'traslado', km: day.activity.commuteKm });
      onChanged();
    } catch (err) {
      notify('No se pudo guardar', err.message);
    }
  };

  return (
    <Card title="Actividad" right={<Text style={styles.sub}>{fmt(day.km)} km hoy</Text>}>
      <View style={styles.activityHead}>
        <View style={[styles.iconWrap, continuous]}>
          <Ionicons name="bicycle-outline" size={18} color={colors.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.rowTitle}>{plan?.label ?? 'Sin plan para hoy'}</Text>
          <Text style={styles.sub}>
            {kmText ? `${kmText} · ${INTENSITY[plan.intensity]}` : 'Descanso'}
            {plan?.optional && !rest ? ' · opcional' : ''}
          </Text>
        </View>
      </View>
      {phase === 'inicio' ? (
        <Text style={styles.note}>
          Semana {week} de inicio: pocas salidas y suaves para volver de a poco. Después sigue la progresión del plan.
        </Text>
      ) : null}
      {day.activity.commuteKm ? (
        <Text style={styles.sub}>Traslado al trabajo: ~{fmt(day.activity.commuteKm)} km (ida y vuelta).</Text>
      ) : null}

      {day.rides.map((r) => (
        <Pressable key={r.id} onPress={() => router.push({ pathname: '/routine-ride', params: { date, id: r.id } })} style={styles.ride}>
          <Text style={styles.rowTitle}>
            {r.kind === 'traslado' ? 'Traslado' : 'Salida'} · {fmt(r.km)} km{r.minutes ? ` · ${r.minutes} min` : ''}
          </Text>
          <Text style={styles.sub}>
            {[r.rpe ? `Esfuerzo ${r.rpe}/10` : null, r.recovery ? `Recuperación ${r.recovery}/5` : null].filter(Boolean).join(' · ') || 'Tocá para completar'}
          </Text>
        </Pressable>
      ))}

      <View style={styles.btnCol}>
        <Button title="Registrar salida en bici" icon="add" onPress={() => router.push({ pathname: '/routine-ride', params: { date } })} />
        {day.activity.commuteKm ? (
          <Button title={`Sumar traslado de hoy (${fmt(day.activity.commuteKm)} km)`} icon="briefcase-outline" variant="secondary" onPress={quickCommute} />
        ) : null}
      </View>

      {day.strength ? (
        <View style={[styles.strength, continuous]}>
          <Ionicons name="barbell-outline" size={18} color={colors.primary} />
          <Text style={[styles.rowTitle, { flex: 1 }]}>{day.strength.done ? 'Fuerza: sesión registrada' : 'Hoy toca fuerza (gimnasio)'}</Text>
          <Button title={day.strength.done ? 'Ver' : 'Cargar'} small variant="tinted" onPress={() => router.push(day.strength.done ? '/workouts' : { pathname: '/workout-form', params: { date } })} />
        </View>
      ) : null}
    </Card>
  );
}

function WeekStat({ icon, label, value, sub }) {
  useTheme();
  return (
    <View style={styles.weekStat}>
      <Ionicons name={icon} size={16} color={colors.primary} />
      <Text style={styles.weekStatValue}>{value}</Text>
      <Text style={styles.sub}>{label}</Text>
      {sub ? <Text style={styles.subXs}>{sub}</Text> : null}
    </View>
  );
}

/** Sin rutina: crear con el plan base o empezar de cero. */
function CreateRoutine({ onCreated }) {
  useTheme();
  const [saving, setSaving] = useState(null);
  const create = async (template) => {
    setSaving(template);
    try {
      await routinesApi.create({ template, startDate: today() });
      onCreated();
    } catch (err) {
      notify('No se pudo crear la rutina', err.message);
    } finally {
      setSaving(null);
    }
  };
  return (
    <Screen>
      <EmptyState
        icon="calendar-outline"
        title="Todavía no tenés una rutina"
        message="La rutina reúne tu plan semanal de comidas con sus macros, el horario del día, la bicicleta, la lectura bíblica, el agua y el sueño."
      />
      <Card title="Plan base">
        <Text style={styles.body}>
          Desayuno, colación, almuerzo (viandas de Alicia con valores estimados), merienda y cena para los 7 días, más la progresión de bicicleta,
          las lecturas y los recordatorios. Todo se puede editar: son opciones de partida, no porciones obligatorias.
        </Text>
        <Button title="Crear con el plan base" icon="sparkles-outline" loading={saving === 'forma'} onPress={() => create('forma')} />
        <Button title="Empezar vacía" variant="secondary" loading={saving === 'vacia'} onPress={() => create('vacia')} />
      </Card>
    </Screen>
  );
}

const styles = createStyles(() => StyleSheet.create({
  date: { color: colors.text, fontSize: font.xxl, fontWeight: '700', letterSpacing: tracking.title },
  sub: { color: colors.muted, fontSize: font.sm },
  subXs: { color: colors.muted, fontSize: font.xs },
  body: { color: colors.text, fontSize: font.md, lineHeight: 21 },
  label: { color: colors.text, fontSize: font.md, fontWeight: '600' },
  value: { ...numeric, color: colors.text, fontSize: font.md, fontWeight: '700' },
  note: { color: colors.warning, fontSize: font.sm },
  special: { flexDirection: 'row', gap: spacing.md, alignItems: 'center', padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.warning },
  specialTitle: { color: colors.text, fontSize: font.md, fontWeight: '700' },
  now: { backgroundColor: colors.primary, borderRadius: radius.lg, padding: spacing.lg + 2, gap: 6 },
  nowHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  nowKicker: { color: colors.onPrimary, fontSize: font.xs, fontWeight: '700', letterSpacing: 0.8, opacity: 0.85 },
  nowTitle: { color: colors.onPrimary, fontSize: font.xl, fontWeight: '700', letterSpacing: tracking.headline },
  nowSub: { color: colors.onPrimary, fontSize: font.sm, opacity: 0.9 },
  nowBtn: { marginTop: spacing.sm, minHeight: 46, borderRadius: radius.pill, backgroundColor: colors.onPrimary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  nowBtnText: { color: colors.primary, fontSize: font.body, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm, minHeight: 56 },
  time: { ...numeric, width: 44, color: colors.text, fontSize: font.sm, fontWeight: '600' },
  timeDone: { color: colors.muted },
  iconWrap: { width: 34, height: 34, borderRadius: 9, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { color: colors.text, fontSize: font.body - 1, fontWeight: '600' },
  rowTitleDone: { color: colors.muted, textDecorationLine: 'line-through' },
  readingRef: { color: colors.text, fontSize: font.xl, fontWeight: '700' },
  btnRow: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
  btnCol: { gap: spacing.sm },
  goalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: spacing.sm },
  track: { height: 12, borderRadius: 6, backgroundColor: colors.fill, overflow: 'hidden' },
  trackFill: { height: '100%', borderRadius: 6, backgroundColor: colors.secondary },
  activityHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  ride: { paddingVertical: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, gap: 2 },
  strength: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.primarySoft },
  weekStats: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  weekStat: { flex: 1, alignItems: 'center', gap: 2 },
  weekStatValue: { ...numeric, color: colors.text, fontSize: font.xl, fontWeight: '700' },
}));
