import type { AdviceKey } from '../core/advice.js';
import type { DesignId, Shape } from '../core/poster.js';
import type { FaceId } from '../core/face.js';
import type { PaletteId, Tone } from '../core/palette.js';
import type { MedalId } from '../core/medals.js';
import type { TrackId } from '../core/music.js';
import type { ProfileId, StateKind } from '../core/types.js';

/** 45 min, 2 h, 1 h 20 min. */
const span = (min: number): string =>
  min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`;

/** Spanish: short, calm, kind. Its shape is the one every language follows. */
export const ES = {
  /** For `lang` and for writing dates. */
  lang: 'es',
  appName: 'compaz',
  donate: 'Apoyar',
  settings: 'Ajustes',

  /** Scenes and characters by id. The Spanish ones come with their drawings, in `escena.json`. */
  scenes: {} as Record<string, string>,
  cast: {} as Record<string, string>,

  setup: {
    question: '¿Cuánto tiempo quieres dedicar hoy?',
    hint: 'Puedes cambiarlo cuando quieras.',
  },

  state: {
    idle: 'Cuando quieras',
    focus: 'Enfocado',
    break: 'Recreo',
    waiting: 'Un momento',
  } satisfies Record<StateKind, string>,

  idle: {
    start: (min: number) => `Empezar ${min} min`,
    /** What is left of a session that was left halfway. */
    resume: (min: number) => `Seguir ${min} min`,
    progress: (done: number, goal: number) =>
      done > 0 ? `Hoy llevas ${span(done)}. ${goal - done === 1 ? 'Queda' : 'Quedan'} ${span(goal - done)}, a tu ritmo.` : 'Un ratito ya cuenta.',
    goalReached: (done: number) => `Meta de hoy cumplida: ${span(done)}. Lo que sigue es extra.`,
    reminder: '¿Retomamos cuando quieras?',
  },

  focus: {
    minutes: (min: number) => `${min} min`,
    until: 'para tu recreo',
    left: (min: number) => `Tu recreo llega en ${min} min.`,
    leave: 'Necesito salir',
  },

  leaving: {
    title: '¿Lo dejamos por ahora?',
    postpone: (min: number) => `Posponer ${min} min`,
    cancel: 'Terminar sesión',
    stay: 'Sigo un poco más',
    counts: 'Lo que llevas ya cuenta, y hoy puedes seguir desde aquí.',
    strictNote: (min: number) => `Modo estricto: habrá una espera de ${min} min.`,
  },

  advice: {
    'leaving.early': 'Empezar cuesta. Respira, toma agua y dale cinco minutos más; si sigue pesado, posponer está bien.',
    'leaving.late': 'Te queda poquito. Si puedes cerrar este bloque, tu recreo llega enseguida.',
    'leaving.tired': 'Hoy viene difícil, y está bien. Quizás un descanso real o una sesión más corta te haga mejor.',
    'leaving.default': 'Si algo te está costando, levántate un minuto y vuelve. Si necesitas parar, para.',
  } satisfies Record<AdviceKey, string>,

  break: {
    title: 'Te lo ganaste',
    /** Who arrived: new, or one more of a kind you already had. */
    piece: (name: string, count: number) =>
      count > 1 ? `${name} volvió a visitarte` : `Llegó ${name}`,
    complete: 'Tu colección está completa. Gracias por el camino.',
    left: (min: number) => `Te ${min === 1 ? 'queda' : 'quedan'} ${min} min de recreo.`,
    back: 'Volver a enfocarme',
  },

  waiting: {
    title: 'Respira un momento',
    until: 'y los sitios se liberan',
    left: (min: number) => `Los sitios se liberan en ${min} min.`,
    escape: 'Puedes apagar el modo estricto en ajustes cuando quieras.',
  },

  blocked: {
    title: 'Esto puede esperar',
  },

  suggestion: {
    lower: (p: string) => `¿Probamos sesiones ${p}? A veces más corto rinde más.`,
    higher: (p: string) => `Vas muy bien. ¿Quieres probar sesiones ${p}?`,
    accept: 'Probar',
  },

  profiles: {
    gentle: { name: 'Suave', detail: '25 min y 5 de recreo', adjective: 'suaves' },
    medium: { name: 'Media', detail: '50 min y 10 de recreo', adjective: 'medias' },
    deep: { name: 'Profunda', detail: '90 min y 20 de recreo', adjective: 'profundas' },
    own: { name: 'A tu medida', detail: 'Tú eliges los minutos', adjective: 'a tu medida' },
  } satisfies Record<ProfileId, { name: string; detail: string; adjective: string }>,

  options: {
    title: 'Ajustes',
    daily: 'Tiempo para hoy y los próximos días',
    minutes: 'minutos',
    hours: (h: number) => `${h} h`,
    otherTime: 'Otro',
    otherLabel: 'Otro tiempo, en minutos',
    focus: 'Enfoque',
    rest: 'Recreo',
    min: (n: number) => `${n} min`,
    shortSession: 'Así de corta sirve para probar o para empezar de a poco. Para entrar en lo tuyo, 25 minutos suelen ayudar más.',
    profile: 'Tipo de sesión',
    sites: 'Sitios que se bloquean',
    sitesNav: 'Bloqueo',
    siteAdd: 'Agregar un sitio',
    siteExample: 'reddit.com',
    siteRemove: (site: string) => `Quitar ${site}`,
    siteInvalid: 'Escríbelo como reddit.com.',
    siteKnown: 'Ese ya está en tu lista.',
    sitesIntro: 'Descansan durante tu sesión y vuelven en el recreo.',
    sitesEmpty: 'Tu lista está vacía.',
    back: 'Listo',
    sitesHint: 'Uno por línea. Ej: youtube.com',
    strict: 'Modo estricto',
    strictHint: 'Al terminar antes, pide una espera antes de liberar los sitios. Puedes apagarlo cuando quieras.',
    wait: 'Minutos de espera',
    sync: 'Sincronizar entre tus equipos',
    syncHint:
      'Tus personajes, tu historial y tus ajustes viajan con la cuenta de tu navegador a tus otros equipos. Gratis y sin pasar por servidores de compaz. Funciona si tienes activada la sincronización del navegador.',
    contact: '¿Una duda o una idea?',
    contactHint: 'Cuéntanos qué te pasó o qué te gustaría. Se abre tu correo y nada sale hasta que tú lo envíes.',
    contactOpen: 'Escríbenos',
    contactOr: 'O escribe a',
    support: 'Apoyar compaz',
    supportHint: 'compaz es gratis para siempre. Si te hace bien, puedes dejar un aporte. Si no, todo sigue igual.',
    save: 'Guardar',
    saved: 'Guardado',
    closed: (site: string, others: number) =>
      `Falta tu permiso para bloquear ${site}${others ? ` y ${others} más` : ''}.`,
    closedMark: 'Sin permiso',
    allow: 'Dar permiso',
    permissionDenied: 'Sin permiso para algunos sitios; no se bloquearán.',
  },

  collection: {
    title: 'Tu colección',
    count: (have: number, total: number) => `${have} de ${total}`,
    open: 'Colección',
    news: 'Tu colección: llegó algo nuevo',
    empty: 'Aquí todavía no llega nadie. Cada sesión completa trae una pieza.',
    /** One line per chapter, by scene id. */
    story: {
      jardin: 'Una fiesta en el jardín, con gatitos vestidos de gala.',
      circo: 'Los pájaros ensayan su número bajo la carpa.',
      teatro: 'Músicos y caballeros preparan la próxima función.',
    } as Record<string, string>,
  },

  music: {
    title: 'Música',
    story: 'Pistas suaves en bucle, hechas para compaz. Suenan solo si tú quieres.',
    switch: 'Música suave',
    hint: 'Te acompaña en tus sesiones y mientras tengas abiertos Pantalla o Ajustes. Suena una sola vez, aunque abras muchas pestañas.',
    /** Where the browser has no hidden page to play from. */
    hintOpen: 'Te acompaña mientras tengas abiertos Pantalla o Ajustes. Suena una sola vez, aunque abras muchas pestañas.',
    pick: 'Pista',
    volume: 'Volumen',
    on: 'Poner música',
    off: 'Quitar música',
    listen: 'Escuchar',
    stop: 'Pausar',
    use: 'Usar',
    chosen: (name: string) => `${name} te acompaña.`,
    chosenOff: (name: string) => `Elegiste ${name}. Tócala otra vez para que te acompañe.`,
    paused: 'Música en pausa.',
    tracks: {
      jardin: { name: 'Lluvia en el jardín', about: 'Acordes tibios y gotas de melodía.' },
      caja: { name: 'Caja de música', about: 'Un vals chiquito, medio dormido.' },
      telon: { name: 'Antes del telón', about: 'Un laúd sin apuro.' },
      norte: { name: 'Norte', about: 'Piano eléctrico para una tarde larga.' },
      marea: { name: 'Marea', about: 'Casi solo aire y olas.' },
    } satisfies Record<TrackId, { name: string; about: string }>,
  },

  gift: {
    bar: 'Tu próximo regalo',
    hint: 'Tu próximo regalo. Se llena a tu ritmo y nunca baja.',
    title: 'Un regalo para ti',
    arrived: 'Llegó un regalo',
    touch: 'Tócalo para abrirlo.',
    open: 'Abrir tu regalo',
    later: 'Después',
    scene: (name: string) => `Fondo nuevo: ${name}.`,
    sceneHint: 'Ya puedes elegirlo.',
    /** On its button, until it is touched. */
    fresh: (name: string) => `${name}, fondo nuevo`,
    track: (name: string) => `Música: ${name}`,
    /** Under a background or a track that is still closed. */
    thanks: 'Gracias',
    see: 'Ver mi colección',
  },

  medals: {
    title: 'Medallas',
    story: 'Recuerdos de buenos momentos. No tienen orden ni apuro, y nunca se pierden.',
    one: (name: string) => `Medalla nueva: ${name}`,
    several: (n: number) => `Llegaron ${n} medallas nuevas`,
    each: {
      primera: { name: 'Primera sesión', how: 'Completar una sesión' },
      recreo: { name: 'Buen recreo', how: 'Descansar un recreo entero' },
      pantalla: { name: 'A tu gusto', how: 'Acomodar tu pantalla' },
      dia: { name: 'Tu día', how: 'Llegar a tu tiempo del día' },
      medida: { name: 'A tu medida', how: 'Completar una sesión propia' },
      tres: { name: 'Tres días', how: 'Los que sean, sin apuro' },
      profunda: { name: 'Bien profundo', how: 'Completar una sesión Profunda' },
      regalo: { name: 'Primer regalo', how: 'Llenar la barra una vez' },
      diez: { name: 'Diez sesiones', how: 'Completarlas a tu ritmo' },
      piezas: { name: 'Pieza por pieza', how: 'Desarmar una figura' },
      reloj: { name: 'Hora suelta', how: 'Desarmar la hora' },
      obra: { name: 'Tu composición', how: 'Una sesión con un fondo hecho por ti' },
      jardin: { name: 'Lluvia en el jardín', how: 'Llega con su música' },
      caja: { name: 'Caja de música', how: 'Llega con su música' },
      telon: { name: 'Antes del telón', how: 'Llega con su música' },
    } satisfies Record<MedalId, { name: string; how: string }>,
  },

  /** Development builds only. */
  trial: {
    title: 'Modo de prueba',
    hint: 'Solo en desarrollo. Empieza una colección de cero, aparte: la tuya queda guardada y vuelve igual.',
    on: 'Estás probando una colección de cero. La tuya te espera guardada.',
    busy: 'Hay una sesión en curso. Cuando termine, puedes empezar la prueba.',
    start: 'Empezar de cero',
    again: 'Empezar otra vez',
    step: 'Sumar un poquito',
    fill: 'Llenar la barra',
    session: 'Completar una sesión',
    rest: 'Terminar el recreo',
    medals: 'Traer las medallas',
    stop: 'Volver a mi colección',
    mark: 'prueba',
  },

  palette: {
    change: (name: string) => `Colores: ${name}. Toca para cambiar`,
    chosen: (name: string) => `Ahora en ${name}, en todo compaz.`,
    names: {
      azul: 'azul y terracota',
      morado: 'amarillo y morado',
      verde: 'verde y naranjo',
      negro: 'blanco y negro suave',
    } satisfies Record<PaletteId, string>,
    /** Over a scene, one by one. */
    changeOne: (name: string) => `Hora y brújula en ${name}. Toca para cambiar`,
    chosenOne: (name: string) => `Hora y brújula en ${name}.`,
    tones: {
      azul: { ink: 'azul', paper: 'terracota' },
      morado: { ink: 'morado', paper: 'amarillo' },
      verde: { ink: 'verde', paper: 'naranjo' },
      negro: { ink: 'blanco', paper: 'negro' },
    } satisfies Record<PaletteId, Record<Tone, string>>,
  },

  /** The typeface of the clock. */
  face: {
    change: (name: string) => `Tipografía: ${name}. Toca para cambiar`,
    chosen: (name: string) => name,
    names: { sistema: 'La de tu equipo', pixel: 'Pixelify Sans', redonda: 'Fredoka', clasica: 'Fraunces', cartel: 'Limelight' } satisfies Record<FaceId, string>,
  },

  screen: {
    open: 'Pantalla',
    label:
      'Pantalla de dos colores. Enter elige una figura, las flechas la mueven, más y menos cambian su tamaño, coma y punto la giran, S separa una pieza.',
    labelScene:
      'Escena. Enter elige la hora, la brújula o un personaje; las flechas lo mueven, más y menos cambian su tamaño. Con la hora o la brújula, S separa una pieza. Con un personaje: R lo voltea, P lo lleva a otro lugar, S lo guarda abajo y Supr lo devuelve a la colección.',
    inviteScene: 'Todo se mueve: los personajes, la hora y la brújula. Mantén presionada la hora para separarla.',
    invite: 'Todo se mueve. Mantén presionada la hora o la brújula para sacarle una pieza.',
    apart: 'Pieza suelta. Las demás siguen juntas.',
    grip: 'Girar y cambiar el tamaño',
    home: 'Volver a su lugar',
    homeIn: (design: string) => `Volver a ${design}`,
    wentHome: (design: string) => `Volvió a ${design}.`,
    allHome: 'Todo a su lugar',
    keep: 'Guardar',
    kept: 'Guardada. Te espera abajo, a la derecha.',
    full: 'Pantalla completa (F)',
    window: 'Salir de pantalla completa (F o Esc)',
    left: (state: string, min: number) => `${state} · ${min} min`,
    bring: (name: string) => `Traer de vuelta: ${name}`,
    takeOut: (name: string) => `Sacar: ${name}`,
    compass: 'Brújula',
    designs: { franjas: 'Franjas', circulos: 'Círculos', arcos: 'Arcos', rayos: 'Rayos' } satisfies Record<DesignId, string>,
    names: {
      band: 'Franja',
      disc: 'Círculo',
      ring150: 'Arco grande',
      ring100: 'Arco mediano',
      ring50: 'Arco chico',
      ray: 'Rayo',
      clock: 'Hora',
      letra: 'Parte de la hora',
      aro: 'Anillo',
      norte: 'Punta de la aguja',
      sur: 'Cola de la aguja',
    } satisfies Record<Shape, string>,
  },

  pieces: {
    title: 'Tus fondos',
    /** How many different characters of all casts you have. */
    summary: (have: number, total: number, inTray: number) =>
      `Tienes ${have} de ${total} piezas${inTray > 0 ? ` · ${inTray} por poner en esta escena` : ''}.`,
    background: 'Fondo activo',
    pickHint: 'El que dejes elegido queda al guardar.',
    none: 'Cada sesión completa te regala una pieza de cualquiera de las escenas.',
    edit: 'Acomodar pantalla',
    shut: 'Cerrar la colección',
    noneLeft: 'Por ahora, nada por aquí.',
    noScene: 'Te esperan aquí. La primera escena llega en un regalo.',
    needsScene: 'Los personajes van en las escenas. Elige una abajo, a la izquierda.',
    here: (name: string) => `Llegó: ${name}. Ya está en tu escena.`,
    placed: 'Ya está en la escena. Arrástrala donde quieras.',
    full: 'La escena está llena. Guarda otra pieza primero.',
    kept: 'Guardada. Te espera abajo.',
    returned: 'De vuelta en tu colección.',
    putIn: (name: string) => `Poner en la escena: ${name}`,
    giveBack: (name: string) => `Devolver a la colección: ${name}`,
    grip: 'Girar y cambiar el tamaño',
    ownSize: 'Volver a su tamaño',
    noRoom: 'Así no cabe: hay algo al lado.',
    noFit: 'Ahí no cabe. Prueba otro lugar.',
  },

  notify: {
    focusDone: 'Sesión completa. Disfruta tu recreo.',
    breakDone: 'Terminó el recreo. ¿Otra sesión?',
    reminder: '¿Retomamos? Un clic y seguimos.',
  },
};

export type Strings = typeof ES;
