# Cada rubro es un pago o un traslado

Un rubro de pago crea gastos y uno de traslado lleva plata del General a su fondo de destino. Un gasto solo usa rubros de pago. Un rubro fijo se renombra, pero no cambia de tipo.

**Un rubro con movimientos no cambia de tipo,** porque sus movimientos pasarían a decir otra cosa. Hoy solo se cumple en los de pago. Uno de traslado que ya movió plata todavía se deja cambiar a pago, porque el cierre guarda el traslado sin su rubro y la app cree que no tiene movimientos (#270).

**Un fondo que crea el tesorero nace con su rubro de traslado,** con el mismo nombre. Si ese nombre ya está ocupado, el rubro se llama «Nombre (traslado)», «Nombre (traslado 2)» si ese también lo está, y así. De ese modo, que un rubro ya tenga el nombre no impide crear el fondo. La migración que creó los rubros fijos usó la misma salida.

**El orden del catálogo** es Diezmo de diezmos, Nómina, los demás por nombre y Otros gastos. Los desactivados van al final. El primer reparto de una iglesia sale en ese mismo orden, solo con los activos y sin Otros gastos.

## Considered Options

- **Cambiar o renombrar el rubro que ya tiene ese nombre:** tocaría algo que escribió el tesorero.
- **Ordenar todo el catálogo por nombre:** no seguiría el orden del reparto.

Aplica a: `src/domain/line-items.ts`, `src/domain/funds.ts`, `src/domain/distribution.ts` y `src/server/treasury`.
