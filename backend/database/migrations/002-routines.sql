-- Rutina semanal del atleta: plan de comidas con ingredientes, horarios, bicicleta,
-- lectura, hábitos, recordatorios y seguimiento físico. Migración aditiva.

-- Una rutina activa por atleta (las anteriores quedan archivadas: no se pierde el historial).
CREATE TABLE IF NOT EXISTS routines (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  title VARCHAR(120) NOT NULL,
  start_date DATE NOT NULL,
  profile JSON NOT NULL,        -- edad, altura, peso inicial y de referencia, objetivo, trabajo, transporte
  schedule JSON NOT NULL,       -- horarios habituales [{key, time, end?, label, kind}]
  activities JSON NOT NULL,     -- plan de bicicleta por día de la semana
  readings JSON NOT NULL,       -- lectura bíblica por día de la semana
  reminders JSON NOT NULL,      -- recordatorios [{key, label, time, days, enabled}]
  settings JSON NOT NULL,       -- metas de agua, sueño y fibra, traslado, fuerza, notificaciones
  special_days JSON NOT NULL,   -- días especiales [{date, label, note, skip}]
  archived_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_routines_user (user_id, archived_at),  -- la rutina activa del atleta
  CONSTRAINT fk_routines_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Comida planificada de un día de la semana (1 = lunes … 7 = domingo).
CREATE TABLE IF NOT EXISTS routine_meals (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  routine_id INT UNSIGNED NOT NULL,
  day_of_week TINYINT UNSIGNED NOT NULL,
  slot ENUM('desayuno','colacion','almuerzo','merienda','cena') NOT NULL,
  title VARCHAR(150) NOT NULL,
  source ENUM('casero','vianda') NOT NULL DEFAULT 'casero', -- vianda = no se puede pesar (rangos estimados)
  notes VARCHAR(500) NULL,
  options JSON NULL,            -- alternativas [{key, label}] (ej. "Pechuga con risotto" o "Carne con papas")
  UNIQUE KEY uq_routine_meal (routine_id, day_of_week, slot),
  CONSTRAINT fk_rmeals_routine FOREIGN KEY (routine_id) REFERENCES routines (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Ingrediente: alimento del catálogo + gramos. Con grams_min/grams_max es una porción estimada.
CREATE TABLE IF NOT EXISTS routine_meal_items (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  meal_id INT UNSIGNED NOT NULL,
  food_id INT UNSIGNED NULL,
  name VARCHAR(150) NOT NULL,
  grams DECIMAL(7,2) NOT NULL,
  grams_min DECIMAL(7,2) NULL,
  grams_max DECIMAL(7,2) NULL,
  option_key VARCHAR(20) NULL,  -- NULL = va en todas las alternativas
  estimated TINYINT(1) NOT NULL DEFAULT 0,
  note VARCHAR(255) NULL,
  position TINYINT UNSIGNED NOT NULL DEFAULT 1,
  KEY idx_ritems_meal (meal_id, position),
  KEY idx_ritems_food (food_id),
  CONSTRAINT fk_ritems_meal FOREIGN KEY (meal_id) REFERENCES routine_meals (id) ON DELETE CASCADE,
  CONSTRAINT fk_ritems_food FOREIGN KEY (food_id) REFERENCES foods (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tildes del día: comidas registradas, lectura, hábitos del horario. `data` guarda una copia
-- de lo registrado (si después cambia el plan, el historial no cambia).
CREATE TABLE IF NOT EXISTS routine_checks (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  check_date DATE NOT NULL,
  ref_key VARCHAR(40) NOT NULL,
  data JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_routine_check (user_id, check_date, ref_key),
  CONSTRAINT fk_rchecks_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS bike_rides (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  ride_date DATE NOT NULL,
  kind ENUM('salida','traslado') NOT NULL DEFAULT 'salida',
  km DECIMAL(5,2) NOT NULL,
  minutes SMALLINT UNSIGNED NULL,
  rpe TINYINT UNSIGNED NULL,       -- esfuerzo percibido 1-10
  recovery TINYINT UNSIGNED NULL,  -- cómo se recuperó 1-5
  notes VARCHAR(500) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_rides_user_date (user_id, ride_date),
  CONSTRAINT fk_rides_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS daily_habits (
  user_id INT UNSIGNED NOT NULL,
  habit_date DATE NOT NULL,
  water_ml SMALLINT UNSIGNED NULL,
  sleep_hours DECIMAL(3,1) NULL,
  energy TINYINT UNSIGNED NULL,       -- 1-5
  hunger TINYINT UNSIGNED NULL,       -- 1-5
  performance TINYINT UNSIGNED NULL,  -- 1-5
  notes VARCHAR(500) NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, habit_date),
  CONSTRAINT fk_habits_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS body_measurements (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  measured_on DATE NOT NULL,
  weight_kg DECIMAL(5,2) NULL,
  waist_cm DECIMAL(5,1) NULL,
  notes VARCHAR(500) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_measurements_user_date (user_id, measured_on),
  CONSTRAINT fk_measurements_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Fotos privadas: solo las ve su dueño (ni el entrenador ni el administrador).
CREATE TABLE IF NOT EXISTS progress_photos (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  taken_on DATE NOT NULL,
  mime VARCHAR(30) NOT NULL,
  image MEDIUMBLOB NOT NULL,
  note VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_photos_user_date (user_id, taken_on),
  CONSTRAINT fk_photos_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
