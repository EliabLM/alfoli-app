# Reaccionar a una respuesta del servidor, sin apagar la regla

Muchos formularios hacen algo cuando el servidor contesta: avisan a quien los usa, limpian campos, cierran un diálogo. La función que llaman es nueva en cada dibujo, así que ponerla en las dependencias de un efecto lo repetiría, y quitarla obliga a apagar `react-hooks/exhaustive-deps`.

- **La respuesta viene de `useFormAction`,** que la guarda fuera de las transiciones de React ([0070](0070-ningun-guardado-espera-sin-limite.md)). `useActionState` solo queda en la invitación.
- **Guardado aceptado:** `useOnAccepted(state, onAccepted)`. Llama la función del dibujo en curso una vez por cada `done` nuevo. No la llama con un rechazo, sin conexión ni cuando venció la espera, y un segundo guardado con los mismos datos cuenta porque trae otro `done`.
- **Rechazo del servidor:** `useOnRefused(state, onRefused)`. Una vez por cada respuesta de rechazo; sin conexión o con la espera vencida no cuenta, porque el servidor no contestó.
- **Por dentro,** el efecto corre en cada dibujo y compara con lo ya avisado. React 19.1 no trae `useEffectEvent`; cuando la versión del repo lo tenga, se puede cambiar dentro del hook.
- **La regla no se apaga** en `src`: la prueba `scripts/lint/exhaustive-deps.test.ts` lo revisa. Otro efecto que necesite una función nueva en cada dibujo declara sus dependencias y se protege de repetir con lo que ya hizo, como los dos del reparto.

Aplica a: `src/app/(app)/use-on-answer.ts`, los formularios de `src/app/(app)` y `scripts/lint/exhaustive-deps.test.ts`.
