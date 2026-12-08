import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { foodsApi, routinesApi } from '../../api/endpoints';
import { Button, Card, Chips, ErrorState, FieldRow, FormError, ListItem, Loading, Screen, TextField } from '../../components';
import { colors, createStyles, font, spacing, useTheme } from '../../theme';
import { confirm, notify } from '../../utils/confirm';
import { DOW_NAMES, DOW_SHORT, goBack, SLOTS } from './helpers';
import { NutritionLine, TotalsLine } from './parts';

const OPTION_KEYS = ['A', 'B', 'C', 'D'];
const num = (v) => (v === '' || v === null || v === undefined ? null : Number(String(v).replace(',', '.')));
const str = (v) => (v === null || v === undefined ? '' : String(v));

const fromItem = (it) => ({
  foodId: it.foodId ?? null,
  foodName: it.foodName ?? null,
  name: it.name ?? '',
  grams: str(it.grams),
  ranged: it.gramsMin !== null && it.gramsMin !== undefined,
  gramsMin: str(it.gramsMin),
  gramsMax: str(it.gramsMax),
  option: it.option ?? null,
  estimated: Boolean(it.estimated),
  note: it.note ?? '',
});

const toPayload = (it) => ({
  foodId: it.foodId,
  name: it.name.trim() || undefined,
  grams: it.ranged ? undefined : num(it.grams) ?? 0,
  gramsMin: it.ranged ? num(it.gramsMin) : null,
  gramsMax: it.ranged ? num(it.gramsMax) : null,
  option: it.option,
  estimated: it.estimated,
  note: it.note.trim() || null,
});

/**
 * Crear o editar una comida del plan: ingredientes del catálogo con sus gramos, porciones con rango
 * para lo que no se puede pesar y alternativas. Los valores se recalculan en el servidor mientras se edita.
 */
const chipRow = { flexDirection: 'row', flexWrap: 'wrap', gap: 8 };

