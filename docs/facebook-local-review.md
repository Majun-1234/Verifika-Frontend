# Facebook: candidatos y confirmación manual

Construir con `npm run build:extension:local`; cargar sólo `dist-extension.local`
y deshabilitar las otras variantes antes de recargar Facebook.
La extensión principal también ofrece este flujo: `npm run build:extension`,
salida `dist`. No cargar ambas simultáneamente.

La detección local consulta cada 2,5 segundos los dos atributos de mensaje ya
probados. Usa el filtro medio y la caché experimental SHA-256 de 10 minutos/500
huellas, sin persistencia. Detectar NO significa verificar. Se mantienen hasta
20 candidatos pendientes en memoria para limitar retención de texto; el exceso
no se encola, y su huella sigue su plazo normal. Una recarga reinicia el estado.
Las otras plataformas conservan la selección manual y no programan este detector.

«Revisar texto detectado en Facebook» abre una captura textual, sin red. El aviso
indica que puede estar incompleta. No se pulsa «Ver más». Si el usuario amplía la
publicación, debe descartar la captura y seleccionar manualmente el texto actualizado.
Revisar y descartar candidatos no envía solicitudes. Sólo la acción explícita del
usuario «Verificar este texto» inicia un intento: la variante local utiliza el
puente HTTP mediante el service worker y la extensión principal utiliza
`verifyClaim()` directamente. En ambos casos se requiere esa confirmación manual
y no se reintenta automáticamente.
Un error no convierte al candidato en verificado. El resultado/error se presenta
mediante el flujo ya existente de ContentApp; los resultados exitosos conservan
el comportamiento previo del historial. Los candidatos no se guardan allí.

«Verificar selección» y el escudo conservan sus acciones manuales anteriores y
también pueden iniciar una solicitud. Si el backend está activo y tiene claves,
esas acciones podrían consumir proveedores reales. La compilación principal utiliza
su URL de backend configurada; no se ha cambiado a loopback. Para comprobar sólo la interfaz,
no pulsar acciones de verificación ni iniciar el backend.

Validación automatizada sin red:
`node --test scripts/detection-diagnostic.test.mjs scripts/facebook-local-review.test.mjs scripts/facebook-main-flow.test.mjs`.
La compilación principal excluye Facebook del intervalo genérico que llama a
`verifyClaim`. La detección para revisión sigue activa independientemente de
AUTO_DETECT, que conserva su significado en las otras plataformas. La selección
manual de Facebook también está disponible en la principal. El diagnóstico no
importa este componente ni el controlador de confirmación.

Para deshabilitar completamente Verifika, desactivar la extensión en
`chrome://extensions` y recargar las pestañas abiertas. No existe un interruptor
general nuevo ni almacenamiento adicional. Para una prueba sin solicitudes de la
principal, cerrar previamente las pestañas de otras redes (su escaneo automático
existente se conserva), cargar sólo `dist`, abrir Facebook y probar revisar y
descartar con AUTO_DETECT tanto activado como desactivado. No pulsar «Verificar
este texto», «Verificar selección» ni el escudo. Comprobar en Network que no
aparecen solicitudes a `/api/verify`. La comprobación de Chrome es manual y no
forma parte de las pruebas simuladas.
