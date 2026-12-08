import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Polyline, Text as SvgText } from 'react-native-svg';
import { colors, continuous, createStyles, font, numeric, radius, spacing, useTheme } from '../../theme';
import { fmt } from '../../utils/format';
import { DOW_SHORT } from './helpers';

/* ------------------------------ Valores nutricionales ------------------------------ */

/** Etiqueta chica: "Estimación", "Fibra parcial", "Sin datos". */
export function Badge({ label, tone = 'muted', icon }) {
  useTheme();
  const color = tone === 'warning' ? colors.warning : tone === 'primary' ? colors.primary : tone === 'danger' ? colors.danger : colors.muted;
  return (
    <View style={[styles.badge, { borderColor: color }]}>
      {icon ? <Ionicons name={icon} size={11} color={color} /> : null}
      <Text style={[styles.badgeText, { color }]}>{label}</Text>
    </View>
  );
}

/**
 * kcal · P · C · G · Fibra de un ingrediente, comida o día. Si hay rango (porción estimada)
 * muestra "mín–máx" y la etiqueta Estimación. La fibra desconocida se muestra como "s/d", nunca 0.
 */
export function NutritionLine({ values, min, max, estimated, fiberPartial, unavailable, size = 'sm' }) {
  useTheme();
  if (!values) return <Badge label="Dato no disponible" icon="help-circle-outline" />;
  const range = (k, unit = '') => (min && max && min[k] !== max[k] ? `${fmt(min[k])}–${fmt(max[k])}${unit}` : `${fmt(values[k])}${unit}`);
  const big = size === 'lg';
  return (
    <View style={styles.nutrition}>
      <Text style={[styles.nLine, big && styles.nLineBig]}>
        <Text style={[styles.kcal, big && styles.kcalBig]}>{range('kcal')} kcal</Text>
        {'  '}
        <Text style={{ color: colors.protein }}>P {range('protein', ' g')}</Text>
        {'  '}
        <Text style={{ color: colors.carbs }}>C {range('carbs', ' g')}</Text>
        {'  '}
        <Text style={{ color: colors.fat }}>G {range('fat', ' g')}</Text>
        {'  '}
        <Text style={{ color: colors.secondary }}>Fibra {values.fiber === null ? 's/d' : range('fiber', ' g')}</Text>
      </Text>
      {estimated || fiberPartial || unavailable ? (
        <View style={styles.badges}>
          {estimated ? <Badge label="Estimación" tone="warning" icon="pulse-outline" /> : null}
          {fiberPartial ? <Badge label="Fibra parcial" icon="information-circle-outline" /> : null}
          {unavailable ? <Badge label={`${unavailable} sin datos`} icon="help-circle-outline" /> : null}
        </View>
      ) : null}
    </View>
  );
}

/** Totales calculados por el servidor ({ values, min, max, estimated, fiberPartial, unavailable }). */
export const TotalsLine = ({ totals, size }) => (totals ? <NutritionLine {...totals} size={size} /> : null);

/* ------------------------------ Gráficos de macros ------------------------------ */

