# Solución

> Estado: borrador para revisión.

## Plataforma

- **Chrome Manifest V3**, compatible con navegadores Chromium.
- **Firefox 128+** con el mismo código: `npm run build` genera además `dist-firefox/`, que solo cambia el manifiesto
  (`background.scripts` en vez de `service_worker`, `browser_specific_settings.gecko.id` en vez de `key`,
  y `data_collection_permissions: none`). Las APIs `chrome.*` que usamos existen en Firefox con el mismo nombre.

## Piezas

| Pieza | Responsabilidad |
|---|---|
| `core/` | Lógica pura: máquina de estados, cálculo de tiempos y recompensas. Sin APIs del navegador. |
| `background/` | Service worker: alarmas (`chrome.alarms`), reglas de bloqueo (`declarativeNetRequest`), ícono. |
| `popup/` | La pantalla principal: estado + un botón. |
| `blocked/` | Pantalla que se ve al entrar a un sitio bloqueado. |
| `screen/` | La pantalla: el fondo activo en grande, con la hora, la brújula y las figuras que se mueven, y la colección en su panel. |
| `offscreen/` | Página oculta que hace sonar la música en Chrome. |
| `options/` | Ajustes: fondos, tiempo diario, tipo de sesión, lista de sitios, modo estricto y contacto por correo. |
| `platform/` | Adaptadores a APIs del navegador (storage, alarms, reglas). Permite testear `core/` y reutilizarlo en la etapa 2. |

`core/` no conoce el navegador. Eso permite testearlo sin navegador y llevarlo a la app de escritorio.

## Estados

```
inactivo ──empezar──▶ enfoque ──termina──▶ recreo ──termina──▶ inactivo
              ▲          │                    │
              │       cancelar            (usar recompensa
              │          ▼                 cuando quiera)
              └── espera (solo modo estricto)
```

- `inactivo`: nada bloqueado.
- `enfoque`: sitios bloqueados, cuenta regresiva.
- `recreo`: sitios desbloqueados durante el tiempo ganado.
- `espera`: solo con modo estricto al cancelar; termina sola y vuelve a `inactivo`.

Posponer = mover la sesión a más tarde sin penalización.

**Los minutos siempre suman.** Al cancelar o posponer, los minutos enteros van al historial y cuentan para el día. Lo que falta
queda en `AppData.pending` (tipo, minutos y cuántos van), solo en ese equipo y por ese día. `start` sigue desde ahí si el tipo y la
duración elegidos son los mismos (`resumable`); con `fresh` empieza una entera. Al completarla se anotan solo los minutos que
faltaban, así nada se cuenta dos veces, y vale como cualquier otra: figurita, barra y recreo completo.

## Tiempos por defecto (ajustables)

Basados en ciclos conocidos de concentración (Pomodoro y bloques largos), siempre con descanso:

| Perfil | Enfoque | Recreo ganado |
|---|---|---|
| Suave (por defecto) | 25 min | 5 min |
| Medio | 50 min | 10 min |
| Profundo | 90 min | 20 min (máximo de enfoque continuo) |
| A tu medida | de 5 a 90 min | de 5 a 30 min; se propone cerca de un quinto del enfoque |

En ajustes cada perfil se elige por su dibujo: un anillo abierto, más grande cuanto más larga la sesión, con el recreo en la abertura.

- El tiempo diario se reparte en sesiones del perfil elegido. Se ofrecen 1, 2, 3 y 4 horas, igual que al empezar, u otro en minutos.
- **A tu medida** (`own` en `core/config.ts`): con menos de 15 min, ajustes dice con amabilidad que es más para probar, sin
  impedirlo. La sesión guarda sus minutos al empezar, así cambiar ajustes a la mitad no la altera. No recibe sugerencias.
- **Ajuste gradual:** si la persona cancela seguido, se sugiere bajar de perfil;
  si completa varias seguidas sin problema, se sugiere subir. Siempre como sugerencia, nunca automático.

## Escenas y personajes (tablero de piezas)

- **Escenas y colección:** cada fondo es una escena dibujada con su elenco (el jardín con gatitos, el circo con pájaros,
  el teatro con músicos y utilería…), pero las piezas son una sola colección y se pueden poner en cualquier escena.
  **Cada pieza se pone una vez en cada escena:** guarda un lugar por escena (`Piece.spots`), y la colección
  muestra, en cada escena, las piezas que aún no están en ella. Ponerla en el teatro no la saca del jardín.
