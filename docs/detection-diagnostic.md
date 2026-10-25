# Diagnóstico temporal de detección

Generar desde la raíz: `node scripts/build-extension-diagnostic.mjs`.
Pruebas simuladas: `node --test scripts/detection-diagnostic.test.mjs`.

Salida independiente: `dist-detection.local/`, ignorada por `*.local`.
No modifica los modos normal o local manual. No necesita backend ni Vite.

## Prueba manual

1. En `chrome://extensions`, deshabilitar las otras variantes de Verifika.
2. Activar modo desarrollador y cargar descomprimida **solo** `dist-detection.local`.
3. Recargar las pestañas sociales para retirar los scripts de las variantes anteriores.
4. En Instagram, Facebook, X y TikTok, comprobar el aviso
   «Diagnóstico local: solo detección». Desplazarse por el feed, abrir un perfil
   y entrar/salir de una publicación; esperar al menos 2,5 segundos por paso.
5. Observar detectadas, coincidencias del filtro, repetidas y último ciclo.
   Sin cambios del DOM, el último ciclo debe quedar en cero. Una navegación
   completa reinicia contadores; una navegación interna normalmente los conserva.
6. Abrir DevTools → Network, activar Preserve log, limpiar el registro y filtrar
   `api/verify` antes de navegar. No debe aparecer ninguna solicitud de Verifika.
   La propia red social seguirá haciendo sus solicitudes habituales.
7. Al finalizar, deshabilitar/eliminar esta variante y recargar las pestañas.

## Interpretación y límites

### Facebook experimental

Sólo en Facebook hay una estadística adicional que une los dos selectores de
mensaje y deduplica por identidad de nodo y huella temporal. Lee `innerText` y aplica
el filtro medio existente, sin verificar afirmaciones. «Detectadas» acumula candidatos
aceptados tras deduplicar; «Cumplen filtro» cuenta los aceptados que pasan el filtro;
«Último ciclo» cuenta los aceptados en ese ciclo. «Descartadas por huella reciente»
acumula candidatos nuevos o cambiados con contenido ya registrado en la ventana.
Un nodo intacto se omite sin incrementar ninguno de esos contadores.
No equivale a publicaciones únicas. Los genéricos mantienen su significado y no deben sumarse con Facebook:
un nodo podría pertenecer a ambos grupos.

Se evalúa exclusivamente el texto visible, posiblemente truncado. No se pulsa
«Ver más» ni se afirma que el mensaje esté completo. El último texto por nodo
se conserva sólo en un WeakMap de sesión, sin persistencia ni logs de contenido.
Antes de registrar un candidato se calcula SHA-256 normalizando sólo espacios y
saltos de línea, sin alterar palabras, puntuación o mayúsculas. La caché conserva
hasta 500 huellas durante 10 minutos desde su primer registro (reloj monotónico).
Los duplicados no renuevan el plazo. Al llenarse, se expulsa la entrada más antigua;
por tanto, un contenido expulsado puede volver a contarse antes de diez minutos.
La limpieza se hace durante los ciclos existentes, sin otro temporizador.
El procesamiento asíncrono es secuencial y omite ciclos de Facebook solapados.
Al expirar una huella, un nodo recreado o cambiado puede volver a ser candidato;
la expiración no fuerza a reevaluar un nodo intacto del WeakMap.
Publicaciones distintas con texto normalizado idéntico comparten esta exclusión
temporal. Recargar, cerrar la pestaña o abrir otra crea un estado independiente.
No se persisten textos ni huellas. Instagram, X, TikTok y el detector genérico no
utilizan esta caché experimental.
Los contadores de selectores que siguen debajo continúan contando elementos
actuales sin leer texto ni alimentar las estadísticas.

En Facebook y TikTok aparece además una sección de **selectores candidatos**:
dos atributos de mensaje de Facebook y tres atributos `data-e2e` de TikTok.
Cada cifra es el número actual de elementos coincidentes, incluso vacíos u ocultos;
no es acumulativa ni confirma que sean descripciones. Un mismo nodo puede coincidir
con más de un selector. Sólo se consulta `querySelectorAll(...).length`, sin leer
su texto. Estos contadores no alimentan las estadísticas de detección o filtro.
Se actualizan en el ciclo existente de 2500 ms, sin observadores adicionales.
En Instagram y X esta sección permanece oculta.

Se reutilizan sin cambios `findNewPosts` y `looksSuspicious`, sensibilidad media,
con un ciclo cada 2500 ms. Se cuentan detecciones de elementos nuevos o con texto
cambiado, **no publicaciones únicas ni visibles**. Selectores genéricos pueden
omitir publicaciones o incluir contenedores anidados; un cero también es un
resultado útil del diagnóstico. Cumplir el filtro no significa que algo sea falso.

El WeakMap original conserva temporalmente el último texto por nodo; no se escribe
en disco, consola ni almacenamiento del navegador. Las últimas 2000 huellas SHA-256
en memoria reconocen texto exactamente idéntico en otros nodos. Esas repeticiones
se cuentan explícitamente; cambios de espacios/contenido no se consideran iguales.
No se muestran ni persisten textos o huellas. La comprobación de visibilidad real
en cada plataforma requiere la prueba manual.

## Aislamiento

La entrada separada importa únicamente el contador, el detector y el filtro.
El build rechaza módulos fuera de esa lista y revisa la salida para referencias
de red/verificación/almacenamiento. No copia `public/`, popup, service worker,
iconos ni recursos remotos. El manifiesto no solicita storage, host_permissions
ni background. La CSP adicional no sustituye este aislamiento por código: los
content scripts no quedan protegidos por extension_pages de la misma manera.
No existe interfaz manual, resultado simulado ni invocación de `verifyClaim`.

No debe probarse con otra variante activa: sus scripts podrían enviar solicitudes
independientemente de este diagnóstico.
