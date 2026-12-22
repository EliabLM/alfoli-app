# Alfolí

Webapp de contabilidad simple para iglesias. El tesorero lleva el libro (ingresos, gastos y traslados por fondo, ministerio, rubro y cuenta), concilia con los pastores en cada reunión y los pastores consultan sin poder cambiar nada. El alcance de v1 está en el issue «Spec: Alfolí v1, arranque de la iglesia piloto».

Antes de trabajar, lee `GLOSSARY.md` y `docs/agents/` (issue tracker, etiquetas de triage y documentación de dominio). Antes de cambiar código, lee el índice de decisiones por zona, [`docs/adr/README.md`](docs/adr/README.md), y los ADR de la zona que vas a tocar.

## Stack

- Monolito **Next.js 15** (App Router) + **Prisma** + **PostgreSQL 17** + **Better Auth** (correo y clave).
- Pruebas: **Vitest** (dominio; componentes de React en jsdom, `*.test.tsx`; servicio contra PostgreSQL 17 real) y **Playwright** (E2E).
- CI en GitHub Actions como check obligatorio: lint, build, unitarias, integración y E2E. La imagen se construye para **arm64** en cada PR, sin publicarse, y en `main` se publica en GHCR (ADR 0091); Coolify despliega en el VPS y las migraciones se aplican al arrancar.
- Lo nuevo llega a producción apagado, con un flag por iglesia (ADR 0075). Este mecanismo es lo único que sale sin flag. Quitarlo, cuando ya está encendido para todas, es un PR sin migración.

## Reglas

- **Código en inglés, UI en español.** Identificadores, tablas, columnas, rutas de código y mensajes de log en inglés; todo lo que ve el usuario en español. Los términos del dominio siguen la tabla de abajo.
- **Sin comentarios:** el código TypeScript y JavaScript va sin comentarios; la regla de lint `alfoli/no-comments` los rechaza, también en pruebas, scripts y configuración.
  - Si ibas a explicar una decisión que no es obvia, escríbela en un ADR de `docs/adr/` y anótala en su índice. Si ibas a justificar algo a medias, arréglalo o abre un issue. Si no, sobra: deja que el nombre lo diga.
  - Solo pasan las directivas que lee una herramienta: `eslint-disable` con el nombre de la regla, `@ts-expect-error`, `/// <reference>`, `@type` en archivos JavaScript, `#__PURE__` y la primera línea `#!`.
  - Los comentarios viejos están contados por archivo en `eslint-suppressions.json`, y ese total solo puede bajar. Si borras uno, baja la base con `pnpm lint:prune` e inclúyela en el mismo commit. Nunca la subas, ni uses `eslint-disable` sin nombre de regla, ni apagues esta regla: el CI falla. Para limpiar una carpeta completa, usa la skill `/delete-comment`.
- **Dinero:** montos `Decimal(14,2)`. Nunca se opera con números de punto flotante. La UI captura pesos enteros con separador de miles. Zona horaria `America/Bogota`.
- **Multi-iglesia:** toda tabla lleva `churchId`, con RLS **forzado** desde la primera migración. La app se conecta con un rol que no es dueño de las tablas.
- **Capas:**
  - **Dominio:** módulo puro, sin BD ni framework. Saldos, validación y avisos, propuesta de conciliación y anulación.
  - **Servicio de tesorería:** la única capa que llaman las server actions. Carga el estado, llama al dominio y guarda en una transacción que también escribe la bitácora. Comprueba el rol antes de escribir.
  - **UI:** páginas de Next que solo hablan con el servicio. Sin lógica de dinero.
