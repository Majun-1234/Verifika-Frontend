# Escaneo automático Azure — intervención local

La variante Azure vuelve a utilizar detección automática como flujo principal.
Las variantes legadas/locales conservan su implementación. No se cambia el backend,
su autenticación, las cuotas ni el estado de la demostración.

## Activación y límites

- La credencial almacenada debe tener formato válido y la preferencia Detección
  automática debe estar habilitada. El popup Azure vuelve a mostrar esa preferencia.
- Esto significa **credencial disponible**, no autenticación comprobada. La primera
  publicación elegible es la primera solicitud real; no hay peticiones de prueba.
- IntersectionObserver, geometría y comprobación de oclusión exigen publicaciones
  visibles. Se esperan 2 segundos continuos; scroll, cambio de texto y ocultación
  reinician la permanencia. No se lee texto de candidatos fuera del viewport.
- Se conserva el filtro local de señales y sensibilidad. No se analiza todo el feed.
- Máximo dos candidatos pendientes por pestaña; una solicitud global en el worker,
  compartida con la implementación manual interna. Los pendientes se revalidan antes
  de enviar y se descartan al salir del viewport. Otras pestañas no envían en paralelo.
- Los límites están en `src/lib/autoScanPolicy.js`. Hay un máximo conservador de
  500 contenidos intentados por sesión del navegador: al alcanzarlo se suspende,
  sin expulsar huellas y volver a consumir publicaciones antiguas.
- Se normalizan espacios para deduplicar. El worker conserva SHA-256 en almacenamiento
  de sesión restringido, no textos ni credenciales. La deduplicación sobrevive al
  reinicio del worker; no se promete persistencia tras reiniciar/recargar la extensión
  o cerrar el navegador.

## Suspensión y privacidad

Pestaña oculta, salida de página, desactivación y cambios de acceso descartan trabajo
obsoleto. Si hay una solicitud activa, se intenta abortar el fetch y se ignora la
respuesta tardía. Cancelar **no garantiza** que Azure o el proveedor no hayan consumido
la solicitud. Por ello una cancelación activa deja el escaneo suspendido.

Errores del servicio, autenticación, cuota, red o almacenamiento suspenden el flujo
sin reintentar. Antes de reactivar, revisar acceso/cuota con el responsable; una acción
explícita de guardar acceso o desactivar/activar la preferencia puede levantar la
suspensión, pero no borra las huellas ya intentadas. Un reinicio del worker con una
solicitud marcada en curso también suspende hasta revisión. No se garantiza exclusión
del procesamiento remoto tras abortar: la reserva del backend continúa siendo la
autoridad.

El botón flotante abre alertas, no inicia solicitudes manuales en Azure. Se conserva
el código manual interno sin exponerlo en esa interfaz. El historial mantiene el
comportamiento previo y puede contener texto/resultados; no se registran tokens.

## Validación y pendientes

Las pruebas `scripts/auto-scan.test.mjs` simulan reloj, DOM, IntersectionObserver,
almacenamiento y transporte. Cubren permanencia, scroll rápido, oclusión, nodos
recreados, cola, concurrencia entre pestañas, cambios de acceso, cancelación,
respuestas tardías, suspensión, reinicio del worker y controles del popup.
Las pruebas existentes conservan el flujo manual interno y las protecciones Azure.

Resultados locales del 24 de noviembre de 2026: 24 pruebas nuevas del escaneo y
154 pruebas de la suite completa aprobadas, sin fallidas ni omitidas. Oxlint y
Prettier aprobados. Content script, worker Azure y popup compilados en memoria
con `write: false`; no se generó ni sobrescribió una distribución. `git diff --check`
sin errores (avisos LF/CRLF en archivos existentes). No se ejecutaron proveedores.
Las APIs y el DOM de las pruebas son simulados, no validación de navegador real.

La estructura DOM de Facebook, Instagram, X/Twitter y TikTok puede cambiar. Los
selectores no prueban compatibilidad real en todas sus páginas. Instagram utiliza
el artículo visible; revisar que el texto extraído corresponda a la publicación
en las variantes de interfaz usadas. No se implementan OCR ni análisis de vídeo.

