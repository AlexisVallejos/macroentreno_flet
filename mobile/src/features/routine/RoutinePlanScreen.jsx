import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { routinesApi } from '../../api/endpoints';
import { Button, Card, Chips, ErrorState, Loading, Screen } from '../../components';
import { useAuth } from '../../context/AuthContext';
import { useResource } from '../../hooks/useResource';
import { colors, continuous, createStyles, font, radius, spacing, useTheme } from '../../theme';
import { today } from '../../utils/dates';
import { fmt } from '../../utils/format';
import { DOW_NAMES, DOW_SHORT, gramsLabel, INTENSITY, isoDow, SLOTS } from './helpers';
import { Badge, GoalBars, MacroDistribution, NutritionLine, TotalsLine } from './parts';

const split = (v) => {
  const p = v.protein * 4;
  const c = v.carbs * 4;
  const f = v.fat * 9;
  const t = p + c + f;
  const pct = (x) => (t ? Math.round((x / t) * 100) : 0);
  return { protein: pct(p), carbs: pct(c), fat: pct(f), proteinKcal: p, carbsKcal: c, fatKcal: f };
};

/** Plan semanal: cada día con sus comidas, los valores por ingrediente, comida y día, y la semana de bici y lecturas. */
export default function RoutinePlanScreen() {
  useTheme();
  const router = useRouter();
  const { user } = useAuth();
  const [dow, setDow] = useState(isoDow(today()));
  const [open, setOpen] = useState({});
  const { data: routine, error, loading, refreshing, reload } = useResource(() => routinesApi.current(), []);

  if (error && !routine) return <ErrorState error={error} onRetry={reload} />;
  if (loading) return <Loading />;
  if (!routine) return <ErrorState error={{ message: 'Primero creá tu rutina desde la pestaña Rutina.' }} />;

  const day = routine.week.find((d) => d.dayOfWeek === dow);
  const goals = { ...user.goals, fiber: routine.settings.fiberGoal };
  const activity = routine.activities.find((a) => a.dow === dow);
  const reading = routine.readings.find((r) => r.dow === dow);

  return (
    <Screen onRefresh={reload} refreshing={refreshing}>
      <Chips options={DOW_SHORT.map((label, i) => ({ value: i + 1, label: `${label} · ${DOW_NAMES[i].slice(0, 3)}` }))} value={dow} onChange={setDow} />

      <Card title={DOW_NAMES[dow - 1]} right={<Text style={styles.sub}>total planificado</Text>}>
        <TotalsLine totals={day.totals} size="lg" />
        {day.totals.min ? (
          <Text style={styles.sub}>
            Con las porciones estimadas el día va de {fmt(day.totals.min.kcal)} a {fmt(day.totals.max.kcal)} kcal.
          </Text>
        ) : null}
        <MacroDistribution split={split(day.totals.values)} />
        <GoalBars values={day.totals.values} goals={goals} />
      </Card>

      {SLOTS.map((slot) => {
        const meal = day.meals.find((m) => m.slot === slot.key);
        if (!meal) {
          return (
            <Card key={slot.key} title={slot.label}>
              <Text style={styles.sub}>Sin comida planificada.</Text>
              <Button
                title="Agregar"
                icon="add"
                small
                variant="tinted"
                onPress={() => router.push({ pathname: '/routine-meal-edit', params: { routineId: routine.id, dayOfWeek: dow, slot: slot.key } })}
              />
            </Card>
          );
        }
        const expanded = open[meal.id] ?? false;
        return (
          <Card
            key={slot.key}
            title={slot.label}
            right={
              <Pressable onPress={() => router.push({ pathname: '/routine-meal-edit', params: { mealId: meal.id } })} hitSlop={8} accessibilityLabel={`Editar ${slot.label}`}>
                <Ionicons name="create-outline" size={21} color={colors.primary} />
              </Pressable>
            }
          >
            <Text style={styles.mealTitle}>{meal.title}</Text>
            {meal.source === 'vianda' ? <Badge label="Vianda: valores estimados" tone="warning" icon="camera-outline" /> : null}
            <TotalsLine totals={meal.totals} />
            {meal.options ? (
              <View style={{ gap: 4 }}>
                {meal.options.map((o) => (
                  <Text key={o.key} style={styles.sub}>
                    <Text style={styles.optLabel}>{o.label}: </Text>
                    {fmt(o.totals.min?.kcal ?? o.totals.values.kcal)}–{fmt(o.totals.max?.kcal ?? o.totals.values.kcal)} kcal · P {fmt(o.totals.values.protein)} g
                  </Text>
                ))}
              </View>
            ) : null}
            <Pressable onPress={() => setOpen((s) => ({ ...s, [meal.id]: !expanded }))} style={styles.toggle} accessibilityRole="button">
              <Text style={styles.toggleText}>{expanded ? 'Ocultar ingredientes' : `Ver ${meal.items.length} ingredientes`}</Text>
              <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color={colors.primary} />
            </Pressable>
            {expanded
              ? meal.items.map((it) => (
                  <View key={it.id} style={styles.item}>
                    <Text style={styles.itemName}>
                      {it.name} <Text style={styles.sub}>· {gramsLabel(it)}</Text>
                      {it.option ? <Text style={styles.sub}> · {meal.options?.find((o) => o.key === it.option)?.label}</Text> : null}
                    </Text>
                    <NutritionLine values={it.values} min={it.min} max={it.max} estimated={it.estimated} />
                    {it.source ? <Text style={styles.subXs}>{it.source.replace(/^por 100 g · /, '')}</Text> : null}
                  </View>
                ))
              : null}
            {meal.notes ? <Text style={styles.subXs}>{meal.notes}</Text> : null}
          </Card>
        );
      })}

      <Card title="Bicicleta y lectura del día">
        <View style={styles.inline}>
          <Ionicons name="bicycle-outline" size={18} color={colors.primary} />
          <Text style={styles.body}>
            {activity ? `${activity.label} · ${activity.kmMax ? `${fmt(activity.kmMin)}${activity.kmMax !== activity.kmMin ? `–${fmt(activity.kmMax)}` : ''} km · ` : ''}${INTENSITY[activity.intensity]}` : 'Sin plan'}
          </Text>
        </View>
        <View style={styles.inline}>
          <Ionicons name="book-outline" size={18} color={colors.primary} />
          <Text style={styles.body}>{reading ? reading.ref : 'Sin lectura asignada'}</Text>
        </View>
        <Text style={styles.subXs}>
          La tabla de bicicleta es una progresión orientativa, no una carga obligatoria. Si arrancás después de meses sin entrenar, las primeras semanas la rutina propone 3-4 salidas suaves.
        </Text>
        <Button title="Editar bici, lecturas y horarios" icon="settings-outline" variant="tinted" small onPress={() => router.push('/routine-settings')} />
      </Card>

      <Card title="Semana completa">
        {routine.week.map((d) => (
          <Pressable key={d.dayOfWeek} onPress={() => setDow(d.dayOfWeek)} style={[styles.weekRow, continuous, d.dayOfWeek === dow && styles.weekRowSel]}>
            <Text style={styles.weekDay}>{DOW_NAMES[d.dayOfWeek - 1]}</Text>
            <View style={{ flex: 1 }}>
              <TotalsLine totals={d.totals} />
            </View>
          </Pressable>
        ))}
      </Card>

      <Text style={styles.subXs}>
        Valores calculados con datos de composición de alimentos (USDA SR Legacy) o la etiqueta del producto. Lo marcado como estimación no es exacto. Cambiar el plan no modifica lo que ya registraste.
      </Text>
    </Screen>
  );
}

const styles = createStyles(() => StyleSheet.create({
  sub: { color: colors.muted, fontSize: font.sm },
  subXs: { color: colors.muted, fontSize: font.xs, lineHeight: 16 },
  body: { color: colors.text, fontSize: font.md, flex: 1 },
  mealTitle: { color: colors.text, fontSize: font.body, fontWeight: '600' },
  optLabel: { color: colors.text, fontWeight: '600' },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingVertical: 4 },
  toggleText: { color: colors.primary, fontSize: font.sm, fontWeight: '600' },
  item: { gap: 4, paddingVertical: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  itemName: { color: colors.text, fontSize: font.md, fontWeight: '500' },
  inline: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  weekRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.sm, borderRadius: radius.md },
  weekRowSel: { backgroundColor: colors.primarySoft },
  weekDay: { width: 82, color: colors.text, fontSize: font.sm, fontWeight: '600' },
}));
