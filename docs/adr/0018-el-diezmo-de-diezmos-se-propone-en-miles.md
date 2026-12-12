# El diezmo de diezmos se propone en miles y no se acumula

La app propone el 10 % de los diezmos que toma la conciliación, **truncado a miles**: para $12.345.678, propone $1.234.000. Cuenta los diezmos en todas las cuentas, con los anónimos y menos las anulaciones. Es la misma cifra de diezmos del resumen de la quincena. Al cerrar se calcula sobre los mismos movimientos que toma el cierre. La propuesta va en la primera línea del reparto, y el tesorero la puede cambiar, dejar en cero o quitar. Sigue lo que se va contando hasta que el reparto se guarda por primera vez; después, el tesorero vuelve a ella con «Usar».

- **Lo que no se traslada no queda pendiente.** La conciliación siguiente solo mira sus propios diezmos.
- **Anular un diezmo ya conciliado resta de los diezmos de la conciliación que toma la anulación.** Si no, anular un diezmo y registrarlo de nuevo trasladaría su 10 % dos veces. Si se anuló más de lo que entró, la propuesta es cero.
- **Cada reparto tiene como máximo una línea del Diezmo de diezmos.** Con dos, el fondo recibiría el doble. Se revisa al guardar y otra vez al cerrar, por si un reparto se guardó con dos antes de esta regla. También se rechaza si una de las dos está en cero.

## Considered Options

- **Revisar las dos líneas solo al guardar:** una conciliación abierta que ya tuviera dos trasladaría el doble.
- **Contar solo las líneas con plata,** o **limitar por fondo de destino** y no por rubro. La regla es una línea del rubro fijo por reparto.

## En la pantalla

«Usar» deja la propuesta en una sola cuenta, la de la primera parte de la línea. La línea dice cómo se calculó la propuesta.

Aplica a: `src/domain/tithe-of-tithes.ts`, `src/domain/distribution.ts`, `src/domain/fortnight-summary.ts` y `src/server/treasury`.
