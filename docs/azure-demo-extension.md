# Extensión portátil: demostración Azure

> Estado actual: escaneo automático Azure, diagnóstico opcional y timeout HTTP
> de 70 segundos. Consulta «Consolidación del escaneo automático» al final y
> `instalacion-portable.md`. Las secciones anteriores a la consolidación documentan
> la variante manual histórica; sus límites de 25 segundos ya no están vigentes.

## Antecedentes históricos

Variante manual y separada. No habilita la demostración del servidor ni genera
credenciales. El backend cerrado responde 503; esto no es un fallo de instalación.

## Compilar e instalar

1. En el equipo de desarrollo, con las dependencias existentes: `npm run build:extension:azure`.
   No lee `.env`; rechaza variables de proceso VITE_, GEMINI_ o TAVILY_.
2. Copiar **solo** la carpeta `dist-extension.azure.local` completa al otro equipo.
   No copiar el repositorio, node_modules, `.env`, capturas ni configuraciones locales.
3. Chrome: `chrome://extensions`, activar Modo desarrollador, pulsar **Cargar
   descomprimida / Load unpacked** y seleccionar esa carpeta (donde está manifest.json).
   Edge: `edge://extensions`, mismo procedimiento. Requiere Chrome/Edge Chromium
   actual; mínimo declarado Chrome 112 por el almacenamiento de sesión.
4. Desactivar otras variantes de Verifika para evitar dos interfaces en la misma página.
5. Abrir el popup → Configuración → introducir privadamente la credencial entregada
   por el responsable → **Guardar acceso**. Marca **Recordar acceso en este computador**
   solo en un perfil propio; sin marcarlo, el acceso es temporal. No se muestra el valor guardado.
6. Recargar una pestaña HTTPS de Facebook, Instagram, X/Twitter o TikTok. Seleccionar
   entre 10 y 50000 caracteres y pulsar **Verificar selección**. El botón flotante
   también usa la selección manual. No hay verificación automática ni detección
   periódica de candidatos Facebook en esta variante.
7. Al terminar en un computador compartido, usar **Olvidar acceso** y cerrar el navegador. Eliminarla no
   cancela una solicitud ya enviada. Puede borrarse el historial desde su pestaña;
   los textos/resultados siguen usando el historial local existente, nunca el token.

El equipo universitario no necesita Node, Azure CLI, Azurite, Core Tools ni claves
de proveedores. Necesita acceso HTTPS y permiso institucional para cargar extensiones
desempaquetadas. El ID puede cambiar entre equipos; no se utiliza como identidad Azure.

## Seguridad y límites

- Destino fijo en el worker: `https://verifika-api-fqcwaneub4cpgybe.mexicocentral-01.azurewebsites.net/api/verify`.
  Host permission limitado a ese dominio. Los content scripts conservan únicamente
  las redes admitidas; ese permiso de lectura/inyección es distinto del destino HTTP.
- Sin listeners de mensajes externos ni puentes window/postMessage. El worker valida
  ID, pestaña, frame principal y dominio HTTPS; rechaza URL/token adicionales.
- Credencial en `chrome.storage.session` o, solo si el usuario lo elige, en
  `chrome.storage.local`, nunca en ambas ni en sync. Ambas áreas se restringen a
  TRUSTED_CONTEXTS. El campo del popup se vacía después de guardar/eliminar.
  Chrome borra session al reiniciar, recargar, actualizar o deshabilitar la extensión.
  No protege frente a alguien con control del perfil o DevTools del usuario.
- Fetch sin cookies, sin redirecciones ni reintentos. Errores 401/429/503 usan mensajes
  locales, nunca cuerpos de error del servidor. No hay logs de tokens o solicitudes.
- Exclusión de acciones simultáneas en el worker y bloqueo de doble clic en la UI.
  El worker puede terminar o reiniciarse: no garantiza exactly-once entre reinicios.
  La cuota/reserva global del backend sigue siendo el control autoritativo.
- Tiempo de espera local de 25 segundos para evitar esperar headers más allá del
  límite habitual del worker MV3. Un timeout no prueba que el servidor se detuvo:
  no repetir automáticamente; consultar al responsable por cuota/reserva.
- 401: revisar credencial. 429: cuota agotada o ejecución en curso. 503: demo cerrada
  o indisponible. No introducir SAS ni claves Gemini/Tavily en el popup.

La variante local y su comando `npm run build:extension:local` se conservan. Los
builds/test locales de esta fase se ejecutaron con aislamiento de entorno Vite;
no se probaron proveedores. El usuario confirmó en Chrome la instalación, el popup,
el guardado y eliminación de una credencial ficticia, la interfaz manual en Instagram,
el rechazo sin credencial y el mensaje de demostración cerrada con credencial ficticia.
La credencial ficticia fue eliminada. Posteriormente, el usuario confirmó una
verificación real exitosa desde Chrome y el registro correcto de cuota:
`used=1`, `active=null`. Es evidencia comunicada por el usuario, no una consulta
actual de Azure. Ambos controles de demostración se deshabilitaron después.
Los pipelines no se modifican: el build Azure debe ejecutarse explícitamente.