- **Libro:** un movimiento pendiente se edita y se borra. Uno conciliado solo se anula, con motivo, y la anulación nace pendiente. Una conciliación cerrada no se reabre (ADR 0002). Los saldos se calculan, no se guardan. Las diferencias y los avisos de fondos nunca bloquean.
- **Bitácora:** append-only. El rol de la app no tiene `UPDATE` ni `DELETE` sobre ella.
- **Aviso de privacidad:** toda página nueva va dentro de `src/app/(app)/`, cuyo `layout.tsx` exige el aviso aceptado (salvo las que no tienen sesión: ingreso, invitación, registro, las públicas y la página sin red, que solo lee la Copia guardada, ADR 0093); toda server action que escriba comprueba también el aviso, porque el layout no la protege.
- **Flags:** todo ticket que agrega una función visible o una acción nueva la declara en `src/domain/flag-registry.ts`, la rechaza en el servicio con `flags.require` (o `flags.requirePublic`) y la esconde en la UI (`flag` en `navigation.ts`, `requireFlagOn`, `getEnabledFlags`). Se encienden y apagan con `scripts/flags.ts`, que deja la bitácora. El registro de producción no lleva flags de prueba: las pruebas arman el suyo con `createFlags`. Cómo, con ejemplos: ADR 0075.
- **Estado de la iglesia:** solo una iglesia `ACTIVE` escribe. Toda escritura de un servicio pasa por `asTreasurer`, `inActiveChurchOf` o `requireActiveChurch`, que la rechaza si está en revisión o retirada (ADR 0076).
- **Pastores:** solo leen, con detalle.
- **Datos:** el repo es público. Nada de nombres de miembros, montos ni datos reales de la iglesia piloto en código, pruebas, issues o PR. Los datos de prueba son inventados.
- **TDD estricto** (skill `tdd`): commit `test` en RED antes del `feat`/`fix`, con la evidencia RED → GREEN en el PR.
- **Git:** ramas `<tipo>/<n>-<tema>` desde `main`, commits en Conventional Commits en español con líneas de 72 caracteres como máximo (el check `evidencia-pr` las revisa, ADR 0088), PR con `Closes #n`. Los agentes nunca fusionan PR ni hacen push a `main`.

## Términos del dominio

