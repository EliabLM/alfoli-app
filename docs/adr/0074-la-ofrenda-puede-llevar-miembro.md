# La ofrenda puede llevar miembro

Hasta ahora la ofrenda nunca llevaba miembro: era la plata sin identificar, y la base de datos rechazaba una ofrenda con miembro. Ahora puede llevarlo si el tesorero lo indica, porque hay quien da una ofrenda con su nombre (en transferencia o en efectivo) y la iglesia quiere ver en el **Historial del miembro** todo lo que ha dado, no solo sus diezmos. Lo normal sigue siendo la ofrenda sin miembro, que no se marca como anónima: esa marca es solo del **Diezmo anónimo**.

## Consecuencias

- Tener miembro ya no dice que un ingreso sea diezmo: eso lo dice su **Clase del ingreso**. Los diezmos de un miembro, el diezmo de diezmos y el resumen de la quincena filtran por la clase.
- La regla de la base cambia ([0037](0037-la-base-de-datos-respalda-las-reglas.md)): un diezmo lleva miembro o es anónimo; una ofrenda puede llevar miembro, pero nunca es anónima. La anulación copia el miembro de lo que anula.
- En el acta, las ofrendas con miembro muestran su nombre. Las cifras no cambian ([0013](0013-las-cifras-de-un-acta-cerrada-no-cambian.md)).

## Considered Options

- **Ofrenda siempre sin miembro (lo de antes):** mantiene la regla «miembro ⇒ diezmo», pero deja fuera de la trazabilidad del miembro la plata que dio con su nombre.
- **Registrar esas ofrendas como diezmos:** inflaría los diezmos y el diezmo de diezmos.
- **Ofrenda con miembro opcional (elegida).**

Aplica a: `src/domain/ledger.ts`, `src/domain/members.ts`, `src/domain/minutes.ts`, `src/server/treasury`, `prisma/schema.prisma`, `src/app/(app)/libro` y `src/app/(app)/miembros`.
