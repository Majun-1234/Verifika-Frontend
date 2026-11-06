# Espejo GitHub del frontend — preparación, Fase 1

Azure DevOps `mpereza16 / Taller ING software / IngSoftware-Frontend` es la
única fuente de verdad. Destino fijo: `Majun-1234/Verifika-Frontend`, privado.
Solo se admite `main → main`, conservando el SHA y el historial. No hay
sincronización inversa, etiquetas, force, pipelines nuevos ni despliegues.

## Estado de esta fase

- `SyncGitHub` depende de `Validate`, usa otro job/agente Ubuntu y tiene
  `condition: 'false'`. No referencia ningún grupo secreto ni mapea credenciales.
- El CLI `node scripts/sync-github.cjs` devuelve `SYNC_DISABLED_PHASE1` y código 1,
  sin consultar credenciales ni acceder a servicios. Cambiar solo la condición
  YAML no habilita una publicación.
- Las funciones importables implementan la decisión y el transporte; las pruebas
  inyectan Git temporal y HTTP/procesos simulados. No usan los espejos reales.
- Calidad incorpora archivos `.cjs` al formato. Instalación, pruebas y builds
  existentes se conservan. Los filtros de rutas del trigger no cambian.

## Controles del mecanismo

`syncGithub(config, services)` exige rama `refs/heads/main`, motivo `IndividualCI`
o `BatchedCI`, resultado `Succeeded`, SHA completo e ID numérico positivo del
repositorio GitHub. El ID real debe confirmarse manualmente antes de activar;
no se ha consultado con credenciales durante esta fase.

Se comprueban propietario/nombre exactos, ID, privacidad, rama predeterminada y
ausencia de archivado. Un origen diferente del SHA validado termina como
`obsolete`, sin push; un destino idéntico termina como `unchanged`. Si difieren,
se obtiene el historial completo sin tags en un repositorio bare privado, se
comprueba ascendencia y se rechazan workflows entrantes hasta revisión explícita.
Se vuelven a leer HEAD y metadatos antes de publicar. Único refspec permitido:
`<SHA-validado>:refs/heads/main`.

No hay reintentos. Un rechazo, fallo de red, autenticación o comprobación final
falla visiblemente. Tras un resultado incierto, consultar ambos HEAD antes de
autorizar otra ejecución. Nunca resolver divergencias con force.

El transporte recibe credenciales explícitamente y no lee variables de entorno.
Usa URLs constantes sin tokens, helper Git efímero sin almacenamiento y variables
solo en el proceso que necesita cada credencial. Desactiva credential managers,
configuración global/sistema, redirects, hooks, etiquetas y shell de subprocess.
No imprime stderr/stdout de errores ni respuestas HTTP fallidas. Git se ejecuta
desde `/usr/bin/git` en Ubuntu o la instalación estándar
`C:\Program Files\Git\cmd\git.exe` en Windows; el entorno/instalación del sistema
debe ser confiable. No se aceptan destinos o ejecutables suministrados por usuarios.

## Antes de activar — requiere otra autorización

1. Verificar el ID numérico real del espejo y almacenarlo como configuración no
   secreta protegida. Confirmar que no existen workflows con efectos inesperados.
2. Revisar externamente el grupo `verifika-github-frontend`, acceso exclusivo al
   pipeline #5, Branch control `refs/heads/main`, protección obligatoria y rechazo
   de estados desconocidos. La existencia reportada no se validó accediendo al grupo.
3. Mantener Exclusive Lock en ese recurso, `lockBehavior: sequential` y timeout
   de 30 minutos del check. La propiedad YAML sola no crea el aislamiento necesario.
4. Exigir revisión de YAML y scripts privilegiados, sin bypass ni autoaprobación.
   Una condición YAML no impide que una PR maliciosa intente acceder al secreto;
   el check externo debe bloquearla. Una modificación maliciosa aprobada en main
   sigue siendo un riesgo: valorar una plantilla obligatoria administrada aparte.
5. Mediante un cambio revisado, implementar el runner del CLI: agente nuevo,
   directorio temporal privado fuera del checkout, creación/limpieza segura en
   `finally`, errores limitados a códigos propios; mapear credenciales únicamente
   al paso que las utiliza. No ejecutar npm ni código de la aplicación en ese job.
6. Solo entonces referenciar el grupo dentro de SyncGitHub y mapear
   `GITHUB_SYNC_TOKEN` y el token de Azure DevOps de solo lectura al runner.
   No persistirlos en Git, archivos, argumentos, URLs o logs. GitHub: permisos
   mínimos sobre este repositorio, sin administración ni workflows.
7. Sustituir `condition: 'false'` por una condición que exija `succeeded()`,
   `dependencies.Validate.result == Succeeded`, rama main y motivo IndividualCI
   o BatchedCI. El runner debe volver a validar esos datos; no aceptar flags para
   ramas, tags o force. No permitir variables de cola que cambien destinos.
8. Primero autorizar `dry-run`: las lecturas reales requieren credenciales, pero
   no hay push. Autorizar la publicación en una fase posterior.

## Concurrencia y límites

El bloqueo debe cubrir toda la operación. Una ejecución antigua que obtiene el
bloqueo después de otra comprobará el HEAD vigente y terminará sin publicar.
El push normal protege contra actualizaciones no fast-forward concurrentes.
No existe una transacción entre Azure y GitHub: Azure puede avanzar después de
la última comprobación; se informa `sourceAdvanced` y la próxima ejecución
validada sincronizará ese nuevo commit. No se hace rollback ni force.

Los filtros actuales omiten cambios solo de documentación. Antes de prometer
un espejo siempre actualizado habrá que autorizar retirarlos o definir una
recuperación manual; esta fase no altera los triggers.

SonarQube puede analizar un push futuro de main con su integración actual. Aquí
no se modifica SonarQube, GitHub Actions, Azure Functions ni el backend.

## Pruebas

`node --test scripts/sync-github.test.mjs`, `npm test`, `npm run quality`.
Los fixtures usan repositorios locales temporales y credenciales inequívocamente
ficticias; ninguna prueba debe necesitar red ni secretos reales. Cubren avance,
igualdad, divergencia, obsolescencia, identidad, errores, refspec, estado cerrado
y ausencia de credenciales en argumentos/configuración persistente.