/** Barra apilada con la distribución de calorías por macronutriente (proteínas 4, carbohidratos 4, grasas 9 kcal/g). */
export function MacroDistribution({ split }) {
  useTheme();
  const parts = [
    { key: 'protein', label: 'Proteínas', color: colors.protein, pct: split?.protein ?? 0, kcal: split?.proteinKcal ?? 0 },
    { key: 'carbs', label: 'Carbohidratos', color: colors.carbs, pct: split?.carbs ?? 0, kcal: split?.carbsKcal ?? 0 },
    { key: 'fat', label: 'Grasas', color: colors.fat, pct: split?.fat ?? 0, kcal: split?.fatKcal ?? 0 },
  ];
  const empty = parts.every((p) => p.pct === 0);
  return (
    <View style={{ gap: spacing.sm }} accessibilityLabel="Distribución de calorías por macronutriente">
      <View style={[styles.stack, continuous]}>
        {empty ? <View style={[styles.stackPart, { flex: 1, backgroundColor: colors.fill }]} /> : null}
        {parts.filter((p) => p.pct > 0).map((p) => (
          <View key={p.key} style={[styles.stackPart, { flex: p.pct, backgroundColor: p.color }]} />
        ))}
      </View>
      <View style={styles.legend}>
        {parts.map((p) => (
          <View key={p.key} style={styles.legendItem}>
            <View style={[styles.dot, { backgroundColor: p.color }]} />
            <Text style={styles.legendText}>
              {p.label} <Text style={styles.legendStrong}>{p.pct}%</Text>
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Barras de progreso de cada objetivo (kcal, proteínas, carbohidratos, grasas y fibra) con lo planificado marcado. */
export function GoalBars({ values, goals, planned }) {
  useTheme();
  const rows = [
    { key: 'kcal', label: 'Calorías', unit: 'kcal', color: colors.kcal },
    { key: 'protein', label: 'Proteínas', unit: 'g', color: colors.protein },
    { key: 'carbs', label: 'Carbohidratos', unit: 'g', color: colors.carbs },
    { key: 'fat', label: 'Grasas', unit: 'g', color: colors.fat },
    { key: 'fiber', label: 'Fibra', unit: 'g', color: colors.secondary },
  ];
  return (
    <View style={{ gap: spacing.md }}>
      {rows.map((r) => {
        const goal = Number(goals?.[r.key] ?? 0);
        const value = values?.[r.key];
        const plan = planned?.[r.key];
        const pct = goal > 0 && value !== null ? Math.min(value / goal, 1.15) : 0;
        const planPct = goal > 0 && plan !== null && plan !== undefined ? Math.min(plan / goal, 1.15) : null;
        return (
          <View key={r.key} style={{ gap: 4 }}>
            <View style={styles.goalHead}>
              <Text style={[styles.goalLabel, { color: r.color }]}>{r.label}</Text>
              <Text style={styles.goalValue}>
                {value === null || value === undefined ? 's/d' : fmt(value)}
                <Text style={styles.goalOf}>
                  {' '}
                  / {fmt(goal)} {r.unit}
                </Text>
              </Text>
            </View>
            <View style={styles.track}>
              <View style={[styles.fillBar, { width: `${(pct / 1.15) * 100}%`, backgroundColor: r.color }]} />
              {planPct !== null ? <View style={[styles.planMark, { left: `${(planPct / 1.15) * 100}%` }]} /> : null}
              <View style={[styles.goalMark, { left: `${(1 / 1.15) * 100}%` }]} />
            </View>
          </View>
        );
      })}
      <Text style={styles.hint}>La línea gris es el objetivo; la marca clara, lo planificado para el día.</Text>
    </View>
  );
}

/* ------------------------------------ Controles ------------------------------------ */

/** Tilde grande y fácil de tocar. */
export function CheckCircle({ done, onPress, label, size = 30, disabled }) {
  useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={10}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: done, disabled }}
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.check,
        { width: size, height: size, borderRadius: size / 2 },
        done && { backgroundColor: colors.primary, borderColor: colors.primary },
        pressed && { transform: [{ scale: 0.9 }] },
        disabled && { opacity: 0.4 },
      ]}
    >
      {done ? <Ionicons name="checkmark" size={size * 0.62} color={colors.onPrimary} /> : null}
    </Pressable>
  );
}

