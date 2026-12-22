# «Instalada» se detecta en el dispositivo y no se guarda en el servidor

El paso «Instale Alfolí en el celular» de los Primeros pasos y el aviso de iPhone al registrar sin red ([#447](https://github.com/EliabLM/alfoli-app/issues/447)) dependen de saber si la app corre instalada. El [0092](0092-sin-conexion-se-registra-y-se-concilia-en-el-dispositivo.md) dice por qué se instala; este dice cómo se sabe.

## Decisión

- **Instalada es lo que el navegador dice ahora.** `useInstalled` (`src/app/(app)/offline/install-state.ts`) lee `matchMedia('(display-mode: standalone)')` y, en iPhone, `navigator.standalone`, y se actualiza si el modo cambia con la pantalla abierta. En el servidor y en la primera pintura vale «no instalada».
- **No se guarda en el servidor.** Los demás pasos de los Primeros pasos salen de datos de la iglesia; este es del dispositivo: un tesorero con dos celulares puede tenerla instalada en uno solo, y el aviso del iPhone es por dispositivo. La guía lo suma al final en el navegador (`withInstallStep`, del dominio) solo con el flag `offline-mode`; `getFirstSteps` y la bitácora no cambian. Quien instala y abre la app ve el paso marcado ese mismo día; quien la desinstala lo ve sin marcar de nuevo.
- **El aviso de iPhone** (`IphoneInstallNotice`) sale en el iPhone o iPad (`isIphone`, por el user agent) sin instalar, sin red y con el flag. Vive aparte de la pantalla de registrar: ella solo lo coloca.
- **El manifest pasa a `display: 'standalone'`.** Con `browser`, Chrome no ofrece instalar y «Agregar a inicio» abre una pestaña, así que `standalone` nunca se cumpliría. El manifest es público y sin sesión, no puede depender del flag de una iglesia: el cambio solo se nota al instalar o agregar a inicio, que nadie promovía sin el flag.

## Considered Options

- **Guardar en `Church` o en el usuario que se instaló:** se equivoca con dos dispositivos y suma una escritura y una bitácora para un dato que el navegador ya sabe.
- **Manifest por iglesia:** exige que el navegador lo pida con credenciales y que haya dos manifests; mucho para un `display`.
- **`beforeinstallprompt`:** solo Chromium, y no dice si ya está instalada.
- **Elegida:** detectar en el dispositivo, sumar el paso en el navegador y pasar el manifest a `standalone`.

Aplica a: `src/app/manifest.ts`, `src/app/(app)/offline/install-state.ts`, `src/app/(app)/offline/iphone-install-notice.tsx`, `src/app/(app)/(home)/first-steps-card.tsx`, `src/domain/first-steps.ts` y `src/domain/install.ts`.
