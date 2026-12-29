# Ficha para las tiendas

Versión para publicar: **1.1.0**.

Textos listos para copiar en el panel de Chrome Web Store. Las imágenes están en `tienda/imagenes/`.

## Datos básicos

| Campo | Valor |
|---|---|
| Nombre | compaz |
| Resumen (sale del manifiesto) | Concéntrate un rato y descansa sin culpa. Bloquea distracciones durante tus sesiones. |
| Categoría | Productividad → Flujo de trabajo y planificación |
| Idioma | Español |
| Ícono | `public/icons/marca-128.png` |
| Política de privacidad | URL pública con el texto de `docs/06-privacidad.md` |

## Descripción

> compaz te acompaña a concentrarte un rato y después descansar sin culpa.
>
> Eliges cuánto tiempo quieres dedicar hoy y empiezas con un clic. Mientras dura la sesión, los sitios que te distraen quedan en pausa. Al terminar, tienes tu recreo y una pieza nueva para tu colección.
>
> CÓMO FUNCIONA
> • Un clic para empezar: sesiones de 25, 50 o 90 minutos, o a tu medida, siempre con su recreo.
> • Los sitios que tú elijas se cambian por una pantalla tranquila con el tiempo que falta.
> • Al terminar la sesión se liberan solos y vuelves a donde ibas.
>
> UN MODO ENFOQUE QUE ES TUYO
> • Una pantalla completa de dos colores, con la hora y figuras grandes que mueves, giras y desarmas.
> • Durante la sesión queda quieta y suave. La salida siempre está a la vista.
>
> UNA COLECCIÓN SIN PRESIÓN
> • Cada sesión completa trae una pieza: gatitos de gala, pájaros de circo, músicos de teatro.
> • Las acomodas en sus escenas. Nada se pierde y no hay rachas, puntos ni comparaciones.
>
> MÚSICA SUAVE, SI QUIERES
> • Pistas tranquilas en bucle, hechas para compaz. Vienen apagadas. Si las enciendes, te acompañan en tus sesiones y mientras tengas compaz abierto.
>
> NUNCA ATRAPADO
> • Puedes posponer o terminar cuando lo necesites, sin castigos.
> • Si quieres un empujón extra, el modo estricto agrega una espera corta. Se apaga con un interruptor.
>
> PRIVADO Y GRATIS
> • Sin cuentas, sin anuncios y sin rastreo. Tus datos viven en tu navegador.
> • Si quieres, tu colección viaja entre tus equipos con la sincronización de tu navegador.

## Prácticas de privacidad

**Propósito único**

> Ayudar a la persona a concentrarse durante un tiempo elegido por ella: bloquea los sitios que eligió mientras dura la sesión y la acompaña con un reloj, un recreo y una colección al terminar.

**Justificación de permisos**

| Permiso | Texto |
|---|---|
| `storage` | Guarda en el navegador los ajustes, la sesión en curso, el historial breve de sesiones y la colección. |
| `alarms` | Termina la sesión y el recreo a la hora correcta y actualiza los minutos que faltan en el ícono. |
| `notifications` | Avisa cuando termina la sesión o el recreo, y cuando la persona pidió retomar más tarde. |
| `offscreen` | Reproduce la música suave durante la sesión o mientras haya una página de la extensión abierta, solo si la persona la encendió. Se cierra al terminar. |
| `declarativeNetRequestWithHostAccess` | Durante una sesión, reemplaza los sitios elegidos por la pantalla de calma de la extensión. No lee ni modifica el contenido de las páginas. |
| Acceso a sitios (TikTok, Instagram, YouTube, Twitch) | Son los sitios que se bloquean por defecto; redirigirlos durante una sesión necesita acceso a ellos. La lista se puede editar. |
| Acceso opcional a otros sitios | Solo se pide si la persona agrega otro sitio a su lista, y solo para ese sitio. |

**Código remoto:** No. Todo el código viene en el paquete.

**Uso de datos:** no marcar ninguna categoría, porque nada se envía a compaz ni a terceros. Marcar las tres declaraciones
(no se venden, no se usan para otros fines y no se usan para evaluar crédito).

## Imágenes

| Archivo | Uso |
|---|---|
| `captura-1.png` a `captura-5.png` | Capturas, 1280 × 800, en ese orden |
| `promo-pequena.png` | Mosaico promocional pequeño, 440 × 280 |
| `promo-grande.png` | Imagen de marquesina, 1400 × 560 (opcional) |

## Antes de publicar

1. Crear la cuenta de desarrollador (tiene un pago único) y verificar el correo de contacto.
2. Comprobar que la política abre sin iniciar sesión:
   `https://github.com/Carturite/compas/blob/main/docs/06-privacidad.md` (cuando esta rama llegue a `main`).
3. `npm run package` y subir `paquetes/compaz-1.1.0-chrome.zip`.
4. Copiar los textos de esta ficha y subir las imágenes.
5. Al aprobarse, instalar desde la tienda y hacer una sesión corta de prueba. El ID cambia: la colección de la versión
   de desarrollo no pasa a la de la tienda.