/** Escala de 1 a 5 (energía, hambre, rendimiento, recuperación). */
export function ScalePicker({ label, value, onChange, low = 'Baja', high = 'Alta', max = 5 }) {
  useTheme();
  return (
    <View style={{ gap: 6 }}>
      <View style={styles.goalHead}>
        <Text style={styles.scaleLabel}>{label}</Text>
        <Text style={styles.hint}>
          {low} · {high}
        </Text>
      </View>
      <View style={styles.scaleRow}>
        {Array.from({ length: max }, (_, i) => i + 1).map((n) => {
          const selected = value === n;
          return (
            <Pressable
              key={n}
              onPress={() => onChange(selected ? null : n)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={`${label}: ${n}`}
              style={({ pressed }) => [styles.scaleBtn, continuous, selected && styles.scaleSelected, pressed && { opacity: 0.7 }]}
            >
              <Text style={[styles.scaleText, selected && { color: colors.onPrimary }]}>{n}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Calendario semanal: siete días con su avance y el seleccionado resaltado. */
export function WeekStrip({ days, selected, onSelect, onPrev, onNext, todayIso }) {
  useTheme();
  return (
    <View style={[styles.week, continuous]}>
      <Pressable onPress={onPrev} hitSlop={8} accessibilityLabel="Semana anterior" style={styles.weekArrow}>
        <Ionicons name="chevron-back" size={20} color={colors.primary} />
      </Pressable>
      {days.map((d, i) => {
        const isSel = d.date === selected;
        const ratio = d.mealsPlanned ? d.mealsDone / d.mealsPlanned : 0;
        return (
          <Pressable
            key={d.date}
            onPress={() => onSelect(d.date)}
            accessibilityRole="button"
            accessibilityState={{ selected: isSel }}
            accessibilityLabel={`${d.date}: ${d.mealsDone} de ${d.mealsPlanned} comidas`}
            style={[styles.weekDay, isSel && styles.weekDaySel]}
          >
            <Text style={[styles.weekDow, isSel && { color: colors.onPrimary }]}>{DOW_SHORT[i]}</Text>
            <Text style={[styles.weekNum, isSel && { color: colors.onPrimary }, d.date === todayIso && !isSel && { color: colors.primary }]}>
              {Number(d.date.slice(8))}
            </Text>
            <View style={[styles.weekBar, { backgroundColor: isSel ? 'rgba(0,0,0,0.18)' : colors.fill }]}>
              <View style={[styles.weekBarFill, { width: `${ratio * 100}%`, backgroundColor: isSel ? colors.onPrimary : colors.primary }]} />
            </View>
            {d.special ? <View style={[styles.specialDot, isSel && { backgroundColor: colors.onPrimary }]} /> : null}
          </Pressable>
        );
      })}
      <Pressable onPress={onNext} hitSlop={8} accessibilityLabel="Semana siguiente" style={styles.weekArrow}>
        <Ionicons name="chevron-forward" size={20} color={colors.primary} />
      </Pressable>
    </View>
  );
}

/* ------------------------------------ Gráficos ------------------------------------ */

/**
 * Línea simple para series con huecos (peso, cintura, sueño). Opcionalmente una segunda línea
 * de tendencia. Sin dependencias: react-native-svg ya está en el proyecto.
 */
export function LineChart({ points, trend, height = 150, unit = '', color = colors.primary }) {
  useTheme();
  const [width, setWidth] = useState(0);
  const valid = points.filter((p) => p.value !== null && p.value !== undefined);
  if (valid.length === 0) return <Text style={styles.hint}>Todavía no hay datos para graficar.</Text>;
  const all = [...valid.map((p) => Number(p.value)), ...(trend ?? []).filter((p) => p.value !== null).map((p) => Number(p.value))];
  let lo = Math.min(...all);
  let hi = Math.max(...all);
  if (hi - lo < 1) {
    lo -= 0.5;
    hi += 0.5;
  }
  const pad = { l: 8, r: 44, t: 10, b: 18 };
  const n = Math.max(points.length - 1, 1);
  const x = (i) => pad.l + (i / n) * Math.max(width - pad.l - pad.r, 1);
  const y = (v) => pad.t + (1 - (v - lo) / (hi - lo)) * (height - pad.t - pad.b);
  const line = (series) =>
    series
      .map((p, i) => (p.value === null || p.value === undefined ? null : `${x(i)},${y(Number(p.value))}`))
      .filter(Boolean)
      .join(' ');
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height }}>
      {width > 0 ? (
        <Svg width={width} height={height}>
          {[hi, (hi + lo) / 2, lo].map((v) => (
            <Line key={v} x1={pad.l} x2={width - pad.r} y1={y(v)} y2={y(v)} stroke={colors.border} strokeWidth={0.6} strokeDasharray="3 4" />
          ))}
          {[hi, lo].map((v) => (
            <SvgText key={`t${v}`} x={width - pad.r + 6} y={y(v) + 4} fill={colors.muted} fontSize="11">
              {`${fmt(v)}${unit}`}
            </SvgText>
          ))}
          {trend ? <Polyline points={line(trend)} fill="none" stroke={colors.muted} strokeWidth={2} strokeDasharray="5 4" /> : null}
          <Polyline points={line(points)} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
          {points.map((p, i) =>
            p.value === null || p.value === undefined ? null : <Circle key={i} cx={x(i)} cy={y(Number(p.value))} r={3} fill={color} />,
          )}
        </Svg>
      ) : null}
    </View>
  );
}

/** Barras verticales (km por día o por semana, sesiones…). */
export function Bars({ items, height = 110, color = colors.secondary, unit = '' }) {
  useTheme();
  const max = Math.max(...items.map((i) => Number(i.value) || 0), 1);
  return (
    <View>
      <View style={[styles.bars, { height }]}>
        {items.map((it) => (
          <View key={it.key} style={styles.barCol}>
            {it.value ? <Text style={styles.barValue}>{fmt(it.value)}</Text> : null}
            <View style={[styles.bar, { height: Math.max(((Number(it.value) || 0) / max) * (height - 18), it.value ? 4 : 2), backgroundColor: it.value ? color : colors.fill }]} />
          </View>
        ))}
      </View>
      <View style={styles.barLabels}>
        {items.map((it) => (
          <Text key={it.key} style={styles.barLabel} numberOfLines={1}>
            {it.label}
          </Text>
        ))}
      </View>
      {unit ? <Text style={styles.hint}>{unit}</Text> : null}
    </View>
  );
}

const styles = createStyles(() => StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', gap: 3, borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 7, paddingVertical: 1 },
  badgeText: { fontSize: 11, fontWeight: '600' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  nutrition: { gap: 4 },
  nLine: { ...numeric, color: colors.muted, fontSize: font.sm, lineHeight: 19 },
  nLineBig: { fontSize: font.md, lineHeight: 22 },
  kcal: { color: colors.text, fontWeight: '600' },
  kcalBig: { fontSize: font.body, fontWeight: '700' },
  stack: { flexDirection: 'row', height: 14, borderRadius: 7, overflow: 'hidden', gap: 2 },
  stackPart: { height: '100%' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  legendText: { color: colors.muted, fontSize: font.sm },
  legendStrong: { ...numeric, color: colors.text, fontWeight: '700' },
  goalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  goalLabel: { fontSize: font.sm, fontWeight: '600' },
  goalValue: { ...numeric, color: colors.text, fontSize: font.sm, fontWeight: '600' },
  goalOf: { color: colors.muted, fontWeight: '400' },
  track: { height: 10, borderRadius: 5, backgroundColor: colors.fill, overflow: 'visible', justifyContent: 'center' },
  fillBar: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 5 },
  goalMark: { position: 'absolute', width: 2, top: -3, bottom: -3, backgroundColor: colors.muted, borderRadius: 1 },
  planMark: { position: 'absolute', width: 3, top: 1, bottom: 1, backgroundColor: colors.text, opacity: 0.35, borderRadius: 1 },
  hint: { color: colors.muted, fontSize: font.xs },
  check: { borderWidth: 2, borderColor: colors.chevron, alignItems: 'center', justifyContent: 'center' },
  scaleLabel: { color: colors.text, fontSize: font.md, fontWeight: '600' },
  scaleRow: { flexDirection: 'row', gap: spacing.sm },
  scaleBtn: { flex: 1, minHeight: 44, borderRadius: radius.md, backgroundColor: colors.fill, alignItems: 'center', justifyContent: 'center' },
  scaleSelected: { backgroundColor: colors.primary },
  scaleText: { ...numeric, color: colors.text, fontSize: font.body, fontWeight: '600' },
  week: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: radius.lg, paddingVertical: spacing.sm, paddingHorizontal: 2 },
  weekArrow: { width: 30, alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch' },
  weekDay: { flex: 1, alignItems: 'center', gap: 3, paddingVertical: 6, borderRadius: radius.md },
  weekDaySel: { backgroundColor: colors.primary },
  weekDow: { color: colors.muted, fontSize: font.xs, fontWeight: '600' },
  weekNum: { ...numeric, color: colors.text, fontSize: font.body, fontWeight: '700' },
  weekBar: { width: '62%', height: 4, borderRadius: 2, overflow: 'hidden' },
  weekBarFill: { height: '100%', borderRadius: 2 },
  specialDot: { position: 'absolute', top: 4, right: 6, width: 6, height: 6, borderRadius: 3, backgroundColor: colors.warning },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  barCol: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 2 },
  bar: { width: '70%', maxWidth: 26, borderRadius: 5 },
  barValue: { ...numeric, color: colors.muted, fontSize: 10, fontWeight: '600' },
  barLabels: { flexDirection: 'row', gap: 4, marginTop: 4 },
  barLabel: { flex: 1, textAlign: 'center', color: colors.muted, fontSize: 10 },
}));