- **Premios:** cada sesión completa sortea primero el tipo, con la misma probabilidad (objeto, personaje o personaje que
  parpadea; `tipo` en `escena.json`) y luego una pieza de ese tipo, de cualquier escena aunque su fondo siga cerrado.
  Pueden repetirse (cada repetida es una pieza más), pero si la última fue repetida y falta alguna, la siguiente es una
  de las que faltan (`nextReward`). Se guardan hasta 400; con ese tope lleno solo llegan las que faltan.
  Llega a la última escena elegida como fondo (`Settings.scene`, sincronizado); si no hay lugar, o todavía no hay escenas, espera en la colección.
- **Fondo activo** (`Settings.background`, sincronizado; `core/backgrounds.ts`): el id de un diseño de dos colores o de una escena.
  Elegir una escena también cambia `Settings.scene`. `mountActive` lo dibuja en el popup; un diseño, como un solo trazo SVG
  (`designSvg`, `evenodd`). Datos de antes usan su escena como fondo.
- **Barra y regalos** (`core/gifts.ts`, puro): la barra mide 100 puntos. Suman 10 cada primera vez, 5 cada sitio nuevo y 25 cada
  sesión completa. No se guarda un total: se calcula de `AppData.progress` (`done`, lo ya probado; `since`, desde cuándo cuentan las
  sesiones; `given`, regalos dados; `scenes` y `tracks`, fondos y pistas abiertos y qué regalo los trajo) y de las piezas que trajeron las sesiones. Como todo eso solo crece,
  la barra no baja y dos equipos se juntan sin repetir regalos.
  - `noteChanges` compara los ajustes antes y después de cada cambio de la persona; lo que solo ve una página (abrir Pantalla o la
    colección, pantalla completa, mover figuras) llega con el mensaje `tried`. Un sitio se recuerda por una marca corta, no por su
    nombre; los que vienen de fábrica no suman.
  - `giveGifts` da lo que esté listo, nunca durante una sesión ni una espera: el siguiente fondo cerrado y 3 premios: piezas (`g<n>-<i>`),
    que esperan en la colección y no suman a la barra, y en la mitad de los regalos una pista cerrada en lugar de una pieza.
  - **Escenas:** ninguna viene abierta; se empieza en Franjas y los regalos las abren en orden (Jardín, Circo, Teatro). Quien ya
    tenía una posterior conserva el Jardín (`withFirst`), y donde ya hay una pieza puesta no se cierra.
  - **Datos de antes:** la barra parte en cero (`progressFrom`) y quien ya tenía un fondo abierto lo conserva; para eso queda `desbloqueo`. Lo
    mismo con la música (`tracksFrom`: las que se abrían con 0, 10 y 20 piezas).
  - **Dibujo** (`shared/gift.ts`, `gift.css`, `pixels.ts`): la barra avanza desde lo último que se vio en ese equipo
    (`platform/seen.ts`) y el regalo es un `<dialog>`: llega cerrado, se toca y se abre, una sola vez. Cuenta como visto recién al
    mostrar lo que trae: si se corta antes, vuelve. Los fondos nuevos llevan un punto hasta tocarlos (`shared/fresh.ts`). Con "Después" espera en la
    barra llena, sin volver a insistir, y se abre tocándola ahí. Los colores son los de la bandera LGBT, en pastel (`BRIGHT`).
    El popup y Pantalla pueden estar abiertos a la vez: es un solo regalo, y abrirlo o dejarlo en uno lo cierra en el otro (`onSeen`).
    Mientras siga cerrado, no se cuentan las medallas que trae. Con "reducir movimiento" no hay chispitas ni caídas.
- **Medallas** (`core/medals.ts`, puro): cada una es una regla sobre el historial y la barra; `AppData.medals` guarda cuándo llegó.
  Guardada la fecha, nada la quita. `giveMedals` las da en el fondo, nunca durante una sesión; la del recreo la da la máquina de
  estados cuando el descanso termina solo. Viajan en la sincronización (`m`) y al juntar equipos queda la primera fecha. Quien viene
  de antes recibe las que ya merecía, sin aviso. `shared/medal.ts` las cuenta una vez (popup, tarjeta del recreo o una frase en
  Pantalla) y `screen/medals.ts` las muestra en el panel (`#medallas`). `piezas` y `reloj` llegan con `tried`. Para `obra`, la página
  que empieza la sesión dice qué diseños están arreglados por la persona (`ownDesigns`, porque la composición vive en ese equipo) y
  la sesión lo recuerda (`own`): así llega aunque la página se cierre.