Pendiente de navegador real: comprobar las cinco plataformas, permanencia de dos
segundos, desplazamiento rápido, menús superpuestos, nodos recreados, dos pestañas,
desactivación, olvido de acceso, alertas y teclado. Emplear primero transporte simulado;
no recargar una instalación con credenciales reales para probar sin una autorización
independiente de consumo. Esta intervención no instala ni sobrescribe paquetes.

## Diagnóstico del bloqueo observado — 24 de noviembre de 2026

El aviso anterior no distinguía un escáner sin candidatos de publicaciones
descartadas por el filtro textual. Se reprodujo con texto sintético visible durante
31 segundos: no contiene señales y, correctamente según el filtro existente, no
se envía. Al sustituirlo por texto sintético elegible, se admite después de dos
segundos. Esto no confirma la causa del bloqueo en el DOM real del usuario.

El estado ahora expone exclusivamente contadores de candidatos, no visibles u
ocluidos, longitud inadmisible, descartes del filtro, permanencia, duplicados/cola
y ocupación del worker. No imprime textos, nodos ni credenciales. Se conserva el
filtro de consumo y todos los controles; no se han ampliado selectores sin evidencia.

Validación posterior: 27 pruebas específicas y 157 totales aprobadas; calidad y
`git diff --check` aprobados. Los adaptadores de X y Facebook se comprobaron con
DOM, IntersectionObserver y transporte simulados, no contra sus páginas reales.
Se generó el build Azure en `dist-extension.azure.local` mediante el comando
versionado. No se instaló la extensión ni se realizaron llamadas al backend.

Pendiente: comprobar la ruta cargada en Chrome, recargar la extensión y la pestaña
(la recarga de la extensión no sustituye los content scripts ya inyectados), y
recoger únicamente los contadores mostrados. Una prueba con credencial real y
contenido elegible puede consumir cuota; este diagnóstico no autoriza ese consumo.
No se considera resuelto el bloqueo real hasta identificar el motivo en esa página.

## Corrección del filtro tras evidencia de X

El usuario confirmó siete candidatos, seis no visibles y uno descartado por el
filtro: una afirmación económica. El filtro anterior exigía lenguaje de alerta;
la permanencia no podía convertir ese texto en elegible.

`keywordFilter.js` conserva esa vía y agrega señales combinadas de afirmaciones:
cantidades con contexto económico/estadístico, o predicados con cantidades o
referencias factuales. La nueva vía exige al menos 25 caracteres y cinco palabras;
ignora URLs y excluye preguntas u opiniones iniciales reconocibles. Sensibilidad
baja exige además cantidades. No es un clasificador semántico: puede omitir otras
afirmaciones y admitir anuncios, opiniones mixtas o afirmaciones incorrectas.
Admisión no significa falsedad ni veracidad. La ampliación puede aumentar consumo,
sin cambiar autenticación, permanencia, deduplicación, cola, concurrencia o cuota.

Pruebas con textos sintéticos: convenio y bonos de $13,5 millones, ingresos de
$1,3 millones, noticias, estadísticas, acentos, descartes y admisión única tras
dos segundos. 32 pruebas específicas y 162 totales aprobadas; calidad aprobada.
Build Azure regenerado; pendiente de recarga y comprobación manual por el usuario.
No se realizaron solicitudes reales ni cambios en el backend.

## Recuperación y ciclo de vida — 24 de noviembre de 2026

Se corrigió la cancelación redundante después de recibir un fallo terminado:
la cancelación cambiaba otra vez la revisión del worker y podía competir con
la recuperación explícita. No se ha confirmado que explique los ceros de X.
Una promesa de mensajería sin respuesta tampoco queda bloqueando `checking`
indefinidamente: el puente vence a los 5 s (35 s para análisis), sin reenvío.

El control «Reactivar escaneo» solicita una recuperación explícita al worker,
que exige credencial, preferencia activa, almacenamiento operativo y ninguna
solicitud en curso. Conserva las huellas y los límites: una publicación ya
intentada, aunque haya fallado, no se vuelve a enviar. Recargar por sí solo no
borra la suspensión. La interfaz distingue suspensión, actividad sin candidatos
y fallo HTTP, red, cancelación o tiempo agotado. No expone cuerpos de error,
credenciales ni mensajes arbitrarios de excepciones. La consola vacía no prueba
que el worker esté inactivo; no se añaden registros de publicaciones.