## Primera distribución portable

La [guía para usuarios](instalacion-portable.md) acompaña al ZIP, fuera de él.
El ZIP contiene únicamente los archivos compilados de la variante Azure, con
`manifest.json` en su raíz. No incluye credenciales, repositorio ni dependencias.
Los artefactos locales se guardan bajo `portable-release.local/`, ignorado por Git.
Cada entrega incluye un manifiesto externo con commit de origen, versión de Node/npm,
hash del lockfile, inventario de archivos y SHA-256 del ZIP.

Preparación: partir de un checkout limpio del commit registrado y ejecutar
`npm ci --include=dev --ignore-scripts --no-audit --no-fund`, `npm test` y
`npm run quality`. Node.js 24.16.0 es la referencia de validación. El usuario final
no necesita estas herramientas; solo el responsable construye la distribución.

## Empaquetado reproducible

`npm run package:portable` requiere checkout limpio (incluidos archivos no
versionados no ignorados) y crea una carpeta nueva `portable-release.local/candidate-*`.
Reutiliza el script Azure con `--out-dir` hacia una carpeta exclusiva. Nunca usa ni
sobrescribe `dist-extension.azure.local`, `phase2-review-azure-*.local` ni un ZIP anterior.
La opción explícita `--out-dir` rechaza destinos existentes antes de ejecutar Vite;
el comando Azure original conserva su comportamiento habitual.

La subcarpeta `release` contiene `Verifika-Azure-0.1.0.zip`,
`portable-manifest.json` y una copia de esta guía de instalación como `LEEME.md`.
El ZIP contiene la extensión y tiene `manifest.json` en la raíz. El manifiesto
externo registra commit, hash del lockfile, Node/npm/Vite, plataforma, arquitectura,
identificador del paquete, tamaño, SHA-256 e inventario con hash por archivo.
No se incluyen rutas absolutas del desarrollador ni información del perfil Chrome.

El ZIP32 STORE usa orden y metadatos fijos: para los mismos bytes compilados genera
los mismos bytes ZIP. No promete que distintas versiones de Node/Vite o plataformas
generen idéntico build. Conserva el lockfile y las herramientas registradas.
El formato ZIP se reutiliza del empaquetador existente de Verifika, sin dependencias
nuevas; el lector solo admite ese subconjunto canónico, no ZIP arbitrarios.

Verificación, sin compilar ni llamar al backend:

```powershell
npm run verify:portable -- "ruta\release"
npm run verify:portable -- "ruta\release" "ruta\extension-extraida"
```

El segundo comando compara todos los archivos extraídos con el inventario y el ZIP;
rechaza archivos añadidos, faltantes o alterados. El build realiza también una
extracción en otra carpeta nueva y esta comparación. La guía y el manifiesto están
fuera de la carpeta que Chrome debe cargar. No reconstruir el ZIP para comprobarlo.

Se rechazan symlinks, rutas peligrosas, duplicados, archivos fuera de la lista de
producción, recursos ausentes, localhost, rutas locales conocidas y patrones de
secretos. Se validan MV3, permisos, CSP y endpoint Azure fijo. El escaneo no puede
garantizar detectar cualquier secreto de formato desconocido; no añadir valores
privados al código. El verificador no prueba la semántica completa de JavaScript.

Usar directorios privados, no modificables concurrentemente por terceros. El CLI
confía en el operador y en Node/npm instalados; para Git admite la instalación
Windows `C:/Program Files/Git/cmd/git.exe` o Linux `/usr/bin/git`, sin buscar en PATH.
Otra ubicación requiere revisión, no una ruta arbitraria aportada por configuración.

## Validación y disponibilidad

Antes de distribuir: pruebas, calidad, inventario, comprobación de secretos y
carga manual en un perfil de prueba con credencial ficticia. Comprobar sesión,
acceso recordado, olvido, historial y preferencias sin llamar al endpoint.
Las credenciales nunca se incluyen en ZIP ni en la guía. En otro perfil se configuran
privadamente; no se copia el almacenamiento del navegador.

La Fase 2 permite **Recordar acceso en este computador** y **Olvidar acceso**.
La variante inicial solo tenía acceso temporal; esa limitación queda sustituida.
Los detalles
vigentes están en [la guía](instalacion-portable.md) y [persistencia](remember-demo-access.md).
Instalar no abre Azure: requiere backend habilitado, credencial aceptada y cuota
disponible. Mantener los controles cerrados durante empaquetado y pruebas locales.
El timeout del frontend permanece en 25 segundos; ante respuesta no confirmada no
reintentar automáticamente, porque el backend podría haber consumido una admisión.

La validación inicial del empaquetador usa fixtures sintéticos; no constituye todavía
una entrega final ni una nueva prueba funcional real.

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
