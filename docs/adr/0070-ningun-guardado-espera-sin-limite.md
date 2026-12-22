# Ningún guardado espera sin límite

Un guardado se quedó en «Guardando…» sin avisar, con el movimiento ya en el libro ([issue 338](https://github.com/EliabLM/alfoli-app/issues/338)). Se puede repetir de dos maneras: la respuesta no llega nunca, o llega y la página que trae no termina de llegar. En las dos, React sigue dentro de la transición que abrió Next, y lo que espera con `useActionState` o `useTransition` no se entera de nada.

## La espera no depende de React ni de Next

- **Los formularios usan `useFormAction`,** y los diálogos que llaman a la acción a mano, `useWaiting`. Guardan la respuesta y el «Guardando…» en estado normal, fuera de toda transición, así que el botón vuelve aunque Next siga esperando la página. Un segundo envío mientras hay uno en curso no hace nada.
- **Lo que la acción lanza se vuelve a lanzar al dibujar,** dentro de una transición: así Next atiende la redirección de una sesión terminada o del aviso de privacidad.
- **`useActionState` queda solo en la invitación, antes de hidratar** ([0007](0007-un-formulario-rechazado-conserva-lo-escrito.md)), y `useTransition`, en el botón de reintentar una carga. `src/app/waiting-forms.test.ts` lo revisa.

Entrar y cerrar sesión no guardan nada y no siguen esta regla.

## Tres límites

| Límite | Qué corta |
| --- | --- |
| 15 s | La petición de una server action que no ha entregado su resultado. |
| 20 s | La espera de la respuesta, contada desde que se envía. |
| 5 s | La espera de la página, en ministerios, rubros y al abrir o cerrar la conciliación, que la necesitan para mostrar lo guardado. |

- **La petición se corta de verdad** (`limitActions`, puesto en `src/instrumentation-client.ts`). Next manda las server actions de una en una: sin cortarla, las siguientes esperarían detrás. Si el resultado ya llegó y solo falta la página, no se corta.
- **El segundo límite cuenta también la espera en esa fila,** por si lo que no termina es una petición anterior.
- **Vencer no es fallar.** La respuesta vencida va marcada con `offline` y `expired`, conserva lo escrito y dice que el cambio pudo quedar guardado. Con el flag `offline-mode`, el formulario del ingreso del Libro no muestra ese aviso: pasa el envío a Sin enviar con el mismo identificador ([0094](0094-lo-sin-enviar-vive-junto-a-la-copia-y-se-envia-uno-por-uno.md)), y si el primero sí había llegado, el reintento devuelve lo guardado.
- **Una respuesta que llega después del límite no toca el formulario,** que puede estar ya en otra cosa. En los que registran plata, si fue aceptada, la pantalla vuelve a pedir los datos, y el identificador de envío se conserva ([0061](0061-repetir-un-envio-no-registra-dos-veces.md)).

## Queda registro de lo que no terminó bien

No se sabe cuál de las dos maneras ocurrió. Para saberlo si se repite, cada formulario anota el guardado que falló, venció, o cuya página no se mostró:

- **Solo cuatro datos:** la hora, qué formulario, cuánto tardó y cómo terminó (`failed`, `expired` o `unshown`). Sin nombres, montos, conceptos, correos ni identificadores de personas o de iglesias.
- **Se guarda en el equipo y se envía después,** con el siguiente guardado que conteste, al abrir la app o al volver la conexión. No detiene el formulario. Se conservan los 20 más recientes.
- **`/api/save-reports` pide sesión y acepta solo esos campos con valores conocidos,** hasta 4 KB por envío y 6 envíos cada 10 minutos por persona. La cuenta vive en memoria y empieza de cero con cada despliegue. Un registro de un formulario que la app ya no tiene se descarta solo, sin frenar los demás del mismo envío.
- **Se lee en la salida del contenedor de la app,** una línea por guardado, buscando `save_report`. No va a la base de datos ni a la bitácora, que es de lo que cambia en el libro.

`expired` quiere decir que la respuesta no llegó a tiempo; `failed`, que la petición se cayó o el servidor falló; `unshown`, que la respuesta llegó y la página no.

Aplica a: `src/app/(app)/use-form-action.ts`, `use-send-once.ts`, `use-waiting.ts`, `answer-limit.ts`, `limited-fetch.ts`, `page-arrival.ts`, `page-shown.tsx` y `save-reports.ts` de la misma carpeta, `src/instrumentation-client.ts`, `src/domain/save-report.ts`, `src/server/save-reports.ts`, `src/app/api/save-reports` y todo formulario de `src/app`.
