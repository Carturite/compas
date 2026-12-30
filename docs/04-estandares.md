# Estándares

> Estado: borrador para revisión.

## Lenguaje y build

- **TypeScript** en modo `strict`, compilado con `tsc` a módulos ES (sin bundler).
  `scripts/build.mjs` compila y copia HTML/CSS/íconos a `dist/` y genera `dist-firefox/` (mismo código, otro manifiesto).
  Se descartó Vite: MV3 carga módulos ES nativos y así la única dependencia de desarrollo es TypeScript.
- Tipos de `chrome.*` mínimos en `src/types/chrome.d.ts`; se pueden cambiar por `@types/chrome` sin tocar el código.
- Sin frameworks de UI en la etapa 1: HTML + CSS + TS. Las pantallas son pocas y simples.
- Gestor de paquetes: **npm**.

## Estructura

```
compaz/
  CLAUDE.md
  README.md
  docs/
  src/
    core/        # lógica pura + tests
    platform/    # adaptadores a chrome.*
    background/
    popup/
    blocked/
    screen/
    offscreen/
    options/
    shared/      # estilos, textos, snapshot y helpers de UI
    types/       # tipos mínimos de chrome.*
  public/
    manifest.json
    icons/       # el logo, y los íconos generados con scripts/icons.mjs
  scripts/       # build, paquetes, íconos, escenas y capturas
  tests/
```

## Código

- Funciones pequeñas y puras en `core/`. Efectos solo en `platform/` y `background/`.
- Nombres en inglés en el código; textos de interfaz solo en `shared/strings`.
- **Idiomas:** español, inglés, portugués y francés, según el idioma del navegador; quien usa otro ve inglés. Cada idioma es un
  `shared/strings.<id>.ts` (el español marca la forma y `tsc` avisa si falta un texto) y su `public/_locales/<id>/` (el portugués
  lleva `pt_BR` y `pt_PT`, que son los que conocen las tiendas). Todo texto nuevo se escribe en todos en el mismo cambio, con el
  mismo tono: "tú", "você" y "tu". En francés, el espacio antes de ? ! : ; es el que no se corta (U+00A0).
- Sin `any`. Tipos para estados y mensajes como uniones discriminadas.
- El formato sigue el del archivo que se toca: dos espacios, comillas simples y punto y coma. Sin ESLint ni Prettier: `tsc` en modo
  `strict` revisa los errores, y TypeScript sigue siendo la única herramienta.
- Sin dependencias en tiempo de ejecución salvo justificación escrita.

## Tests

- Test runner nativo de Node (`node:test`), con `npm test`. Toda regla de tiempos o de estados en `core/` tiene test; lo de
  `platform/` y el coordinador (`background/`) se prueban con un navegador simulado (`tests/browser.ts`).
- **GitHub revisa cada PR y cada cambio en `main`** (`.github/workflows/revision.yml`): tipos, tests y los dos paquetes. No se fusiona
  con la revisión en rojo.
- El tiempo se inyecta (reloj falso), nunca se usa `Date.now()` directo en `core/`.

## Git

- **Conventional Commits** (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`).
- Rama principal `main`; trabajo en ramas cortas `feat/...`, `fix/...`.
- Versionado **SemVer** en `manifest.json` y `package.json`.

## Interfaz

- Ancho del popup ≤ 320 px. Una acción principal por pantalla.
- Accesibilidad: contraste AA, foco visible, todo usable con teclado, respeta `prefers-reduced-motion`.
- Animaciones cortas (≤ 200 ms) y suaves. Única excepción: una pieza que llega (`.drop`, 640 ms), nunca durante una sesión.
- **Los colores los elige la persona, no el sistema.** Cada paleta de `shared/base.css` tiene un pastel (`--paper`), un color
  profundo (`--ink`) y su versión para leer (`--night`); todo lo demás sale de esos tres. La paleta negra es la de la noche.
  Ninguna página inventa un color propio. Solo tienen más color las escenas y sus personajes.
- **Controles redondos** (`.dot`) iguales en todas las ventanas: `big` para los principales, `face` cuando el botón los rodea.
- **Botones** de esquinas suaves (`--radius`): `primary` para la acción principal, `solid` para la salida (nunca solo texto),
  `chip` para elegir y `ghost` para lo secundario.
- **Todo ícono que se toca reacciona:** se levanta un poco al pasar el mouse o llegar con el teclado. Se mueve el dibujo, no su área.
- **Íconos** en `shared/icons.ts`, todos del mismo trazo. Nada de emojis ni símbolos de texto como ícono.

## Privacidad

- Cero llamadas de red propias. La única salida de datos es `chrome.storage.sync`, que gestiona el navegador con la cuenta
  de la persona y se puede apagar. Cualquier otra excepción se discute en `docs/03-solucion.md` primero.
- El enlace de donación abre una página externa; la extensión no procesa pagos.
- El contacto es un enlace `mailto:`: la extensión no envía nada ni agrega más datos que su versión, visible en el asunto.