export default function RoutineMealEditScreen() {
  useTheme();
  const router = useRouter();
  const params = useLocalSearchParams();
  const mealId = params.mealId ? Number(params.mealId) : null;
  const [routine, setRoutine] = useState(null);
  const [error, setError] = useState(null);
  const [form, setForm] = useState(null);
  const [items, setItems] = useState([]);
  const [preview, setPreview] = useState(null);
  const [picker, setPicker] = useState(null); // índice del ingrediente que elige alimento (o 'new')
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState(null);
  const [copyDays, setCopyDays] = useState([]);

  useEffect(() => {
    routinesApi
      .current()
      .then((r) => {
        if (!r) throw new Error('Primero creá tu rutina');
        setRoutine(r);
        const meal = mealId ? r.week.flatMap((d) => d.meals).find((m) => m.id === mealId) : null;
        if (mealId && !meal) throw new Error('La comida ya no existe');
        setForm({
          dayOfWeek: meal?.dayOfWeek ?? Number(params.dayOfWeek ?? 1),
          slot: meal?.slot ?? String(params.slot ?? 'desayuno'),
          title: meal?.title ?? '',
          source: meal?.source ?? 'casero',
          notes: meal?.notes ?? '',
          options: meal?.options?.map((o) => ({ key: o.key, label: o.label })) ?? [],
        });
        setItems(meal ? meal.items.map(fromItem) : []);
      })
      .catch(setError);
  }, [mealId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Vista previa de los valores (con un pequeño retardo para no llamar en cada tecla).
  useEffect(() => {
    if (!items.length) return undefined;
    const valid = items.every((it) => (it.foodId || it.name.trim().length >= 2) && (it.ranged ? num(it.gramsMin) !== null && num(it.gramsMax) !== null : num(it.grams) !== null));
    if (!valid) return undefined;
    const t = setTimeout(() => {
      routinesApi.preview(items.map(toPayload)).then(setPreview).catch(() => setPreview(null));
    }, 400);
    return () => clearTimeout(t);
  }, [items]);

  if (error) return <ErrorState error={error} />;
  if (!routine || !form) return <Loading />;

  const shown = items.length ? preview : null;
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setItem = (i, patch) => setItems((list) => list.map((it, idx) => (idx === i ? { ...it, ...patch } : it)));

  const pickFood = (food) => {
    if (picker === 'new') {
      setItems((list) => [...list, fromItem({ foodId: food.id, foodName: food.name, name: food.name, grams: 100, option: null })]);
    } else {
      // Reemplazar el alimento conserva los gramos y la porción.
      setItem(picker, { foodId: food.id, foodName: food.name, name: food.name });
    }
    setPicker(null);
  };

  const addOption = () => {
    const key = OPTION_KEYS.find((k) => !form.options.some((o) => o.key === k));
    if (!key) return;
    set({ options: [...form.options, { key, label: '' }] });
  };

  const removeOption = (key) => {
    set({ options: form.options.filter((o) => o.key !== key) });
    setItems((list) => list.map((it) => (it.option === key ? { ...it, option: null } : it)));
  };

  const save = async () => {
    if (form.title.trim().length < 2) return setFormError('Poné un nombre a la comida (ej. "Pollo con arroz").');
    if (form.options.some((o) => o.label.trim().length < 2)) return setFormError('Completá el nombre de cada alternativa.');
    const body = {
      dayOfWeek: form.dayOfWeek,
      slot: form.slot,
      title: form.title.trim(),
      source: form.source,
      notes: form.notes.trim() || null,
      options: form.options.length ? form.options.map((o) => ({ key: o.key, label: o.label.trim() })) : null,
      items: items.map(toPayload),
    };
    setSaving(true);
    setFormError(null);
    try {
      if (mealId) await routinesApi.updateMeal(mealId, body);
      else await routinesApi.createMeal(routine.id, body);
      goBack(router);
    } catch (err) {
      const fields = err.fieldErrors ?? {};
      setFormError(Object.values(fields)[0] ?? err.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!(await confirm('Eliminar comida', 'Se quita del plan. Lo que ya registraste en días anteriores no cambia.'))) return;
    try {
      await routinesApi.removeMeal(mealId);
      goBack(router);
    } catch (err) {
      setFormError(err.message);
    }
  };

  const copy = async () => {
    if (!copyDays.length) return;
    try {
      await routinesApi.copyMeal(mealId, copyDays);
      notify('Copiada', `La comida se copió a: ${copyDays.map((d) => DOW_NAMES[d - 1]).join(', ')}.`);
      setCopyDays([]);
    } catch (err) {
      setFormError(err.message);
    }
  };

  return (
    <Screen>
      <Card title="Cuándo">
        <Chips options={DOW_SHORT.map((l, i) => ({ value: i + 1, label: DOW_NAMES[i].slice(0, 3) }))} value={form.dayOfWeek} onChange={(v) => set({ dayOfWeek: v })} />
        <Chips options={SLOTS.map((s) => ({ value: s.key, label: s.label }))} value={form.slot} onChange={(v) => set({ slot: v })} />
      </Card>

      <Card title="Comida">
        <TextField label="Nombre" value={form.title} onChangeText={(v) => set({ title: v })} placeholder="Ej. Pollo con papa y verduras" maxLength={150} />
        <View style={chipRow}><Chips
          options={[
            { value: 'casero', label: 'Casera (se pesa)' },
            { value: 'vianda', label: 'Vianda (no se pesa)' },
          ]}
          value={form.source}
          onChange={(v) => set({ source: v })}
          scroll={false}
        /></View>
        <TextField label="Notas" value={form.notes} onChangeText={(v) => set({ notes: v })} multiline maxLength={500} placeholder="Opcional" />
        <Text style={styles.label}>Alternativas</Text>
        <Text style={styles.sub}>Para comidas con dos opciones (ej. “pechuga con risotto” o “carne con papas”). Cada ingrediente puede ir en una o en todas.</Text>
        {form.options.map((o) => (
          <View key={o.key} style={styles.optionRow}>
            <Text style={styles.optionKey}>{o.key}</Text>
            <TextField
              style={{ flex: 1 }}
              value={o.label}
              onChangeText={(v) => set({ options: form.options.map((x) => (x.key === o.key ? { ...x, label: v } : x)) })}
              placeholder="Nombre de la alternativa"
              maxLength={80}
            />
            <Pressable onPress={() => removeOption(o.key)} hitSlop={8} accessibilityLabel={`Quitar alternativa ${o.key}`}>
              <Ionicons name="close-circle" size={24} color={colors.danger} />
            </Pressable>
          </View>
        ))}
        {form.options.length < OPTION_KEYS.length ? <Button title="Agregar alternativa" icon="add" small variant="secondary" onPress={addOption} /> : null}
      </Card>

      <Card title="Ingredientes" right={shown ? <Text style={styles.sub}>valores en vivo</Text> : null}>
        {items.length === 0 ? <Text style={styles.sub}>Agregá alimentos del catálogo con sus gramos.</Text> : null}
        {items.map((it, i) => {
          const calc = shown?.items?.[i];
          return (
            <View key={i} style={styles.item}>
              <View style={styles.itemHead}>
                <Pressable onPress={() => setPicker(i)} style={{ flex: 1 }} accessibilityRole="button">
                  <Text style={styles.itemFood}>{it.foodName ?? 'Sin alimento del catálogo'}</Text>
                  <Text style={styles.link}>{it.foodId ? 'Cambiar alimento' : 'Elegir alimento (sin él no hay valores)'}</Text>
                </Pressable>
                <Pressable onPress={() => setItems((l) => l.filter((_, idx) => idx !== i))} hitSlop={8} accessibilityLabel="Quitar ingrediente">
                  <Ionicons name="trash-outline" size={20} color={colors.danger} />
                </Pressable>
              </View>
              <TextField label="Cómo se muestra" value={it.name} onChangeText={(v) => setItem(i, { name: v })} maxLength={150} />
              <View style={styles.switchRow}>
                <Text style={styles.body}>Porción estimada (rango)</Text>
                <Switch value={it.ranged} onValueChange={(v) => setItem(i, { ranged: v, gramsMin: it.gramsMin || it.grams, gramsMax: it.gramsMax || it.grams })} trackColor={{ true: colors.primary }} />
              </View>
              {it.ranged ? (
                <FieldRow minWidth={110}>
                  <TextField label="Mínimo (g)" value={it.gramsMin} onChangeText={(v) => setItem(i, { gramsMin: v })} keyboardType="decimal-pad" />
                  <TextField label="Máximo (g)" value={it.gramsMax} onChangeText={(v) => setItem(i, { gramsMax: v })} keyboardType="decimal-pad" />
                </FieldRow>
              ) : (
                <TextField label="Gramos (cocidos si es carne, arroz, fideos o papa)" value={it.grams} onChangeText={(v) => setItem(i, { grams: v })} keyboardType="decimal-pad" />
              )}
              {form.options.length ? (
                <Chips
                  options={[{ value: null, label: 'Todas' }, ...form.options.map((o) => ({ value: o.key, label: o.label || o.key }))]}
                  value={it.option}
                  onChange={(v) => setItem(i, { option: v })}
                />
              ) : null}
              <View style={styles.switchRow}>
                <Text style={styles.body}>Marcar como estimación</Text>
                <Switch value={it.estimated || it.ranged} disabled={it.ranged} onValueChange={(v) => setItem(i, { estimated: v })} trackColor={{ true: colors.primary }} />
              </View>
              {calc ? <NutritionLine values={calc.values} min={calc.min} max={calc.max} estimated={calc.estimated} /> : null}
              {picker === i ? <FoodPicker onPick={pickFood} onClose={() => setPicker(null)} /> : null}
            </View>
          );
        })}
        {picker === 'new' ? <FoodPicker onPick={pickFood} onClose={() => setPicker(null)} /> : <Button title="Agregar ingrediente" icon="add" variant="tinted" onPress={() => setPicker('new')} />}
      </Card>

      {shown ? (
        <Card title="Total de la comida">
          <TotalsLine totals={shown.totals} size="lg" />
          {form.options.length ? <Text style={styles.sub}>Suma todas las alternativas; en el plan cada una se calcula por separado.</Text> : null}
        </Card>
      ) : null}

      <FormError message={formError} />
      <Button title="Guardar en el plan" icon="save-outline" loading={saving} onPress={save} />

      {mealId ? (
        <>
          <Card title="Copiar a otros días">
            <View style={styles.dayRow}>
              {DOW_SHORT.map((l, i) => {
                const d = i + 1;
                const on = copyDays.includes(d);
                const self = d === form.dayOfWeek;
                return (
                  <Pressable
                    key={d}
                    disabled={self}
                    onPress={() => setCopyDays((list) => (on ? list.filter((x) => x !== d) : [...list, d]))}
                    style={[styles.dayBtn, on && styles.dayBtnOn, self && { opacity: 0.3 }]}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={DOW_NAMES[i]}
                  >
                    <Text style={[styles.dayText, on && { color: colors.onPrimary }]}>{l}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.sub}>Reemplaza lo que haya en ese momento del día. Guardá antes los cambios.</Text>
            <Button title="Copiar" icon="copy-outline" small variant="secondary" disabled={!copyDays.length} onPress={copy} />
          </Card>
          <Button title="Eliminar del plan" icon="trash-outline" variant="danger" onPress={remove} />
        </>
      ) : null}
    </Screen>
  );
}

/** Buscador del catálogo de alimentos (globales y propios). */
function FoodPicker({ onPick, onClose }) {
  useTheme();
  const [search, setSearch] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => {
      setLoading(true);
      foodsApi
        .list({ search: search.trim() || undefined, limit: 20 })
        .then((res) => setResults(res.data))
        .catch(() => setResults([]))
        .finally(() => setLoading(false));
    }, 300);
    return () => clearTimeout(t);
  }, [search]);
  return (
    <View style={styles.picker}>
      <View style={styles.itemHead}>
        <TextField style={{ flex: 1 }} value={search} onChangeText={setSearch} placeholder="Buscar alimento…" autoFocus />
        <Pressable onPress={onClose} hitSlop={8} accessibilityLabel="Cerrar buscador">
          <Ionicons name="close" size={24} color={colors.muted} />
        </Pressable>
      </View>
      {loading ? <ActivityIndicator color={colors.primary} /> : null}
      {results.map((f) => (
        <ListItem
          key={f.id}
          icon="nutrition-outline"
          title={f.name}
          subtitle={`${f.kcal} kcal · P ${f.protein} · C ${f.carbs} · G ${f.fat} — ${f.portionDescription ?? `por ${f.portionGrams} g`}`}
          onPress={() => onPick(f)}
        />
      ))}
      {!loading && !results.length ? <Text style={styles.sub}>Sin resultados. Podés crear el alimento desde Diario › Registrar comida.</Text> : null}
    </View>
  );
}

const styles = createStyles(() => StyleSheet.create({
  sub: { color: colors.muted, fontSize: font.sm },
  body: { color: colors.text, fontSize: font.md, flex: 1 },
  label: { color: colors.text, fontSize: font.md, fontWeight: '600' },
  link: { color: colors.primary, fontSize: font.sm, fontWeight: '600' },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  optionKey: { color: colors.primary, fontSize: font.body, fontWeight: '700', width: 18 },
  item: { gap: spacing.sm, paddingVertical: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  itemHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  itemFood: { color: colors.text, fontSize: font.body - 1, fontWeight: '600' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 40 },
  picker: { gap: spacing.sm, padding: spacing.md, borderRadius: 14, backgroundColor: colors.cardAlt },
  dayRow: { flexDirection: 'row', gap: spacing.sm },
  dayBtn: { flex: 1, minHeight: 44, borderRadius: 12, backgroundColor: colors.fill, alignItems: 'center', justifyContent: 'center' },
  dayBtnOn: { backgroundColor: colors.primary },
  dayText: { color: colors.text, fontSize: font.body, fontWeight: '600' },
}));
