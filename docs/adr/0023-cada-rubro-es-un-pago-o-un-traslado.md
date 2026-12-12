# Cada rubro es un pago o un traslado

Un rubro de pago crea gastos y uno de traslado lleva plata del General a su fondo de destino. Un gasto solo usa rubros de pago. Un rubro con movimientos no cambia de tipo, porque sus movimientos pasarían a decir otra cosa. Un rubro fijo se renombra, pero nunca cambia de tipo.

**Todo fondo nuevo nace con su rubro de traslado,** con el mismo nombre. Si ese nombre ya está ocupado, el rubro se llama «Nombre (traslado)», o «Nombre (traslado 2)» si ese también lo está. Así el nombre de un rubro nunca impide crear un fondo. La migración que creó los rubros fijos usó la misma salida.

**El orden del catálogo** es Diezmo de diezmos, Nómina, los demás por nombre y Otros gastos. Los desactivados van al final. El primer reparto de una iglesia sale en ese mismo orden.

## Considered Options

- **Cambiar o renombrar el rubro que ya tiene ese nombre:** tocaría algo que escribió el tesorero.
- **Ordenar todo el catálogo por nombre:** no seguiría el orden del reparto.

Aplica a: `src/domain/line-items.ts`, `src/domain/funds.ts`, `src/domain/distribution.ts` y `src/server/treasury`.
