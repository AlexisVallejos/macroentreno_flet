import fs from 'node:fs/promises';

/** Todas las migraciones aditivas, en orden. Se pueden correr varias veces. */
export async function runMigrations(conn) {
  await migrateCoaching(conn);
  await migrateFoodSources(conn);
  await migrateRoutines(conn);
}

/**
 * Rutina semanal (002-routines.sql) y los alimentos de referencia que usa su plan base.
 * Los alimentos se agregan al catálogo global solo si todavía no hay uno con ese nombre:
 * no se pisa nada que un entrenador haya editado.
 */
export async function migrateRoutines(conn) {
  const sql = await fs.readFile(new URL('../../database/migrations/002-routines.sql', import.meta.url), 'utf8');
  for (const statement of sql.split(';').map((s) => s.trim()).filter(Boolean)) await conn.query(statement);
  const foods = JSON.parse(await fs.readFile(new URL('../../database/seeds/routine-foods.json', import.meta.url), 'utf8'));
  const [existing] = await conn.query('SELECT name FROM foods WHERE owner_id IS NULL AND name IN (?)', [foods.map((f) => f.name)]);
  const have = new Set(existing.map((r) => r.name));
  const missing = foods.filter((f) => !have.has(f.name));
  if (missing.length) {
    await conn.query(
      'INSERT INTO foods (owner_id, name, category, portion_grams, portion_description, kcal, protein, carbs, fat, fiber) VALUES ?',
      [missing.map((f) => [null, f.name, 'Rutina', 100, `por 100 g · ${f.source}`.slice(0, 120), f.kcal, f.protein, f.carbs, f.fat, f.fiber ?? null])],
    );
  }
}

/** Código de barras y nuevas fuentes externas de alimentos (Open Food Facts, USDA). */
async function migrateFoodSources(conn) {
  const [barcode] = await conn.query("SHOW COLUMNS FROM foods LIKE 'barcode'");
  if (!barcode.length) {
    await conn.query('ALTER TABLE foods ADD COLUMN barcode VARCHAR(32) NULL AFTER vitamin_d, ADD KEY idx_foods_barcode (barcode)');
  }
  const [[source]] = await conn.query("SHOW COLUMNS FROM foods LIKE 'external_source'");
  if (!source.Type.includes('usda')) {
    await conn.query("ALTER TABLE foods MODIFY external_source ENUM('fatsecret','openfoodfacts','usda') NULL");
  }
}

/** Migración aditiva: conserva usuarios, comidas y sesiones existentes. */
export async function migrateCoaching(conn) {
  await conn.query("SET time_zone = '-03:00'");
  const sql = await fs.readFile(new URL('../../database/migrations/001-coaching.sql', import.meta.url), 'utf8');
  for (const statement of sql.split(';').map((s) => s.trim()).filter(Boolean)) await conn.query(statement);
  const [columns] = await conn.query("SHOW COLUMNS FROM workouts LIKE 'status'");
  if (!columns.length) {
    await conn.query("ALTER TABLE workouts ADD COLUMN status ENUM('planned','completed') NOT NULL DEFAULT 'completed'");
    await conn.query("UPDATE workouts SET status = 'planned' WHERE created_by <> user_id");
  }
  // No inventamos fechas de altas de clientes anteriores a esta migración.
  await conn.query(`INSERT INTO coach_assignments (athlete_id, coach_id, is_baseline)
    SELECT u.id, u.coach_id, 1 FROM users u
    WHERE u.role = 'athlete' AND u.coach_id IS NOT NULL AND NOT EXISTS
      (SELECT 1 FROM coach_assignments a WHERE a.athlete_id = u.id AND a.ended_at IS NULL)`);
}