- **Lo que falta no se muestra:** ni en el panel (`reached`, `hasAny`) ni en Ajustes. Para verlo como en la tienda, el modo de prueba.
- **Una carpeta por escena** en `img/escenas/<id>/`: `fondo.png`, una o más hojas de personajes y `escena.json`:
  - `nombre`, `orden`, `desbloqueo` (personajes que lo abrían antes de los regalos), `fondo`, `hojas` (cada una con `archivo` y `celda`: cuántos píxeles de la hoja mide un cuadrito,
    así los personajes de una hoja mantienen su tamaño relativo). Opcionales por hoja: `papel` (hoja dibujada sobre
    pergamino, con marco y figuras juntas: si sigue opaca el script borra el pergamino, las líneas de la cuadrícula y el
    borde blanco tipo sticker, y separa las figuras más fino), `borrar` (rectángulos de la hoja que se limpian antes de
    recortar, como un adorno del marco pegado a una figura) y `cerrados` (la misma hoja con los ojos cerrados, para el
    parpadeo). Una hoja con pergamino se puede retocar a mano: se guarda transparente y el original queda en `originales/`.
  - `pisos`: superficies donde se paran los personajes, cada una con `cols` × `rows` celdas y sus 4 `esquinas` sobre el
    fondo (fondo-izquierda, fondo-derecha, frente-derecha, frente-izquierda, en píxeles de 1280 de ancho). El primero es
    el suelo principal. `bloqueadas`: celdas ocupadas por el decorado. `sobre`: el objeto que lo sostiene.
    Un `punto` (`[x, y]`) es un piso de 1 cuadrito: un gancho del árbol, del perchero, un nudo de cuerda. `suelo` es la fila
    de la imagen donde su objeto toca el suelo (la base del árbol, de la cuerda): de ahí salen su tamaño (el ancho de un
    cuadrito del piso principal a esa profundidad, igual hacia arriba) y su orden de dibujo. Con `piso` (id de otro piso,
    por ejemplo la plataforma bajo una cuerda) toma el tamaño exacto de ese piso. `celda` en px lo fuerza.
    `colgar`: los personajes que cuelgan (`cuelga`, como el perico) cuelgan de ahí en vez de pararse.
  - `objetos`: decorado recortado del fondo (polígono, `base` = fila donde toca el suelo, `llave` para limpiar
    lo que el contorno arrastra: `verde` quita todo lo verde; `pasto` y `madera` quitan ese fondo solo desde el borde hacia
    adentro, sin agujerear hojas ni flores). El contorno va pegado al dibujo: lo que sobre taparía a quien esté detrás. Es decorado que se vuelve a dibujar entre los personajes para tapar a los que están detrás.
  - `personajes`: id → `recorte` (`hoja.png#n`), `ancho` (1 a 3 cuadritos) y `nombre`; opcional `encima` (altura de su
    dibujo, 0 = arriba, donde puede pararse otro personaje: mesa, tambor, sombrero), `cuelga`, `escala` (si en la hoja
    lo dibujaron más grande o más chico que el resto, como la bailarina del jardín, 0,75), `tipo: "objeto"` (para el
    sorteo de premios), `capa` (`detras` o `delante`: no ocupa lugar, ver abajo) y `apoyo` (altura del dibujo que
    descansa sobre su casilla, 0 = arriba, 1 = abajo por defecto: las alfombras, 0,5, se apoyan en su mitad).
- **`scripts/escenas.py`** (herramienta, necesita Pillow; la extensión no tiene dependencias) recorta los personajes,
  limpia el halo casi invisible del recorte de fondo, recorta los objetos, achica todo a WebP en `public/escenas/<id>/`
  y genera `src/core/scenes.gen.ts`. Con `--check` deja `_recortes.png` (recortes numerados) y `_vista.png` (pisos y
  objetos dibujados sobre el fondo). Una escena sin pisos se recorta pero no entra a la extensión.
- **Calibrador** (`python scripts/escenas.py --calibrar`, `scripts/calibrador.html`, solo en 127.0.0.1): clic en las
  esquinas de cada piso, contorno de los objetos, nombre y ancho de cada recorte, y "Probar" para ver el tamaño real sobre
  los pisos. "Guardar" escribe `escena.json` y regenera todo. Cómo pedir las imágenes: `05-escenas.md`.
