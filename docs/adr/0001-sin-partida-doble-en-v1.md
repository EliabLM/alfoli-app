# Sin partida doble en v1

La webapp de contabilidad para iglesias registra en v1 solo ingresos, gastos y traslados, con saldo por fondo, sin partida doble ni estados financieros NIIF. El usuario es un tesorero voluntario sin formación contable y los dolores que mueven el producto (libro a mano, conteo sin control, fondos mezclados, presupuesto por ministerio) no piden estados financieros; la partida doble exige un plan de cuentas y una capacitación que ese voluntario no está dispuesto a asumir. Los activos fijos, las deudas y la declaración anual de ingresos y patrimonio los prepara un contador con la exportación a Excel/CSV, cuyo formato debe validar un contador antes de vender el producto como «contable».

## Considered Options

- **Partida doble desde v1:** cumple con NIIF y con el Código de Comercio, pero exige plan de cuentas, comprobantes y capacitación del tesorero. Se descartó por el costo de adopción.
- **Libro de tres columnas digital (elegida):** replica lo que el tesorero ya hace. El riesgo es que el formato de exportación no sirva para la declaración anual; se mitiga validándolo con un contador antes de ofrecerlo.

Aplica a: `src/domain`, `src/server/treasury` y `prisma/schema.prisma`.
