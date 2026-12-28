# Propuesta

> Estado: borrador para revisión.

## Qué es

Una extensión de navegador minimalista que:

- arma sesiones de concentración según el tiempo que la persona definió para el día,
- bloquea sitios que distraen durante la sesión,
- premia cada sesión completada con tiempo recreativo para usar esos sitios,
- ajusta poco a poco la relación sesión ↔ recompensa según cómo le va a la persona.

## Para quién

Personas que estudian, buscan trabajo o trabajan por su cuenta y sienten que
las redes se les comen el día. No hace falta saber nada técnico.

## Experiencia mínima

1. **Primera vez:** "¿Cuánto tiempo quieres dedicar hoy?" → elige (p. ej. 2 h). Listo.
2. **Cada día:** un botón para empezar. El ícono muestra si está activa o no.
3. **Durante la sesión:** si abre un sitio bloqueado, ve una pantalla calmada, de dos colores, con los minutos que faltan.
4. **Al terminar:** se desbloquea el tiempo recreativo ganado y una pieza cae en su colección.
5. **Al acabar el recreo:** un aviso del sistema; al tocarlo se abre Compaz listo para otra sesión.
6. **Si quiere posponer o cancelar:** puede, y recibe una sugerencia breve y amable.

## Escenas con personajes

**Al enfocarte, el mundo queda en dos colores; al descansar, vuelven los personajes.** Fuera de una sesión, el popup es una
ventana nítida a tu escena (un jardín, un circo…), y en su borde se asoma uno de tus personajes, otro cada día; en el recreo,
quien acaba de llegar. En ajustes y en la colección la escena va detrás, suave y difuminada, porque lo importante es lo que se lee.
Durante la sesión no hay escena: solo la brújula, que es el reloj. Su aguja gira hasta llegar a la abertura, la salida.
Cada sesión completa regala una pieza al azar: un objeto, un personaje o un personaje que parpadea (gatitos con ropa
de época, pájaros de circo, músicos del teatro y su utilería). Desde el primer día puede salir cualquiera, de cualquier
escena. A veces se repite, pero nunca dos veces seguidas mientras falte alguna: la colección siempre se puede completar. Se acomoda sola, en perspectiva: los de adelante se ven más grandes y tapan a los
de atrás; los personajes también pueden subirse a bancos, tarimas o trapecios, y a una mesa, un tambor o una caja (un objeto nunca va sobre otro). Cada pieza se puede poner una vez en cada escena.
Los fondos se van abriendo con los personajes que ganas (el circo, con 15; el teatro, con 40); una esquina del popup avisa cuántos faltan.
En ajustes eliges el fondo por su imagen (los cerrados dicen con cuántos personajes se abren) y, en "Acomodar personajes", los mueves y volteas, con pestañas para cada escena.

**Tu colección** es un libro con un capítulo por escena. Lo que ya llegó va primero y a color; lo que falta, debajo,
como siluetas suaves bajo un solo título; y lo nuevo cae en su lugar la primera vez que abres su capítulo. Se abre desde el popup (nunca durante una sesión)
o desde ajustes.

- Los personajes nunca se pierden: nada se borra ni hay castigo por cancelar.
- Si no queda lugar, los nuevos esperan en una bandeja.

### La pantalla de dos colores

Una pantalla completa que cada persona compone, aparte de las escenas (sin cuadrícula ni piezas). Solo dos colores, y
donde dos figuras se cruzan se ve el negativo. Las figuras son grandes y pueden salirse de la pantalla:

- **Diseños:** franjas (cruzan siempre de lado a lado, como si no tuvieran fin), círculos, arcos y rayos. El primero está
  abierto; los demás se abren con 5, 25 y 60 piezas ganadas.
- **Composición inicial:** la hora a la izquierda, las figuras al medio y la brújula a la derecha. Se tocan solo en uno o dos
  lugares, para mostrar el negativo sin mezclarlo todo. En los arcos, la brújula va entre el grupo grande y el chico.
- **La hora con la fecha y la brújula** también se mueven, giran y cambian de tamaño, la hora con un mínimo y un máximo.
- **Se desarma de a una pieza:** al mantener presionada la brújula o un grupo de arcos sale la pieza tocada; las demás
  siguen juntas. Al acercarse se abre un poquito, para invitar a hacerlo.
- **Puntos blancos:** uno pegado a la figura para girar y agrandar, y a su lado volver a su lugar y guardar. Abajo se apilan
  hacia el lado los diseños y lo guardado.
- **Nada se pierde:** lo que queda fuera de la vista deja una flecha en el borde que lo trae al centro.
- **En una sesión no se toca:** queda quieta y más suave, con los minutos que faltan.

**Modo enfoque.** Desde esa misma pantalla, "Empezar" inicia la sesión y llena la pantalla con un solo toque. Los bordes se
oscurecen y difuminan, sin moverse, y el mouse se esconde cuando nadie lo usa. "Necesito salir" y el botón de pantalla
completa están siempre a la vista (también F y Esc); salir de pantalla completa no termina la sesión. Al terminar, la pieza
ganada cae ahí mismo y se puede volver a enfocar o jugar con las figuras durante el recreo.

### Música

Pistas suaves en bucle, hechas para compaz y sin derechos de terceros. **Apagadas por defecto:** suenan solo durante una sesión
y solo si la persona las enciende (popup, pantalla o ajustes). Entran y salen de a poco.

- Son cinco y se abren con 0, 10, 20, 35 y 50 piezas ganadas. Una vez abierta, una pista no se cierra.
- Viven en el capítulo "Música" de la colección, como discos: ahí se escuchan y se elige cuál acompaña.
- La pista elegida viaja entre equipos; que suene y su volumen no, para que otro equipo nunca suene solo.

## Bloqueo inicial

TikTok, Instagram, YouTube y Twitch. La lista se puede editar.

## Modo estricto (opcional)

Desactivado por defecto. Al cancelar una sesión, pide una espera (por defecto 20 min)
con un relojito visible. La espera es configurable y el modo se apaga con un switch.

## Etapas

- **Etapa 1:** extensión para Chrome (y navegadores Chromium: Edge, Brave, Opera) y Firefox.
- **Etapa 2 (más adelante):** aplicación instalable que limita Steam y juegos,
  comunicada con la extensión para compartir sesiones y recompensas.

## Fuera de alcance (por ahora)

- Cuentas propias, servidores, estadísticas sociales. (La sincronización entre equipos usa la del navegador, gratis y sin servidores nuestros.)
- Bloqueo a nivel de sistema operativo (llega con la etapa 2).
- Gamificación con rachas, puntos o rankings. El tablero es una colección que solo crece: sin metas, sin comparación, sin pérdidas.
- Monetización distinta de las donaciones.

## Cómo sabremos que funciona

- Empezar una sesión toma un clic y menos de 2 segundos.
- La persona completa más sesiones de las que cancela tras la primera semana.
- Nadie siente que tiene que desinstalarla para "escapar".