- **Núcleo:** `core/scenes.ts` lee los datos generados. `core/board.ts` valida y ubica cada pieza en un piso de una escena
  (`Placement.scene`, sin `scene` = jardín; `Placement.floor`, sin `floor` = suelo principal; ambos viajan en la
  sincronización). Casi todo trabaja sobre una escena a la vez: `viewOf` muestra las piezas como están en esa escena
  (`Placed`, con su lugar o `null` = fuera de la escena) y `withView` guarda la vista de vuelta. Una pieza ocupa 1 a 3 cuadritos a lo
  ancho y una fila de fondo; su alto sale del dibujo (`sw`, `sh` en anchos de cuadrito), así un gatito que se estira ocupa
  una celda pero se ve alto. No se gira, se voltea (`flip`).
  **Tamaño** (`Placement.size`, 0,6 a 1,4 en pasos de 0,05; sin `size` = el suyo): cambia el dibujo y los cuadritos que ocupa
  (`shapeSize` redondea su ancho, mínimo 1). `adjustPiece` gira y cambia el tamaño en su lugar, y no hace nada si no cabe. Es
  propio de cada escena y viaja en la sincronización en una tabla aparte (`k`), que las versiones anteriores ignoran. Hoy casi todas ocupan 1 cuadrito; el cañón, las dos plataformas
  del circo y el trono 2, el arco del teatro 3. Todos los pájaros del circo ocupan 1.
- **No ocupa lugar** (`capa`): en el teatro, alfombras, arco, farol y atril con libro (`detras`), macetero y atril para
  hablar (`delante`); en el circo, cañón y diana (`detras`), varita, clavas, pelotitas y los dos carros (`delante`).
  Otros pueden ponerse en sus celdas; solo chocan con piezas de su misma capa. A la misma profundidad, las de `detras`
  se dibujan antes que todos y las de `delante` después; entre filas distintas sigue mandando la perspectiva, así el arco
  tapa solo a quienes están más atrás. Nadie se sube a ellas.
- **Uno encima de otro:** `Placement.on` = id de la pieza que lo sostiene (una sola por pieza, sin bucles). Solo suben
  personajes (parpadeen o no): nunca un objeto sobre otro ni algo con `capa`. Una pila de objetos guardada antes de esta
  regla deja al de arriba fuera de esa escena. No ocupa celdas:
  se dibuja parado a la altura `encima` de la base, a su escala, y se mueve con ella; si la base sale de la escena, también él.
- **Perspectiva:** cada piso se proyecta sobre el fondo con una homografía desde sus 4 esquinas (`core/perspective.ts`),
  así sirve igual para uno o dos puntos de fuga. Cada personaje se para cerca del borde delantero de sus celdas, con el
  ancho que esas celdas tienen a esa distancia, y todo (personajes y objetos) se dibuja de atrás hacia adelante según la
  fila donde toca el suelo. Un personaje sobre un piso elevado va justo después del objeto que lo sostiene.
  **El último dejado queda adelante:** a la misma profundidad (misma fila, mismo árbol, cuerda o perchero) manda el orden
  en que se dejaron (`Placement.z`, que también sincroniza); entre filas distintas sigue mandando la perspectiva.
- **Dibujo:** `shared/scene.ts` + `shared/board.ts` pintan la escena actual como SVG: nítida, en una franja
  de arriba del popup y en la pantalla completa; ajustes y el panel de la colección no la llevan detrás. En el popup, solo fuera de una sesión
  (`focus` y `waiting` no la dibujan, tampoco la pantalla de bloqueo); de fondo llena la pantalla (`slice`), al editar se ve entera
  (`meet`) con la cuadrícula de cada piso.
- **Compañero del popup:** `companionOf` (`core/board.ts`) elige uno de los personajes ganados según el día; los objetos no salen.
- **Parpadeo:** los personajes con hoja `cerrados` (los del teatro) llevan encima un parche con sus ojos cerrados
  (`<id>-ojos.webp`, solo el rectángulo que cambia; `blink` = dónde va, en fracciones del dibujo). Lo muestra solo CSS
  (`base.css`): invisible casi todo el ciclo y visible un instante (~150 ms) al final; cada uno con su ritmo (35 a 55 s)
  y su desfase sacados de su id, y uno de cada tres parpadea dos veces seguidas. Sin temporizadores en JavaScript; con
  "reducir movimiento" no se anima. En la rueda no parpadean.
