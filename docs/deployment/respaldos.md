
# Respaldos de Alfolí

Alfolí tiene dos copias independientes de la base de producción, ambas cifradas con age antes de salir del VPS. El bot Ops las opera; las claves y los datos de acceso solo viven en el VPS (`/etc/alfoli-backup/`, root, 700), nunca en el repo.

| Copia | Cuándo | Dónde | Cuánto se conserva |
|---|---|---|---|
| Diaria | todos los días, 3:00 a. m. (hora de Colombia) | bucket privado de OCI (`alfoli-respaldos`) | 30 diarias y 12 mensuales |
| Semanal | domingos, 4:00 a. m. | bucket privado de Cloudflare R2, jurisdicción UE (`alfoli-respaldos-eu`, carpeta `weekly/`) | 8 semanas |

- **Contenido:** un volcado completo de la base (`pg_dump`) y los roles, en un `.tar.age`. Se descifra con la clave privada del dueño del proyecto, que se guarda fuera del VPS.
- **Borrado de las viejas:** lo hace el propio script al terminar cada copia semanal (borra todo lo que pase de las 8 más nuevas). No hay regla de ciclo de vida en R2.
- **Restauración de prueba mensual:** el día 2 de cada mes, 5:00 a. m., un timer baja la última copia semanal, la descifra con una clave de prueba y la restaura en una base aparte de un cluster de pruebas; compara migraciones, tablas y filas con producción. Si falla, avisa por Telegram. El resultado queda en el registro del VPS (`/var/lib/alfoli-backup/restauraciones.log`).
- **Vigilancia diaria:** el chequeo diario corre `alfoli-backup-status` (copia diaria de hoy) y `alfoli-backup-weekly-status` (la semanal de hace 8 días o menos); si falta una, avisa.
- **Restaurar sobre producción** es irreversible: solo con el visto bueno del dueño del proyecto.
- **Primera restauración:** 26-dic-2026, copia `alfoli-2026-W52`: 58/58 migraciones, 26 tablas, 4.266 filas iguales a producción.
