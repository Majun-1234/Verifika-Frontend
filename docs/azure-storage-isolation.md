# Aislamiento de almacenamiento de la variante Azure

Etapa preparatoria: no incorpora recordar acceso ni persiste credenciales en local.
El token mantiene la clave, formato y ciclo de vida de chrome.storage.session.

El worker Azure y el popup restringen local y session a TRUSTED_CONTEXTS antes
de usar el almacenamiento. El guardado actual del token tambien espera esa
restriccion. Un fallo impide la operacion; no se registran excepciones sensibles.

Los content scripts Azure solo pueden solicitar preferencias (auto-detect booleano
y sensibilidad low/medium/high) o agregar una entrada al historial. No pueden
leer el historial, seleccionar claves arbitrarias, borrar datos ni consultar tokens.
El worker valida el ID de extension, tab, frame principal y dominio HTTPS admitido.
Los append se serializan en el worker y mantienen el limite de 100 entradas.
El popup conserva lectura, borrado y visualizacion del historial. Los cambios de
preferencias se notifican sin retransmitir cambios de claves privadas.

La variante local conserva su acceso directo. No se cambian permisos del manifiesto,
el endpoint fijo, el flujo manual ni las solicitudes a proveedores.

Validacion manual comunicada por el usuario en Chrome con la compilacion temporal:
instalacion y popup correctos, historial visible inicialmente vacio, acceso directo
a local y session rechazado desde el contexto no confiable probado, lectura del
historial correcta desde el worker y mensaje VERIFIKA_AZURE_PREFERENCES aceptado
desde el content script con ok=true. No se ejecutaron verificaciones reales.

Limites de esa evidencia: no se inspeccionaron las propiedades exactas de las
preferencias devueltas; no se comprobaron manualmente historial con entradas ni
notificaciones de cambios. Esos flujos tienen pruebas simuladas, no una validacion
manual completa. verifika:preferences no es una clave utilizada: las preferencias
reales son verifika:auto-detect y verifika:sensitivity.

Ante un fallo al agregar historial, Azure muestra un error local saneado; fuera de
Azure se propaga el rechazo original. Las pruebas cubren ambos comportamientos.
Los documentos y ZIP de distribucion portable pendientes no forman parte de esta
etapa. No se incorpora la opcion Recordar acceso ni almacenamiento persistente
de credenciales.

Limites: TRUSTED_CONTEXTS no protege frente a quien controla el perfil o DevTools.
La serializacion cubre append concurrentes del worker; no introduce transacciones
con borrados simultaneos del popup ni garantias nuevas ante terminacion del worker.
