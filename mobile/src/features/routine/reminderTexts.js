const BODIES = {
  desayuno: 'Hora del desayuno. Registralo en Rutina con los gramos de la balanza.',
  lectura: 'Tu lectura bíblica de hoy: 10 a 15 minutos.',
  almuerzo: 'Almuerzo: registrá la vianda con una foto o el tamaño de la porción.',
  merienda: 'Hora de la merienda.',
  cena: 'Hora de la cena. Registrala con los gramos reales.',
  revision: 'Revisión semanal: mirá cómo te fue y ajustá el plan si hace falta.',
};

export const reminderBody = (key) => BODIES[key] ?? 'Recordatorio de tu rutina.';
