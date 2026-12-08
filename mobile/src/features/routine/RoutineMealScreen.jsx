import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { routinesApi } from '../../api/endpoints';
import { Button, Card, Chips, ErrorState, FormError, Loading, Screen } from '../../components';
import { colors, continuous, createStyles, font, numeric, radius, spacing, useTheme } from '../../theme';
import { confirm, notify } from '../../utils/confirm';
import { formatDayLabel } from '../../utils/dates';
import { FoodPhotoCard } from '../diary/FoodPhotoCard';
import { addValues, goBack, gramsLabel, scaleValues, slotInfo } from './helpers';
import { Badge, NutritionLine } from './parts';

const PORTIONS = [
  { value: 'min', label: 'Chica' },
  { value: 'mid', label: 'Normal' },
  { value: 'max', label: 'Grande' },
];
const DIARY_MEAL = { colacion: 'snack' };

const isRanged = (it) => it.gramsMin !== null && it.gramsMin !== undefined;
const portionGrams = (it, portion) => (isRanged(it) ? (portion === 'min' ? it.gramsMin : portion === 'max' ? it.gramsMax : it.grams) : it.grams);
const toNum = (s) => Number(String(s).replace(',', '.'));

/**
 * Registrar una comida del plan: se eligen la alternativa y el tamaño de porción (viandas),
 * se corrigen los gramos reales y se ve cómo cambian los macros antes de guardar.
 */
const chipRow = { flexDirection: 'row', flexWrap: 'wrap', gap: 8 };