- **Acomodar** (`screen/pieces.ts`): en la misma pantalla, el único lugar. El `<canvas>` de la hora y la brújula queda encima y
  recibe el puntero; lo que no es para una figura pasa a las piezas (`pieceUnder` mira a través de él). Una pieza se arrastra
  desde donde se tomó, de cuadro en cuadro, y se queda donde se ve; si no cabe, vuelve. Los cuadros solo se ven con una en la mano.
  Mientras tanto, las piezas donde puede subirse llevan un contorno blanco fino y la que está bajo el puntero uno grueso, tenue
  si no cabe (filtro SVG, sin animación); sigue resaltada aunque el puntero se corra un poco. La elegida lleva los puntos blancos.
  Teclado: Enter recorre figuras y piezas, flechas (`stepPiece` salta las ocupadas), + − 0, R voltear, P otro lugar (`placesFor`),
  S guardar abajo, Supr a la colección, Esc.
- **Abajo y en el panel:** abajo, las piezas guardadas de cada escena (`platform/shelf.ts`, `localStorage`, por equipo). Todo lo
  demás que no está en la escena está en la colección, el panel que abre + (`#drawer`), así nada se pierde. Al abrirse, los
  controles de abajo se corren (`--side`). Un toque pone la pieza cerca del centro, sin tapar a otras (`roomFor`); también se
  arrastra, y soltar una pieza en el panel la devuelve.
- **Rueda** (`shared/wheel.ts`): las filas de abajo, a ambos lados, y "Tus fondos" en ajustes, donde
  se arrastra, se desliza o se toca un vecino, y el que queda al medio es el elegido. Si no caben, giran en línea recta y se achican hacia el lado
  por donde salen; nada se desvanece.
- **Guardado:** no hay que confirmar. Cada cambio manda la disposición de esa escena al background (`saveBoard`), que la valida
  entera con `core/` (o no aplica nada); su respuesta es la que queda. Lo que llega mientras se mueve una pieza espera a que se suelte.
- **La colección** (`#drawer`, en `screen/pieces.ts`): lee `chapterOf` (cada pieza de un mundo y cuántas hay). Es la única, así
  que + está también en los fondos de dos colores; ahí solo se mira. `screen/tracks.ts` dibuja la música: tocar la pista elegida
  la pone o la pausa, y es el mismo ajuste que la nota de abajo; con la música apagada, las otras se pueden escuchar antes mientras el panel está abierto. Con `#coleccion` la pantalla abre el panel (ajustes) y con `#llegada` muestra a
  quien acaba de llegar (la pieza del recreo).
- **Aviso de lo nuevo** (`.new`): compara `earnedAt` con lo ya visto en cada mundo. Lo que la persona guarda o devuelve no es
  noticia. Si una pieza llegó de pie a la escena y nadie vio el recreo, la pantalla lo dice una vez al abrirse.
- **Una pieza que llega** (`shared/drop.ts` + `.drop` en `base.css`): cae y se asienta sobre su sombra, solo con CSS. Es la
  única celebración y se reutiliza donde haga falta; hoy, en el recreo; en el panel, lo nuevo usa la misma caída. `platform/seen.ts` recuerda en
  `localStorage` (por equipo, solo estético) qué se mostró ya en cada lugar, para que caiga una sola vez.
- Sin borrado ni pérdidas: cancelar o posponer no quita personajes. Las piezas de cuatro bloques de antes se convierten
  en gatitos del jardín al cargar o al sincronizar (mismo id, mismo gatito en todos los equipos).

## Pantalla

- **Fondo:** el activo. Los diseños se pintan en el `<canvas>`; una escena va detrás, en `.board-bg`, y encima solo la hora y la
  brújula, en un solo color plano. En una sesión la escena deja de parpadear y se le ponen los bordes, por debajo de la hora y la brújula;
  no pierde color, como sí los diseños.
- **Núcleo** (`core/poster.ts`): figuras, tamaños mínimos y máximos, composición inicial de cada diseño (`homeOf`), separar,
  volver y guardar. El centro es (0, 0) y siempre se ven al menos 1400 × 1000 unidades, así una composición cabe en
  cualquier ventana. Franjas y rayos miden mucho más que la pantalla: nunca se les ve el final.
- **Negativo:** un `<canvas>` pintado con `xor`: donde dos figuras se cruzan queda transparente y se ve el papel. El orden no
  cambia el dibujo; la última tocada queda adelante solo para tomarla primero.
- **Punto blanco** (`gripAt`): al lado del borde más cercano a donde se tomó la figura, siempre dentro de la pantalla.
- **La hora por partes** (`core/clock.ts`): cada letra es un lugar, no un dibujo: `hora/t/0` es el primer dígito y `hora/f/3/2` la
  tercera letra del mes. Una parte suelta es otra figura con ese camino como `id`, y lleva las letras que no estén en otra más
  suelta (`holderOf`). Así, cambien la hora, el día o la tipografía, cada una dice lo que le toca, centrada donde quedó. Si el día
  no tiene esa letra, no se dibuja y vuelve cuando la haya. `pieceAt` decide qué sale al tomarla, y al volver se junta con quien la
  tenía. `screen.ts` mide las letras; sus cajas (`Item.boxes`) no se guardan.
