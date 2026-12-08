# Versión original en Flet (rama `rama-fitnes`)

Esta carpeta conserva la última versión de la app en Python/Flet que estaba en la rama
`rama-fitnes` (micronutrientes, alimentos argentinos y presets), unida a `main` para que no
quede ninguna rama sin integrar.

La app vigente es la de `mobile/` + `backend/`. Lo de esta carpeta no se despliega: queda como
referencia histórica. No se incluyeron `.env.local` (claves de FatSecret) ni la configuración del IDE.

Para correrla: `cd legacy/flet && pip install -r requirements.txt && python main.py`
(con las variables de FatSecret en el entorno).