export default function RoutineMealScreen() {
  useTheme();
  const router = useRouter();
  const { mealId, date } = useLocalSearchParams();
  const [day, setDay] = useState(null);
  const [error, setError] = useState(null);
  const [option, setOption] = useState(null);
  const [portion, setPortion] = useState('mid');
  const [grams, setGrams] = useState({});
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState(null);
  const [photoMode, setPhotoMode] = useState(false);

  // Al cargar: valores iniciales con lo ya registrado, o lo del plan.
  useEffect(() => {
    routinesApi
      .day(String(date))
      .then((d) => {
        setDay(d);
        const m = d.meals?.find((x) => x.id === Number(mealId));
        if (!m) return;
        const log = m.log;
        setOption(log?.option ?? m.selectedOption ?? null);
        setPortion(log?.portion ?? 'mid');
        const initial = {};
        for (const it of m.items) {
          const logged = log?.items?.find((x) => x.name === it.name);
          initial[it.id] = String(logged ? logged.grams : portionGrams(it, log?.portion ?? 'mid'));
        }
        setGrams(initial);
      })
      .catch(setError);
  }, [date, mealId]);

  const meal = day?.meals?.find((m) => m.id === Number(mealId));

  const visible = useMemo(() => (meal ? meal.items.filter((it) => !it.option || it.option === option) : []), [meal, option]);
  const live = useMemo(
    () => visible.map((it) => (it.available ? scaleValues(it.values, it.grams, toNum(grams[it.id] ?? it.grams) || 0) : null)),
    [visible, grams],
  );
  const total = addValues(live);
  const anyRange = visible.some(isRanged);
  const estimated = visible.some((it) => it.estimated);

  if (error) return <ErrorState error={error} onRetry={() => routinesApi.day(String(date)).then(setDay).catch(setError)} />;
  if (!day) return <Loading />;
  if (!meal) return <ErrorState error={{ message: 'Esa comida ya no está en el plan de este día.' }} />;

  const choosePortion = (p) => {
    setPortion(p);
    setGrams((g) => {
      const next = { ...g };
      for (const it of meal.items) if (isRanged(it)) next[it.id] = String(portionGrams(it, p));
      return next;
    });
  };

  const save = async () => {
    const items = [];
    for (const it of visible) {
      const value = toNum(grams[it.id]);
      if (Number.isNaN(value) || value < 0 || value > 3000) return setFormError(`Revisá los gramos de "${it.name}" (0 a 3000).`);
      items.push({ itemId: it.id, grams: value });
    }
    setSaving(true);
    setFormError(null);
    try {
      const res = await routinesApi.logMeal(meal.id, { date: String(date), option, portion, items });
      if (res.skipped?.length) notify('Registrada', `Sin datos nutricionales (no se cargaron al diario): ${res.skipped.join(', ')}.`);
      goBack(router);
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const undo = async () => {
    if (!(await confirm('Deshacer comida', 'Se quitan del diario los alimentos registrados de esta comida.', { confirmText: 'Deshacer' }))) return;
    try {
      await routinesApi.unlogMeal(String(date), meal.slot);
      goBack(router);
    } catch (err) {
      setFormError(err.message);
    }
  };

  const afterPhoto = async () => {
    try {
      await routinesApi.logMeal(meal.id, { date: String(date), option, viaPhoto: true });
      goBack(router);
    } catch (err) {
      setFormError(err.message);
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: `${slotInfo(meal.slot).label} · ${formatDayLabel(String(date))}` }} />
      <Card>
        <Text style={styles.title}>{meal.title}</Text>
        <View style={styles.badges}>
          {meal.source === 'vianda' ? <Badge label="Vianda / sin balanza" tone="warning" icon="camera-outline" /> : <Badge label="Se puede pesar" tone="primary" icon="scale-outline" />}
          {meal.done ? <Badge label="Registrada" tone="primary" icon="checkmark-circle" /> : null}
        </View>
        {meal.notes ? <Text style={styles.notes}>{meal.notes}</Text> : null}
        {meal.options ? (
          <View style={{ gap: 6 }}>
            <Text style={styles.label}>¿Qué comiste?</Text>
            <Chips options={meal.options.map((o) => ({ value: o.key, label: o.label }))} value={option} onChange={setOption} />
          </View>
        ) : null}
        {anyRange && !photoMode ? (
          <View style={{ gap: 6 }}>
            <Text style={styles.label}>Tamaño de la porción</Text>
            <View style={chipRow}><Chips options={PORTIONS} value={portion} onChange={choosePortion} scroll={false} /></View>
          </View>
        ) : null}
      </Card>

      {meal.source === 'vianda' ? (
        <Button
          title={photoMode ? 'Volver a la estimación por porciones' : 'Registrar con foto (la IA estima)'}
          icon={photoMode ? 'list-outline' : 'camera-outline'}
          variant="tinted"
          onPress={() => setPhotoMode((v) => !v)}
        />
      ) : null}

      {photoMode ? (
        <FoodPhotoCard date={String(date)} meal={DIARY_MEAL[meal.slot] ?? meal.slot} onDone={afterPhoto} />
      ) : (
        <>
          <Card title="Ingredientes" right={<Text style={styles.sub}>gramos reales</Text>}>
            {visible.map((it, index) => (
              <View key={it.id} style={styles.item}>
                <View style={styles.itemHead}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.itemName}>{it.name}</Text>
                    <Text style={styles.sub}>
                      Plan: {gramsLabel(it)}
                      {it.foodName && it.foodName !== it.name ? ` · ${it.foodName}` : ''}
                    </Text>
                  </View>
                  <View style={[styles.gramsBox, continuous]}>
                    <TextInput
                      value={grams[it.id] ?? ''}
                      onChangeText={(v) => setGrams((g) => ({ ...g, [it.id]: v.replace(/[^0-9.,]/g, '') }))}
                      keyboardType="decimal-pad"
                      selectTextOnFocus
                      accessibilityLabel={`Gramos de ${it.name}`}
                      style={styles.gramsInput}
                    />
                    <Text style={styles.sub}>g</Text>
                  </View>
                </View>
                {it.available ? (
                  <NutritionLine values={live[index]} estimated={it.estimated} />
                ) : (
                  <NutritionLine values={null} />
                )}
                {it.note ? <Text style={styles.subXs}>{it.note}</Text> : null}
                {it.source ? <Text style={styles.subXs}>Fuente: {it.source.replace(/^por 100 g · /, '')}</Text> : null}
              </View>
            ))}
          </Card>

          <Card title="Total de la comida">
            <NutritionLine values={total.values} fiberPartial={total.fiberPartial} estimated={estimated} size="lg" />
            {anyRange ? (
              <Text style={styles.sub}>
                Rango estimado del plan: {meal.totals.min?.kcal ?? '—'}–{meal.totals.max?.kcal ?? '—'} kcal. Las viandas no se pueden pesar: el valor es aproximado.
              </Text>
            ) : null}
            <Text style={styles.subXs}>No es una porción máxima ni una obligación: ajustá según tu hambre, saciedad y actividad.</Text>
          </Card>

          <FormError message={formError} />
          <Button title={meal.done ? 'Actualizar registro' : 'Registrar como comida hecha'} icon="checkmark-circle-outline" loading={saving} onPress={save} />
        </>
      )}
      {photoMode ? <FormError message={formError} /> : null}
      {meal.done ? <Button title="Deshacer" icon="arrow-undo-outline" variant="danger" onPress={undo} /> : null}
      <Button title="Editar esta comida en el plan" icon="create-outline" variant="ghost" onPress={() => router.push({ pathname: '/routine-meal-edit', params: { mealId: meal.id } })} />
    </Screen>
  );
}

const styles = createStyles(() => StyleSheet.create({
  title: { color: colors.text, fontSize: font.xl, fontWeight: '700' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  notes: { color: colors.muted, fontSize: font.sm, lineHeight: 19 },
  label: { color: colors.text, fontSize: font.md, fontWeight: '600' },
  sub: { color: colors.muted, fontSize: font.sm },
  subXs: { color: colors.muted, fontSize: font.xs },
  item: { gap: 6, paddingVertical: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  itemHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  itemName: { color: colors.text, fontSize: font.body - 1, fontWeight: '600' },
  gramsBox: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.fill, borderRadius: radius.md, paddingHorizontal: spacing.md, minHeight: 46 },
  gramsInput: { ...numeric, width: 64, color: colors.text, fontSize: font.body, fontWeight: '700', textAlign: 'right', paddingVertical: 8, ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : null) },
}));