- **Guardado:** `localStorage`, por equipo y por fondo (`platform/poster.ts`); no se sincroniza, cada pantalla es distinta.
  Se recuerda también la forma de la pantalla donde se acomodó: en otra (la completa), `refit` lo muestra adaptado sin cambiar lo
  guardado. Sobre una escena, cada cosa sigue en su esquina; en un diseño solo entra lo que quedaría cortado.
- **Entre fondos:** `brought` junta lo guardado en los demás y ofrece lo que aquí no está; al sacarlo se copia a esta composición y
  en la suya sigue guardado. Fuera de su diseño, "volver a su lugar" y
  "todo a su lugar" lo quitan de ahí y lo dejan otra vez en el suyo, donde estaba (`sendHome`).
- Sin animación continua: solo se redibuja al tocar algo o cuando cambia el minuto.
- **Modo enfoque:** la página usa los mismos mensajes que el popup (`bindActions`, `leavingPanel`). La pantalla completa
  (`platform/fullscreen.ts`) se pide dentro del mismo clic, como exige el navegador; por eso no se puede abrir ya completa
  desde el popup. Si el navegador la niega, todo funciona igual en la ventana.
- **Bordes:** una capa CSS fija (`#edges`) con máscara radial; no recibe clics ni se anima.
- **Fin de sesión** (`shared/arrival.ts`, compartido con el popup): la pieza cae una vez, donde se vea primero. Si la pestaña
  está oculta, espera a que la persona vuelva.

## Paletas

- `Settings.palette` (sincronizado) es un id de `core/palette.ts`. Los colores viven solo en `shared/base.css`, un bloque
  `[data-palette]` por paleta; un test mide el contraste de cada una.
- **La letra de la hora** (`Settings.face`, `core/face.ts`) también es de la persona y viaja con la sincronización: la del equipo o
  una de cuatro libres (OFL). Los archivos están en `public/fuentes/` con su licencia, unos 65 KB en total, sacados sin cambios de los
  paquetes `@fontsource/*` 6.0 (juego latino, un solo grosor); no son dependencias. `screen.css` las declara y el lienzo espera a que
  la elegida esté lista antes de cambiar. Se cambia con el punto "A", que solo aparece con la hora elegida. Una letra más ancha se
  escribe un poco más chica, para que la hora ocupe siempre lo mismo.
- `shared/palette.ts`: basta importarlo. Pone `data-palette` en `<html>`, escucha los cambios y recuerda la última en
  `localStorage` para pintar de inmediato; hasta entonces la página está oculta. `onPalette` avisa a lo que CSS no alcanza: el
  `<canvas>`.
- **Sobre una escena** la hora y la brújula usan uno de los dos colores: `Settings.tone` (`ink` o `paper`, sincronizado). El botón
  avanza con `nextColour` (ocho pasos); sobre un diseño, con `nextPalette` (cuatro) y sin tocar `tone`.
- La barra del navegador no cambia: ahí el color dice el estado.

## Música

- **Partituras** (`core/music.ts`): cada pista son notas escritas en código, siempre iguales (azar con semilla). También decide
  qué pistas están abiertas (`trackSlots`) y qué debe sonar (`musicFor`: encendida, y con una página de Compaz abierta; una sesión sola no suena).
- **Sonido** (`platform/synth.ts`): Web Audio convierte las notas en un bucle de cerca de un minuto, en el propio equipo y una
  sola vez; después solo se repite. Empieza unos segundos antes del bucle para que los ecos del final ya suenen sobre el
  comienzo: la unión no se nota. Todas quedan con el mismo volumen. No hay archivos de audio.
- **Quién suena** (`platform/music.ts`): en Chrome, una página oculta (`chrome.offscreen`, permiso `offscreen`) que existe
  solo mientras hay música; el service worker le da las órdenes. Firefox no tiene esa API: ahí suena una de las páginas
  abiertas, y el manifiesto no lleva el permiso. El popup muestra su botón de música solo si hay una abierta.
- **Quién está abierto** (`platform/presence.ts`): Pantalla y Ajustes sostienen un candado compartido del navegador
  (`navigator.locks`) mientras viven; se suelta solo al cerrarlas. La página oculta espera a que no quede ninguno y despierta al
  service worker para que decida. Sin página oculta, otro candado deja sonar a una sola pestaña y pasa a la siguiente al cerrarla.
