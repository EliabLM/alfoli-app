# Cada rubro es un pago o un traslado

Un rubro de pago crea gastos y uno de traslado lleva plata del General a su fondo de destino. Un gasto solo usa rubros de pago. Un rubro fijo se renombra, pero no cambia de tipo.

**Un rubro con movimientos no cambia de tipo,** porque sus movimientos pasarían a decir otra cosa. Un traslado no guarda su rubro ([0017](0017-el-reparto-sale-del-anterior.md)), así que sus movimientos se cuentan por la línea del reparto que los creó.

**Un fondo que crea el tesorero nace con su rubro de traslado,** con el mismo nombre. Si ese nombre ya está ocupado, el rubro se llama «Nombre (traslado)», «Nombre (traslado 2)» si ese también lo está, y así. De ese modo, que un rubro ya tenga el nombre no impide crear el fondo. La migración que creó los rubros fijos usó la misma salida.

**El formulario del rubro** no envía los campos bloqueados, y lo que no llega se queda como estaba. Un tipo enviado que no sea traslado se toma como pago.

**El orden del catálogo** es Diezmo de diezmos, Nómina, los demás por nombre y Otros gastos. Los desactivados van al final. El primer reparto de una iglesia sale en ese mismo orden, solo con los activos y sin Otros gastos.

## Considered Options

- **Cambiar o renombrar el rubro que ya tiene ese nombre:** tocaría algo que escribió el tesorero.
- **Ordenar todo el catálogo por nombre:** no seguiría el orden del reparto.

Aplica a: `src/domain/line-items.ts`, `src/domain/funds.ts`, `src/domain/distribution.ts`, `src/server/treasury` y `src/app/(app)/rubros`.
