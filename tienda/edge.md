# Ficha para Microsoft Edge

Lo que cambia respecto de `ficha.md`. Las descripciones y las capturas son las mismas.
Requisitos leídos el 30 de diciembre de 2026 en la
[guía de publicación de Microsoft](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension).

## Datos básicos

| Campo | Valor |
|---|---|
| Paquete | `paquetes/compaz-<versión>-chrome.zip`, el mismo de Chrome |
| Nombre y descripción corta | Salen del paquete, en cada idioma |
| Categoría | Productividad |
| Visibilidad | Pública, en todos los mercados |
| Sitio web | `https://github.com/Carturite/compas` |
| Contacto de soporte | El correo de "Escríbenos" |
| Política de privacidad | `https://github.com/Carturite/compas/blob/main/docs/06-privacidad.md` |
| Contenido para adultos | No |

## Por idioma

Edge detecta cinco: español, inglés, francés, portugués (Brasil) y portugués (Portugal). Cada uno necesita su descripción (entre
250 y 10 000 caracteres) y su logo. Portugal lleva los mismos textos e imágenes que Brasil. "Duplicate" copia una imagen a los
demás idiomas.

| Campo | Archivo |
|---|---|
| Descripción | La de `ficha.md` en ese idioma |
| Logo (300 × 300) | `imagenes/logo-300.png` |
| Capturas (1280 × 800, hasta seis) | `imagenes/<idioma>/captura-1.png` a `captura-5.png` |
| Mosaico pequeño (440 × 280) | `imagenes/promo-pequena.png` |
| Mosaico grande (1400 × 560, opcional) | `imagenes/promo-grande.png` en español, `imagenes/en/promo-grande.png` en inglés |

**Términos de búsqueda** (hasta siete por idioma, 30 caracteres cada uno y 21 palabras en total):

| Idioma | Términos |
|---|---|
| Español | concentración, bloquear sitios, temporizador pomodoro, estudiar, distracciones, enfoque, pausas |
| Inglés | focus timer, block websites, pomodoro, study, distractions, site blocker, breaks |
| Portugués | concentração, bloquear sites, temporizador pomodoro, estudar, distrações, foco, pausas |
| Francés | concentration, bloquer des sites, minuteur pomodoro, étudier, distractions, pauses |

## Privacidad

En inglés, para quien revisa.

**Single purpose**

> Helps people focus for a time they choose: it blocks the sites they picked while the session lasts, and keeps them company with a clock, a break and a collection when it ends.

| Permission | Justification |
|---|---|
| `storage` | Keeps the settings, the current session, a short session history and the collection in the browser. |
| `alarms` | Ends the session and the break on time, and updates the minutes left on the icon. |
| `notifications` | Tells the person when a session or a break ends, and when they asked to be reminded later. |
| `offscreen` | Plays the soft music during a session, or while a page of the extension is open, only if the person turned it on. It closes when it ends. |
| `declarativeNetRequestWithHostAccess` | During a session, replaces the chosen sites with the calm screen of the extension. It does not read or change page content. |
| Host access (TikTok, Instagram, YouTube, Twitch) | These are the sites blocked by default; redirecting them during a session needs access to them. The list can be edited. |
| Optional host access | Asked only when the person adds another site, and only for that site. |

**Remote code:** No. All the code is in the package.

**Uso de datos:** lo mismo que en `ficha.md`, y tiene que coincidir con la política de privacidad.

## Notes for certification

> No account or sign-in is needed. compaz follows the language of the browser: English, Spanish, Portuguese or French.
>
> To try it:
> 1. Open the popup, choose a time for today and press Start.
> 2. Open youtube.com: a calm screen appears instead, with the minutes left.
> 3. Press "I need to leave" and then "End session": the site is available again.
>
> For a quick full session, open Settings, choose "Your own" as the type of session and set 5 minutes, the shortest one.
> Everything is stored in the browser. Nothing is sent to any server of ours.

## Antes de publicar

1. Probar el paquete en Edge: `edge://extensions` → "Modo de desarrollador" → "Cargar desempaquetada" →
   `paquetes/compaz-<versión>-chrome/`. Hacer una sesión corta, con música, un sitio bloqueado y el aviso del final.
2. Crear la cuenta en [Partner Center](https://partner.microsoft.com/dashboard/microsoftedge/public/login). Es gratis, pero pide una
   cuenta personal de Microsoft: las de trabajo o estudio no sirven. El país y el tipo de cuenta (Individual) no se pueden cambiar
   después.
3. `npm run package`, subir el zip y comprobar que aparecen los cinco idiomas.
4. Copiar los textos, subir las imágenes y enviar. La revisión puede tardar hasta siete días hábiles.
5. Al aprobarse, instalar desde la tienda y hacer una sesión corta. El ID es distinto al de Chrome, y la colección no pasa de un
   navegador al otro.