- **Volumen:** cada subida o bajada parte de lo que el propio reproductor calculó (`slide`), nunca de `gain.value`: Firefox no
  devuelve ahí lo que suena, y cada pista entraba a todo volumen.
- **Una sola fuente:** antes de sonar, `platform/player.ts` toma un turno del navegador (`navigator.locks`, `steal`) y la página que
  lo tenía se calla. Vale también para escuchar un tema desde la colección en dos pestañas.
- `musicOn` y `musicVolume` son de cada equipo y no se sincronizan; `music` (la pista) sí.

## Sincronización entre equipos

- Usa `chrome.storage.sync`: gratis, viaja con la cuenta de Chrome de la persona y no pasa por servidores nuestros.
  Si la sincronización de Chrome está apagada, se comporta como almacenamiento local.
- Se comparte: ajustes (menos el propio switch), historial (los tiempos) y piezas con su posición.
  El estado del reloj (sesión en curso) queda en cada equipo.
- Se escribe solo cuando lo compartido cambia: al **guardar el tablero**, al **guardar ajustes** y al **terminar una sesión**
  (recompensa + historial). Mover piezas en la pantalla se guarda y se comparte 0,8 s después del último cambio;
  si el navegador rechaza una escritura, queda en el equipo y viaja con la siguiente.
- Mezcla (`core/sync.ts`): historial y piezas se unen (nada ganado se pierde); ajustes y posiciones siguen la edición más reciente
  (`stamps`). Si al mezclar ambos lados aportaron algo, el resultado se comparte como edición nueva y los equipos convergen.
- Solo escribe cuando este equipo trae algo nuevo (una edición más reciente, piezas o sesiones que la copia compartida
  no tiene): diferencias de forma, como otro equipo con una versión anterior, nunca provocan escrituras en bucle.
- Formato compacto (v3: cada pieza con sus lugares, uno por escena; lee también v1 y v2) en trozos de ≤ 8 KB
  (`compaz:meta` + `compaz:0..n`); el total queda muy por debajo de los 100 KB del navegador.
- El manifiesto lleva `key` para que el ID de la extensión sea el mismo en todos los equipos: sin eso, cada carpeta
  descomprimida recibe otro ID y Chrome no comparte sus datos. Al publicar en la Chrome Web Store se usa el ID de la tienda
  (quitar `key` o reemplazarla por la de la tienda).
- Solo sincroniza entre navegadores con la misma cuenta y el mismo sistema de sincronización: Chrome ↔ Chrome
  (o Edge ↔ Edge). Brave usa su propia cadena de sincronización, que no es la cuenta de Google, así que Chrome ↔ Brave no comparte.

## Herramientas de desarrollo

- Después de compilar hay que **recargar la extensión** en `chrome://extensions`: si no, las páginas son nuevas pero el service worker
  sigue siendo el anterior y descarta los ajustes que no conoce (así se perdía la casilla de la música).
- En las compilaciones locales (`npm run build`, marca `DEV` en `platform/build.ts`) están abiertas todas las escenas y la
  colección tiene una pieza de cada tipo (`withCatalog`, ids `dev-…`). Esas piezas no se sincronizan ni cuentan para
  llenar la barra.
- **Modo de prueba** (Ajustes, solo en compilaciones locales): empieza una colección de cero, con botones para sumar un poquito,
  llenar la barra, completar una sesión, terminar el recreo o traer las medallas. La real se guarda aparte (`compaz:real`), sin tocarla, y vuelve igual con "Volver a mi
  colección". Mientras dura (`AppData.trial`) no se sincroniza nada y los fondos se ven cerrados, como en la tienda.

## Publicación

- `npm run package` crea en `paquetes/` un zip para Chrome (y Chromium) y otro para Firefox: el mismo código, sin herramientas
  de desarrollo y sin `key` (el ID lo da la tienda). Falla si la versión de `manifest.json` y `package.json` no coincide.
- El zip de Chrome también es el de Microsoft Edge. Su tienda reconoce los idiomas por las claves `extensionName` y
  `extensionDescription` de cada `_locales/<id>/messages.json`; el empaquetado falla si falta alguna.
- Los textos y las imágenes de las tiendas viven en `tienda/` (`ficha.md`, y `edge.md` con lo propio de Edge), y la política de privacidad en `docs/06-privacidad.md`.

## Datos

