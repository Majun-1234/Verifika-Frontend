# Verifika: instalación en Chrome

Necesitas Chrome actualizado, conexión a Internet y autorización para instalar
extensiones. No necesitas Node.js, VS Code, Azure CLI ni descargar repositorios.
Si el computador pertenece a una institución y bloquea el modo desarrollador,
solicita ayuda a su encargado; no intentes saltar esa restricción.

## Instalar

1. Recibe del responsable el ZIP de Verifika y esta guía. La credencial se entrega
   por separado y de forma privada: nunca viene dentro del paquete.
2. Haz clic derecho en el ZIP y elige **Extraer todo**. Guarda la carpeta en una
   ubicación permanente. No la borres ni la muevas mientras uses la extensión.
3. Abre Chrome y escribe `chrome://extensions` en la barra de direcciones.
4. Activa **Modo desarrollador**, pulsa **Cargar descomprimida** y selecciona la
   carpeta extraída que contiene `manifest.json`, no el ZIP.
5. En el botón de extensiones de Chrome (pieza de rompecabezas), fija Verifika
   para tenerla a mano. Desactiva otras versiones de Verifika si las tienes.

## Configurar y usar

1. Abre Verifika, entra en **Configuración** y localiza **Demostración Azure**.
2. Pega la credencial privada entregada por el responsable y pulsa **Guardar
   acceso**. Son exactamente 43 caracteres; no añadas espacios ni la palabra
   `Bearer`. No introduzcas contraseñas personales ni claves de otros servicios.
   Sin marcar **Recordar acceso en este computador**, solo dura durante la sesión.
   Márcalo únicamente en un computador y perfil propios: permite conservarla al
   reiniciar Chrome. Nunca recuerdes el acceso en un computador compartido.
3. Abre o recarga Facebook, Instagram, X/Twitter o TikTok. Inicia sesión en esa
   plataforma si lo requiere. Verifika no funciona en todas las páginas web.
4. Activa la detección automática en Configuración. Las publicaciones visibles
   elegibles se analizan tras dos segundos continuos; no se verifican todas.
5. La primera publicación elegible comprueba el acceso mediante una solicitud real.
   Una credencial guardada no confirma aceptación del servidor. Se envía el texto
   al backend y sus proveedores: evita usarlo sobre contenido privado.
6. Consulta las alertas con el icono flotante y revisa fuentes e historial.
   Ante errores se suspende el escaneo sin reintentos. Revisa acceso y cuota antes
   de pulsar **Reactivar escaneo** o desactivar/activar la preferencia.
   Cancelar no garantiza evitar consumo. La espera máxima de red es de 70 segundos.
   Los contadores técnicos están ocultos en la distribución normal.

El servicio debe estar habilitado por el responsable, la credencial vigente y la
cuota disponible. Instalar la extensión no activa el servicio. La cuota se comparte
entre los usuarios de la demostración.

## Si aparece un problema

- **Sin credencial / credencial no válida:** revisa la credencial con el responsable.
- **Demostración cerrada:** la instalación puede estar correcta; pide al responsable
  que confirme la disponibilidad. No cambies configuraciones del computador.
- **Cuota agotada u operación en curso:** espera las instrucciones del responsable.
- **Respuesta no confirmada:** no repitas inmediatamente; la solicitud puede seguir
  procesándose y haber consumido cuota.
- **No aparece la interfaz:** recarga una página compatible y comprueba que Verifika
  esté habilitada y tenga acceso al sitio en Chrome.

Al terminar en un computador compartido, pulsa **Olvidar acceso** y confirma el
estado **Sin credencial**. Esto elimina el acceso temporal y recordado. La credencial
temporal se pierde al reiniciar Chrome, recargar, deshabilitar o actualizar la
extensión. El acceso recordado permanece en el perfil hasta olvidarlo o desinstalar.
Los textos y resultados pueden permanecer en el historial
local de Verifika: bórralo también si utilizaste un computador compartido.

Esta distribución se actualiza manualmente; no recibe actualizaciones de Chrome
Web Store. Para desinstalarla, entra en `chrome://extensions` y pulsa **Quitar**.

## Actualizar y reconocer la entrega

Todas las entregas iniciales muestran versión **0.1.0**. El archivo externo
`portable-manifest.json` identifica el commit, el paquete y su SHA-256; conserva
ese archivo junto con el ZIP y esta guía. No contiene credenciales. El responsable
puede comprobar su integridad; el hash no sustituye recibirlo por un canal confiable.

Para actualizar, pide al responsable una entrega validada. No desinstales ni uses
otra carpeta o perfil si quieres conservar historial, preferencias y acceso recordado.
Con la demostración cerrada, conserva una copia de los archivos anteriores, sustituye
el contenido de la misma carpeta de instalación y pulsa **Recargar** en
`chrome://extensions`. Verifica que el ID de la extensión sea el mismo y recarga las
páginas abiertas. La credencial temporal deberá introducirse de nuevo privadamente.
Si el ID cambia, detente: Chrome trata esa instalación como otra extensión.

Una instalación en otro computador o perfil comienza sin credencial ni historial.
No copies el perfil de Chrome ni archivos de almacenamiento. Chrome debe estar
actualizado (mínimo declarado: 112) y permitir extensiones descomprimidas. Un CRX no
es necesario ni evita las políticas del computador administrado.
