# Extensión portátil: demostración Azure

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
   por el responsable → Guardar en sesión. No se recupera ni muestra el valor guardado.
6. Recargar una pestaña HTTPS de Facebook, Instagram, X/Twitter o TikTok. Seleccionar
   entre 10 y 50000 caracteres y pulsar **Verificar selección**. El botón flotante
   también usa la selección manual. No hay verificación automática ni detección
   periódica de candidatos Facebook en esta variante.
7. Al terminar, usar **Eliminar credencial** y cerrar el navegador. Eliminarla no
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
- Credencial solo en `chrome.storage.session`, acceso TRUSTED_CONTEXTS. El campo
  del popup se vacía después de guardar/eliminar. No se usa local/sync para ella.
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
La credencial ficticia fue eliminada. Queda pendiente una verificación autorizada con
la demostración habilitada. Los pipelines no se modifican
en esta fase: el build Azure debe ejecutarse explícitamente.
