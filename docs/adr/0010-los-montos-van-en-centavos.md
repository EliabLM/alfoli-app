# Los montos van en centavos enteros

El dominio cuenta la plata en centavos, con `bigint`, y nunca con números de punto flotante. La base guarda `Decimal(14,2)`, que entra y sale del dominio como texto.

El tesorero escribe pesos enteros, con separador de miles o sin él. Un movimiento nunca es de cero. Otros montos sí pueden serlo, como la plata real de una cuenta o una parte del reparto, y quien los lee lo pide con `allowZero`. El tope es lo que cabe en la columna: 999.999.999.999 pesos.

Las pantallas muestran la plata en pesos enteros y, si es negativa, con el signo menos (−$80.000). Los centavos se truncan, porque la pantalla solo recibe pesos enteros pero la columna puede traer centavos.

El total corto de la Tendencia del Inicio («$1,5 M», «$500 mil») es la excepción: se redondea para que quepan seis en un celular. Es solo para leerlo, y ninguna cuenta sale de él.

Aplica a: `src/domain/money.ts`, y a todo el dominio y las pantallas que muestran plata.