| Español (UI y documentos) | Inglés (código) |
| --- | --- |
| Iglesia | `Church` |
| Datos de la iglesia | `ChurchDetails` (`nit`, `city`, `address`, `phone`, `email`, `representative`, `contact`) |
| Copia en Excel | `ChurchExport` |
| Hoja Totales (de la copia en Excel) | `TOTALS_SHEET` |
| Descarga de la tabla | `TableDownload` (`tableSheet`; flag `table-download`; acción `church.tableDownloaded`; rutas `/libro/descargar`, `/fondos/[id]/descargar` y `/miembros/descargar`) |
| Hoja impresa | `PrintedSheet` (lo que arma `tableSheet` con el destino `PRINT`; la vista, `LedgerPrintSheet`, del Libro y del Libro del fondo; la de Miembros, `PrintedMembersSheet` y `MembersPrintSheet`) |
| Estado de la iglesia | `ChurchStatus` (`PENDING` en revisión, `ACTIVE` activa, `WITHDRAWN` retirada) |
| Registro de una iglesia | `ChurchSignup` (flag `church-signup`, página `/registro`) |
| Activación (de la iglesia) | `activatedAt` (comando `church:activate`) |
| Límite de intentos | `AttemptLimiter` (en memoria; por IP, y también por correo al pedir el enlace) |
| Restablecimiento de la clave | `PasswordReset` (`requestPasswordReset`, `resetPassword`; aviso `passwordChangedMail`; acción `user.passwordReset`; flag `password-reset`; páginas `/olvide-mi-clave` y `/clave-nueva/[token]`) |
| Enlace para restablecer | `ResetLink` (`issueResetLink`, `resetLinkUsable`; hash del token en `verifications`; a mano, `handOutResetLink`, comando `user:reset-password` y acción `user.resetLinkIssued` de `SystemAuditLog`) |
| Tesorero | `Treasurer` |
| Pastor | `Pastor` |
| Miembro | `Member` |
| Reclamo en trámite (marca del miembro) | `claimSince` (de `Member`; acciones `member.claimSet` y `member.claimCleared`) |
| Historial del miembro | `MemberHistory` |
| Periodo del historial | `HistoryPeriod` |
| Empresa | `COMPANY` (tipo de `Member`) |
| Libro | `Ledger` |
| Movimiento | `Entry` |
| Ingreso | `Income` |
| Gasto | `Expense` |
| Saldo inicial | `OpeningBalance` |
| Saldo anterior (del fondo General) | `previous` (de `TitheTotals`) |
| Fondo | `Fund` |
| Fondo restringido | `restricted` (atributo de `Fund`) |
| Ministerio | `Ministry` |
| Rubro | `LineItem` |
| Rubro de pago | `PAYMENT` (tipo de `LineItem`) |
| Rubro de traslado | `TRANSFER` (tipo de `LineItem`) |
| Rubro fijo | `protected` (de `LineItem`) |
| Nómina | `PAYROLL` (clase de `LineItem`) |
| Ministerio por defecto (del rubro) | `ministryId` (de `LineItem`) |
| Fondo de destino | `toFundId` |
| Cuenta | `MoneyAccount` |
| Cuenta Efectivo | `CASH` (tipo de `MoneyAccount`) |
| Diezmo | `Tithe` (clase `TITHE` del ingreso) |
| Diezmo anónimo | `anonymous` (marca del movimiento) |
| Ofrenda | `Offering` (clase `OFFERING` del ingreso) |
| Diezmo de diezmos | `TitheOfTithes` |
| Reparto | `Distribution` (bloque `DISTRIBUTION` del acta) |
| Repartido | `distributed` (del resumen del acta) |
| Línea del reparto | `DistributionLine` (con sus partes, `DistributionPart`, una por cuenta) |
| Sobregiro | `Overdraft` |
| Queda | `left` (del resumen del acta) |
| Otros gastos | `OTHER_EXPENSES` (bloque del acta; también el rubro fijo) |
| Fondo General | `GENERAL` (tipo de `Fund`) |
| Clase del ingreso | `IncomeClass` (`TITHE` u `OFFERING`) |
| Fondo retirado | `RETIRED` (tipo de `Fund`) |
| Persona vinculada | `relatedParty` (marca del gasto) |
| Traslado entre fondos | `FundTransfer` |
| Salida | `Outflow` (movimiento `OUTFLOW` de `FundEntry`) |
| Movimiento del fondo | `FundEntry` |
| Libro del fondo | `FundLedger` |
| Fondo apartado | `isSetAside` (todo `Fund` menos el `GENERAL` y los `RETIRED`) |
| Traslado entre cuentas | `AccountTransfer` (movimiento `ACCOUNT_TRANSFER`) |
| Conciliación | `Reconciliation` |
| Título de la conciliación | `title` (de `Reconciliation`) |
| Conteo | `count` (`COUNT_PARTS` en la pantalla) |
| Sobre | `envelopes` (de `CountedCash` y `TitheTotals`) |
| Efectivo suelto | `looseCashOfId` (marca antigua de `Entry`, que ya no se escribe) |
| Efectivo contado | `countedCash` |
| Plata real | `RealMoney` |
| Resumen de la quincena | `FortnightSummary` |
| Lo que trae el libro | `LedgerSummary` |
| Diferencia | `difference` |
| Quincena | `Fortnight` |
| Quincena saltada | `skippedFortnights` |
| Para la próxima reunión | `NextMeeting` (bloque del Inicio, `Home`) |
| Saldos | `Balances` (bloque del Inicio, `Home`) |
| Última reunión | `LastMeeting` (bloque del Inicio) |
| Tendencia | `Trend` (bloque del Inicio, `Home`) |
| Acta | `Minutes` |
| Acta de apertura | `opening` (de `Minutes`) |
| Control (del acta) | `MinutesControl` |
| Movimiento de fecha anterior | `earlier` (marca del movimiento en el acta) |
| Presentes | `attendees` |
| Pendiente | `Pending` |
| Conciliado | `Reconciled` |
| Anulación | `Reversal` |
| Anulado después | `LaterReversal` |
| Aviso | `Warning` |
| Bitácora | `AuditLog` |
| Sobre qué (filtro de la Bitácora) | `AuditTopic` |
| Atajo de fechas | `DateShortcut` |
| Tipo de movimiento (filtro del Libro) | `EntryKind` |
| Resumen del rango | `RangeSummary` |
| Envío | `Submission` |
| Aviso de privacidad | `PrivacyNotice` |
| Texto legal | `LegalText` (`TERMS` términos y contrato, `ALFOLI_NOTICE` aviso de Alfolí, `CHURCH_NOTICE` aviso de la iglesia; cada uno con su versión) |
| Textos aceptados (de la iglesia en revisión) | `acceptedTextLines` (`statusScreenExtras`; flag `legal-texts`) |
| Declaración de representación | `representsChurch` (de la aceptación de `TERMS`) |
| Contacto de Alfolí | `AlfoliContact` (variables `ALFOLI_LEGAL_`) |
| Identificador corto (de la iglesia) | `publicId` (de `Church`) |
| Página pública | `PublicDocument` (`TERMS`, `ALFOLI` y `CHURCH_POLICY`) |
| Leyenda del sobre | `EnvelopeLegend` (`ENVELOPE` el sobre, `STAMP` el sello; `legendDownloadedAt`) |
| Primeros pasos | `FirstSteps` (flag `first-steps`; `firstStepsClosedAt` de `Church`; acción `church.firstStepsClosed`) |
| Retiro (de una iglesia) | `Withdrawal` (comando `church:withdraw`; acción `church.withdrawn`; variable `ALFOLI_WITHDRAWAL_DIR`) |
| Reactivación | `reactivateChurch` (comando `church:reactivate`; acción `church.reactivated`) |
| Borrado (de una iglesia) | `purgeChurch` (comando `church:purge`; registro `church.purged` de `SystemAuditLog`; `PURGED_TABLES`) |
| Fecha del borrado | `purgeDate` (el día del retiro más `PURGE_AFTER_DAYS`) |
| Aviso al entrar (de la iglesia retirada) | `WithdrawalNotice` (flag `church-withdrawal`; `withdrawalNoticeOf`) |
| Flag | `Flag` (declarado en `FLAGS`) |
| Alcance (del flag) | `scope` (`church` o `public`) |
| Valor general (del flag) | `general` (de `FlagValues`; tabla `FeatureFlag`) |
| Valor de la iglesia (del flag) | `church` (de `FlagValues`; tabla `ChurchFeatureFlag`) |
| Bitácora del sistema | `SystemAuditLog` |
| Operador | `operator` (de `SystemAuditLog` y de `FlagChange`) |
| Servidor de verificación | `verify` (comando `pnpm verify up` y `pnpm verify down`; puerto `VERIFY_PORT`) |
| Capturas de antes y después | `compare` (comando `pnpm verify compare`; carpetas `antes/` y `despues/`; variables `VERIFY_OUT` y `VERIFY_BASE_URL`) |
| Consulta de solo lectura | `runReadOnlyQuery` (comando `pnpm verify query`) |
| App instalada | `useInstalled` (`display-mode: standalone`; paso `appInstalled` de `FirstSteps`, `withInstallStep`; aviso `IphoneInstallNotice`, `isIphone`; ADR 0095) |
| Copia guardada | `SavedCopy` (IndexedDB `alfoli-copia`; `LedgerCopy`, `ledgerCopyPart`, `savedLedgerPage`, `copyTimeLabel`; flag `offline-mode`; página `/sin-conexion`, service worker `/sw.js`) |
| Barra «Sin conexión» | `ConnectionBar` |
| Sin enviar | `Unsent` (tipos `INCOME`, `EXPENSE`, `ACCOUNT_TRANSFER`, `OUTFLOW`, `MEETING` y `MEMBER`; `planUnsent`, `planUnsentMember`, `repointMember`, `sendable`, `planUnsentOutflow`, `bookWithUnsent`, `fundBookWithUnsent`, `homeWithUnsent`, `unsentFigures`; almacén `sin-enviar` de `alfoli-copia`, `UnsentProvider`; `sendUnsent` (ruta `/api/sin-enviar`), `receiveUnsent`; ADR 0094) |
| Aviso al cerrar sesión | `SignOutNotice` (`useSignOut`, `leaveSavedCopy`; el dueño del envío va a `receiveUnsent`; ADR 0094) |
| Rechazado (de lo Sin enviar) | `rejected` (`errors` de `UnsentItem`; `unsentCounts`, `correctUnsent`, `discardUnsent`; página `/sin-enviar`, `UnsentList`, `UnsentBadge`; ADR 0094) |
| Por enviar (lo que espera, de lo Sin enviar) | `waiting` (`unsentCounts`; sección «Por enviar» de `UnsentList`; `Sending.batch`, `SENDING_NOW`; botones Corregir y Borrar; ADR 0097) |
| Parte (de la conciliación) | `MeetingPart` (`UnsentMeeting`, tipo `MEETING` de `Unsent`; `keepLastPart`, `meetingWithUnsent`, `planMeetingPart`, `copyAt`; `closeBlock`; el reparto entero, `DISTRIBUTION`; unión `reconciliation.joined`, `openFromDevice`; ADR 0096) |
| Cambio pisado | `Overwritten` (`findOverwritten`, `logOverwritten`, `OverwrittenNotices`; acción `reconciliation.changeOverwritten`; ADR 0096) |
| Presentes anotados | `noteAttendees` (acción `reconciliation.attendeesNoted`) |
| Hora del dispositivo | `deviceAt` (columna `device_at` de `AuditLog`; `offlineNote`) |
| Necesita conexión | `NEEDS_CONNECTION` (`OnlineButton`, `OnlineLinkButton`, `OnlineLink`) |
| Evidencia del PR | `PrEvidence` (`checkPrEvidence`; `checkCommitLines`, las líneas de commit; check `evidencia-pr`; `scripts/ci`) |

Si necesitas un término que no está en la tabla, agrégalo aquí y en `GLOSSARY.md` en el mismo PR.
