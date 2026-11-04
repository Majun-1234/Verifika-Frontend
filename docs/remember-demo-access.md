# Acceso opcional recordado (variante Azure)

En el popup, introduce la credencial privada y pulsa **Guardar acceso**. Sin marcar
**Recordar acceso en este computador**, permanece únicamente en `storage.session`.
Marcando la opción queda únicamente en `storage.local`. Para cambiar de modalidad,
introduce de nuevo la credencial, selecciona la opción y guarda. No se muestra ni
se rellena automáticamente el valor. Las credenciales de sesión anteriores siguen
funcionando, sin migración automática.

**Olvidar acceso** elimina ambas copias; no revoca la credencial del servidor ni
cancela una solicitud ya enviada. No recuerdes acceso en computadores compartidos.
El almacenamiento local pertenece al perfil Chrome y no es una caja fuerte.
La sesión termina al cerrar el navegador o recargar/deshabilitar la extensión.

El worker restringe ambas áreas a `TRUSTED_CONTEXTS`, serializa las operaciones y
acepta gestión únicamente desde el popup propio. Los mensajes solo devuelven la
modalidad, nunca la credencial. Las preferencias e historial conservan sus claves
y permisos limitados. El Bearer sigue enviándose exclusivamente al HTTPS fijo.

Chrome no ofrece una transacción entre ambas áreas. Se eliminan las dos copias
antes de guardar una nueva. Si ocurre un fallo, no se confirma éxito: el worker
bloquea el uso hasta un guardado u olvido confirmado. Ante ese error, reintenta
**Olvidar acceso**; no asumas eliminación. El bloqueo de incertidumbre es en memoria;
tras reiniciar el worker se vuelve a leer el estado real, rechazando dos copias
simultáneas o valores inválidos. Un fallo de almacenamiento puede requerir eliminar
la extensión para borrar sus datos. No hay recuperación automática ni reintentos
de solicitudes al backend.

Validación manual pendiente en una instalación separada: credencial ficticia,
guardar en ambos modos, cerrar/abrir navegador y olvidar. No sustituir la carpeta
temporal usada durante la presentación. Las pruebas automatizadas usan datos
sintéticos y fetch simulado; no activan Azure ni proveedores. No se añaden secretos
a compilaciones ni se cambia la variante local.