- `chrome.storage.local` para todo. Sin red, sin servidores de Compaz.
- `chrome.storage.sync` (opcional, activado por defecto, se apaga en ajustes) para compartir entre equipos; ver "Sincronización".
- Se guarda: configuración, estado actual, historial mínimo (sesiones completadas/canceladas por día) para el ajuste gradual,
  y las piezas ganadas con su posición. Datos anteriores al tablero reciben una pieza por cada sesión ya completada.
- El estado debe sobrevivir a que el service worker se duerma: todo tiempo se calcula desde timestamps guardados, nunca desde contadores en memoria.

## Bloqueo

- `declarativeNetRequest` con reglas dinámicas que redirigen a `blocked/`, guardando la URL original tras `#`.
- Se activan al entrar en `enfoque` (también en `espera`) y se quitan en `recreo`/`inactivo`.
- Las pestañas ya abiertas en un sitio bloqueado se mandan a la pantalla de bloqueo al empezar.
- Solo `blocked/blocked.html` es accesible desde la web (lo exige la redirección), y `frame-ancestors 'none'` impide que otra
  página la incruste para engañar a alguien y que cancele su sesión.
- Al terminar la sesión, la pantalla de bloqueo vuelve sola a la URL original. Por eso su botón Pantalla abre otra pestaña.

## Logo e ícono

- El logo es una brújula: un anillo abierto (la C de compaz) y una aguja de dos tonos que sale por la abertura, porque
  siempre hay una salida. Su único dibujo es `public/icons/brujula.svg`; `scripts/icons.mjs` saca de ahí todos los íconos.
- En las pantallas va pequeño junto al nombre (`brand()` en `shared/ui.ts`) y toma el color del texto.
- **Es también el reloj** (`compass()` en `shared/ui.ts`): la aguja parte casi una vuelta antes y llega a la abertura justo al
  terminar (`needleAngle` en `core/time.ts`). Al lado van solo los minutos, sin segundos.
- `marca-*.png` (brújula azul sobre su cuadro coral) es el ícono de la tienda, de la página de extensiones y de las pestañas.
  En la barra va la brújula sola, con el color de cada estado:

- Gris: inactivo. Azul: enfoque. Coral: recreo. Azul suave: espera. Son un poco distintos de los de las páginas para leerse
  igual en barras claras y oscuras. Badge con minutos restantes y una "m" (p. ej. `12m`), que baja cada minuto.

## Avisos

- Fin de sesión, fin de recreo y recordatorio al posponer.
- Tocar un aviso abre el popup (`chrome.action.openPopup`, Chrome 127+).
  Si no se puede (versión anterior o sin ventana abierta), abre el mismo popup en una ventana pequeña.

## Comunicación con la etapa 2

- **Native Messaging** de Chrome: la app de escritorio registra un host nativo y la extensión
  intercambia mensajes JSON con ella.
- Se define desde ya un **protocolo de mensajes** versionado (`{ v: 1, type, payload }`) que `core/` emite y entiende,
  aunque en la etapa 1 nadie lo escuche.

## Permisos mínimos

- `storage`, `alarms`, `notifications` (avisos de fin de sesión, fin de recreo y recordatorio al posponer).
- `offscreen` (solo Chrome): hacer sonar la música una sola vez, aunque haya varias páginas de Compaz abiertas.
- `declarativeNetRequestWithHostAccess`: redirigir requiere acceso al sitio.
- `host_permissions` solo para los cuatro sitios iniciales. Para sitios nuevos se pide permiso
  (`optional_host_permissions`) al guardar en ajustes; si la persona lo niega, ese sitio no se bloquea.
- También se pide al agregar un sitio en el popup (Bloqueo). La lista se guarda sin esperar la respuesta, porque el aviso del navegador
  puede cerrar el popup.
- **Sitios sin permiso** (`closedSites`, en `Snapshot.closed`): si se negó, se quitó en el navegador o el sitio llegó desde otro equipo
  (la lista viaja, el permiso no), ese sitio no se bloquea y compaz lo dice antes de empezar: en el popup, en Bloqueo y en Ajustes, con
  "Dar permiso". Durante una sesión el popup no lo menciona. Al darlo o quitarlo, `onAccess` rehace las reglas al momento.
- **Ajustes abierto mientras otra ventana cambia algo:** lo muestra al momento, salvo sobre lo que la persona está escribiendo. Al guardar,
  `mergeSites` junta las dos listas, así un sitio agregado o quitado en el popup no se deshace.
- `nativeMessaging` se agrega recién en la etapa 2.