El sondeo existente cada 250 ms vuelve a consultar los selectores, observa nodos
nuevos y retira los anteriores: las pruebas cubren DOM inicialmente vacío y
reemplazo SPA en X/Facebook. No se necesita un MutationObserver adicional para
esos casos. `pageshow` reinicia observación y exige nueva evidencia de intersección.
No se amplían selectores sin evidencia del DOM real. «Sin candidatos» indica que
el selector no encuentra texto, no que la autenticación haya fallado.

Resultado: 67 pruebas específicas, 165 totales, calidad aprobada. La regresión
integrada usa HTTP 502 simulado, reinicio del worker y controlador, recuperación
explícita y una nueva publicación: no hay reintentos ni pérdida de deduplicación.
Pendiente comprobar la secuencia en navegador real. Para aislar los ceros basta
consultar en la consola de X `document.querySelectorAll('[data-testid="tweetText"]').length`;
no copiar DOM, textos ni credenciales. Si hay nodos y el aviso permanece en cero,
comprobar que la pestaña se recargó tras cambiar la instalación del content script.

Build nuevo mediante `npm run build:extension:azure -- dist-extension.azure-recovery.local`.
El argumento opcional exige un destino nuevo dentro del proyecto y no reemplaza
instalaciones anteriores. No se ejecutaron proveedores, despliegues ni commits.

## Alternativa X sin data-testid

La inspección del usuario confirmó artículos con descendientes `lang`, sin
`tweetText`. `xPostExtraction.js` conserva prioridad del selector original por
artículo y permite un cuerpo alternativo visible cuando no hay original válido.
Excluye cabeceras, pies, controles, tiempos, elementos ocultos y enlaces de perfil;
no concatena todo el artículo ni duplica cuerpos `lang` anidados o repetidos.
Los enlaces dentro del cuerpo se conservan. Se relee el cuerpo antes de enviar.
Una pérdida de elegibilidad reinicia la permanencia. No cambian el worker,
el filtro ni los selectores de otras plataformas.

35 pruebas específicas y 169 totales aprobadas con estructuras DOM simuladas.
Pendiente comprobar en X real que sus marcas semánticas separen cuerpo y metadatos;
`lang` por sí solo no garantiza esa separación para cualquier variante futura.
Build autorizado actualizado con
`npm run build:extension:azure -- dist-extension.azure-recovery.local --replace`.
Esta opción explícita sobrescribe resultados compilados sin vaciar el directorio;
pueden permanecer assets antiguos no referenciados. No se modifica la instalación
de Chrome ni se realizan llamadas reales.

## Consolidación del escaneo automático

La modalidad Azure principal analiza publicaciones visibles elegibles tras dos segundos,
con una solicitud activa y dos pendientes por pestaña. Conserva autenticación,
deduplicación, suspensión ante errores y recuperación explícita. La verificación
manual permanece interna, fuera de la interfaz Azure principal.
La espera HTTP es 70 s; el puente de mensajes espera 75 s para recibir también el
resultado del timeout. Cancelar no garantiza evitar consumo remoto.

### Diagnóstico opcional de desarrollo

Desactivado por defecto. En PowerShell, para una salida nueva:

```powershell
$env:VITE_SCAN_DIAGNOSTICS = 'true'
npm run build:extension:azure -- --out-dir dist-extension.azure-diagnostics.local
Remove-Item Env:VITE_SCAN_DIAGNOSTICS
```

Solo se aceptan los valores exactos true/false. No introducir secretos en variables
VITE_. La compilación normal oculta contadores y estados técnicos rutinarios,
pero muestra fallos relevantes y recuperación. Los directorios --out-dir deben
ser nuevos; se conserva el empaquetador estricto y no se reutilizan instalaciones.

## Validación de consolidación — 25 de noviembre de 2026

220 pruebas locales aprobadas, cero fallidas y cero omitidas. La primera ejecución
identificó tres aserciones incorrectas en las pruebas nuevas; fueron corregidas,
se verificó el archivo afectado (18 pruebas) y se confirmó la suite completa.
Oxlint, Prettier y git diff --check aprobados. Compilación Azure con diagnóstico
activado aprobada; la distribución normal se genera después del commit local
mediante el empaquetador estricto y se valida con su manifiesto.
No se ejecutaron proveedores ni se instaló la extensión. Pendiente: recargar el
paquete normal en Chrome y comprobar ausencia de contadores, errores visibles y
recuperación explícita. No activar consumo sin autorización independiente.