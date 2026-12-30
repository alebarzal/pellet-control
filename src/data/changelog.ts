/**
 * Novedades de cada versión, de la más nueva a la más antigua.
 * Al publicar cambios que se noten, se añade una entrada arriba (y se sube versionName/versionCode en
 * android/app/build.gradle). La primera vez que se abre la app con una versión nueva se enseña.
 */
export interface Release {
  version: string;
  /** AAAA-MM-DD */
  date: string;
  /** Una línea: lo más importante de la versión. */
  summary: string;
  items: string[];
}

export const CHANGELOG: Release[] = [
  {
    version: '1.25',
    date: '2026-12-30',
    summary: 'La foto de la tolva se guarda también desde «Añadir movimiento»',
    items: [
      'Al medir con foto desde Añadir → Nivel, «Guardar» cerraba el formulario sin apuntar la lectura, y la tolva seguía partiendo de la anterior. Ahora queda registrada al momento.',
      'Cerrar una ventana abierta encima de otra ya no cierra también la de debajo.',
    ],
  },
  {
    version: '1.24',
    date: '2026-12-24',
    summary: 'La foto y la caldera en 3D aciertan también con la tolva recién rellenada',
    items: [
      'Nivel con foto: encuentra el visor también cuando está casi lleno. Antes los granos se confundían con la chapa.',
      'El porcentaje sale ahora de los datos de fábrica del depósito (240 kg): cuenta el pellet que hay por debajo del visor y el hueco que queda por encima. Ya no se calibra con las recargas, que daban un visor demasiado grande.',
      'Al recargar, el pellet de la caldera en 3D sube lo mismo que en la real.',
    ],
  },
  {
    version: '1.23',
    date: '2026-12-24',
    summary: 'La caldera en 3D, más fiel a la real',
    items: [
      'El visor de la tolva tiene las medidas reales, y el pellet aparece a la altura a la que se ve en la caldera: tiene en cuenta el que queda por debajo del visor.',
      'Pomo a la derecha de la puerta, placa atornillada en la tolva, interior oscuro y gris de la chapa como en la caldera real.',
      'Al tocar los sacos aparece cuántos te quedan.',
    ],
  },
  {
    version: '1.22',
    date: '2026-12-24',
    summary: 'La foto de la tolva vuelve a encontrar el visor',
    items: [
      'Nivel con foto: la app confundía el borde de la caldera con el visor y no daba lectura. Ahora comprueba que esté cerrado por arriba y por abajo, y ajusta mejor sus extremos.',
      'Si no consigue leer la foto, el motivo aparece debajo, junto al resultado.',
    ],
  },
  {
    version: '1.21',
    date: '2026-12-22',
    summary: 'El porcentaje del cenicero, a la vista al abrirlo',
    items: ['Al abrir el cenicero en la caldera 3D aparece cuánto está de lleno. Si aún no has apuntado ningún vaciado, pone «Sin datos».'],
  },
  {
    version: '1.20',
    date: '2026-12-22',
    summary: 'Notificación en el móvil cuando se llena el cenicero',
    items: [
      'El móvil puede avisarte cuando el cenicero llega al porcentaje que elijas (50 % de fábrica), también con la app cerrada. Actívalo en Configuración → «Aviso del cenicero».',
      'Avisa una sola vez por vaciado: al apuntar que lo has vaciado, vuelve a contar.',
    ],
  },
  {
    version: '1.19',
    date: '2026-12-22',
    summary: 'La caldera real en 3D y foto de la tolva que se nivela sola',
    items: [
      'La escena de Inicio enseña el modelo real de la caldera, con el pellet a su altura en el visor de la tolva.',
      'Cenicero funcional: ábrelo con el botón o tocándolo y verás la ceniza que lleva. Conserva el piloto verde, ámbar o rojo. La puerta y la tapa de la tolva también se abren al tocarlas.',
      'Los sacos guardados aparecen uno a uno, apilados en palets de 60.',
      'Nivel con foto automático: la app encuentra el visor, endereza la foto, corrige la perspectiva y lee dónde llega el pellet, sin mover marcas.',
      'Si no lo ve claro te lo dice en vez de inventar un nivel, y puedes corregir la lectura a mano.',
    ],
  },
  {
    version: '1.18',
    date: '2026-12-08',
    summary: 'Invitación para Mi Hucha',
    items: [
      'En Hogar, el botón «Copiar para Mi Hucha» copia una invitación completa para pegarla en Mi Hucha → Ajustes → Pellet Control. Así Mi Hucha puede leer tus compras de pellet y apartarlas del gasto del súper. Solo lee las compras: no cambia nada aquí.',
    ],
  },
  {
    version: '1.17',
    date: '2026-12-05',
    summary: 'Pestaña Consumo renovada: periodos claros, proyecciones y gráficas',
    items: [
      'Selector de periodo: «Este mes», «Últimos 30 días» o «Temporada». Todas las tarjetas y la gráfica principal cambian a la vez, y cada tarjeta dice de qué periodo y de cuántos días con datos sale.',
      'El consumo semanal es lo quemado de verdad en los últimos 7 días (antes era la media × 7), con la subida o bajada frente a la semana anterior y los sacos por semana.',
      'Mes en curso con «X de N días» y la proyección del mes en kg y euros.',
      'Todos los costes usan el mismo precio: la media ponderada de las compras de la temporada, y la tarjeta dice cuál es.',
      'Nuevas cifras: media diaria de la temporada, media mensual con los meses completos, coste de la temporada con su proyección hasta el 31 de mayo, comparación con la temporada anterior y kg por grado-día.',
      'Gráficas nuevas: consumo por mes con la media y la proyección, consumo diario con la temperatura exterior, coste acumulado y un calendario de la temporada.',
      'Un registro de varios días se reparte a partes iguales entre ellos en todas las cifras y gráficas.',
    ],
  },
  {
    version: '1.16',
    date: '2026-12-05',
    summary: 'Control del cenicero: ceniza acumulada, aviso y cajón en 3D',
    items: [
      'Nueva tarjeta «Cenicero» en Inicio: cuánto está de lleno, la ceniza que lleva (en kg y litros aproximados) y cuándo se llenará al ritmo actual.',
      'Cuenta el pellet quemado desde el último vaciado, igual que la caldera para su aviso E-43: en la Bioclass iC DX 18 el cenicero se llena con 750 kg de pellet (1000 kg en la DX 25 y la DX 35). Se cambia en Configuración.',
      'La caldera queda configurada como Domusa Bioclass iC DX 18. El cálculo de la tolva descarta los kg por hora imposibles para ella: más de 4,5 kg/h, cuando a potencia nominal quema unos 3,6 kg/h.',
      'La ceniza se calcula con el % de cenizas de la ficha de tu marca de pellet (en Precios) o con el 0,5 % de un pellet A1 normal.',
      'Botón «Lo he vaciado hoy» para empezar a contar de nuevo. Los vaciados quedan en el Historial.',
      'La caldera en 3D tiene ahora el cajón de cenizas, con la ceniza subiendo por el visor y un piloto verde, ámbar o rojo.',
    ],
  },
  {
    version: '1.15',
    date: '2026-11-17',
    summary: 'Gasto del mes en Inicio y un solo precio por saco',
    items: [
      'La tarjeta «Gasto acumulado» enseña lo comprado este mes, en euros y sacos.',
      'El precio por saco de esa tarjeta es el mismo que el de «Precio por saco» (el fijado a mano o la media de tus compras), en lugar de dividir el gasto entre los sacos.',
    ],
  },
  {
    version: '1.14',
    date: '2026-11-16',
    summary: 'Gasto acumulado con fecha de inicio y más ajustes al editar',
    items: [
      'Gasto acumulado: nuevo campo «Contando desde». Puedes poner, por ejemplo, el 25 de septiembre, y la app te enseña lo que llevas comprado desde ese día con un botón «Usar».',
      'En la misma edición, «Temporada y objetivo»: inicio y fin de la temporada y el objetivo de gasto, sin ir a Configuración.',
      'Sacos almacenados: puedes indicar la fecha del recuento; lo registrado después se suma o se resta.',
      'La tarjeta del gasto enseña las compras apuntadas desde la fecha de inicio, y «Esta temporada» cuenta bien aunque el contador empiece antes de la temporada.',
    ],
  },
  {
    version: '1.13',
    date: '2026-11-16',
    summary: 'Notificación en el móvil cuando toca hacer la foto de la tolva',
    items: [
      'El aviso de «toca comprobarlo con una foto» puede llegarte también como notificación, con la app cerrada. Actívalo en Configuración → «Aviso de foto de la tolva».',
      'El móvil va descontando lo que quema la caldera (con el enchufe, o con tu consumo medio si no lo tienes) y avisa al llegar a los 20 puntos. Cada aviso llega una sola vez.',
      'Al tocar la notificación se abre la app con el aviso en la tarjeta de la tolva, listo para hacer la foto.',
    ],
  },
  {
    version: '1.12',
    date: '2026-11-16',
    summary: 'La app pide una foto cuando el cálculo se aleja de la última lectura',
    items: [
      'Cuando el nivel calculado de la tolva ha bajado 20 puntos desde tu última lectura (por ejemplo, de 70 % a 50 %), la tarjeta de la tolva te pide comprobarlo con una foto.',
      'La foto corrige el nivel y afina los kg por hora, así que el cálculo va cuadrando mejor cada vez.',
      'Con «Ahora no» el aviso se calla y vuelve si el nivel baja 10 puntos más.',
    ],
  },
  {
    version: '1.11',
    date: '2026-11-16',
    summary: 'La tolva baja sola según lo que quema la caldera',
    items: [
      'Nivel calculado: la app parte de tu última lectura, suma las recargas y resta lo que se va quemando. El porcentaje, la barra y la caldera de Inicio se ponen al día solos, minuto a minuto.',
      'Con el enchufe de la caldera se usan las horas reales de quemador. Los kg por hora los saca la app de tus propias lecturas: entre dos fotos sabe cuánto bajó el pellet y cuánto estuvo encendido el quemador.',
      'Sin enchufe, se usa tu consumo medio diario. Y si no hay ningún dato de quemado, se queda la última lectura: no se inventa nada.',
      'Botón «Previsión» en la tolva: gráfico con lo calculado, la previsión de los próximos días, el margen de error y cuándo se vaciaría.',
      'Cuadre con tus lecturas: cada vez que subes una foto ves lo que marcaba el cálculo frente a lo que has medido, y la lectura corrige el nivel y afina el ritmo.',
      'La barra de la tolva marca la última lectura y el margen de la estimación. La autonomía, el calendario y el widget usan ya el nivel puesto al día.',
    ],
  },
  {
    version: '1.10',
    date: '2026-11-14',
    summary: 'Saco visto en tienda, con foto',
    items: [
      'Botón «Saco en tienda» en Precios, arriba y dentro de la comparativa: abre la cámara, haces la foto al saco o a la etiqueta del precio y la app rellena todo lo que consiga leer.',
      'Después te enseña dato a dato qué ha leído (en verde, para que lo revises) y qué falta: en ámbar lo que hace falta para guardar y en gris lo que puedes dejar en blanco.',
      'Los campos del formulario llevan la misma marca: «Leído en la foto» o «Ponlo a mano».',
      'Si el nombre de la tienda sale en la etiqueta (Leclerc, Carrefour, Alcampo…), también lo rellena.',
    ],
  },
  {
    version: '1.9',
    date: '2026-11-14',
    summary: 'Menú a tu gusto',
    items: [
      'Personalizar el menú: elige qué tres secciones van en la barra de abajo y en qué orden salen las demás en «Más».',
      'Se hace arrastrando: lleva una sección encima de otra y se cambian de sitio. También puedes tocar una y después otra.',
      'Está en «Más» → Personalizar el menú y en Configuración → Menú. «Restablecer» lo deja como venía.',
      'El orden se guarda en este móvil; cada persona del hogar puede tener el suyo.',
    ],
  },
  {
    version: '1.8',
    date: '2026-11-14',
    summary: 'Aviso al entrar cuando hay una versión nueva',
    items: [
      'Si hay una versión nueva, al entrar en la app sale un aviso con lo que trae y un botón «Actualizar ahora» que la descarga y abre el instalador.',
      'Se comprueba cada vez que entras (antes, cada 3 horas) y el aviso ya no se pierde al cerrar y volver a abrir la app.',
      'Con «Más tarde» no vuelve a salir hasta la próxima vez que abras la app; el aviso pequeño de Inicio sigue ahí.',
    ],
  },
  {
    version: '1.7',
    date: '2026-11-14',
    summary: 'Pellet de tienda física con foto y comparación en la web',
    items: [
      'Importar desde una foto: en Precios → Añadir producto, haz una foto al saco o a la etiqueta del lineal. La app lee la marca, el peso, el precio y los datos de calidad, y tú revisas antes de guardar. Sirve para pellet que no sale en ninguna web, como el que compras en el supermercado.',
      'La foto se guarda como miniatura con el producto y se ve en la comparativa.',
      'Comparar en la web: desde la ficha de un producto, la app busca el mismo pellet en tiendas online, lee el precio de cada una y te dice cuánto más caro o barato sale por kilo frente al tuyo. Puedes seguir las que te interesen con un toque.',
      '«Buscar ofertas en la web» en la comparativa hace lo mismo sin partir de un producto.',
    ],
  },
  {
    version: '1.6',
    date: '2026-11-14',
    summary: 'Novedades al actualizar, aviso de pellet bajo y atajos',
    items: [
      'Esta pantalla: al abrir la app después de actualizar verás qué ha cambiado. También está en Configuración → Versión y novedades.',
      'Aviso de nueva versión: al abrir la app se comprueba si hay una actualización en GitHub y aparece un aviso en Inicio para instalarla con un toque.',
      'Aviso de pellet bajo en Inicio cuando quedan menos días de pellet que el margen de compra (7 días si no lo has cambiado en Calendario).',
      'Deshacer al añadir un movimiento: el aviso de «registrado» tiene botón Deshacer, por si se te escapa el dedo.',
      'Las compras nuevas vienen rellenas con la marca, el proveedor, los sacos y el precio de tu última compra.',
      'Atajos en el icono: mantén pulsado el icono de la app para ir directo a Compra, Recarga o Consumo.',
    ],
  },
  {
    version: '1.5',
    date: '2026-11-13',
    summary: 'Actualizar la app desde GitHub',
    items: [
      'Botón «Actualizar desde GitHub» en Configuración: descarga la última versión y abre el instalador, sin pasar el APK a mano.',
      'Cada cambio que se sube a GitHub se compila solo y queda listo para instalar.',
    ],
  },
  {
    version: '1.4',
    date: '2026-11-13',
    summary: 'Enchufe de la caldera y widget con el quemador',
    items: [
      'Lectura correcta del enchufe SwitchBot Plug Mini (EU, US y JP): potencia, horas de quemador y arranques.',
      'Las lecturas del enchufe se comparten con el hogar: el otro móvil las ve sin poner las claves de SwitchBot.',
      'Los kg por hora de quemador se calculan solos cruzando tus consumos con el enchufe.',
      'El widget muestra si la caldera está quemando o en reposo.',
    ],
  },
  {
    version: '1.3',
    date: '2026-11-13',
    summary: 'Agua caliente aparte y Clima en la barra',
    items: [
      'La previsión separa el pellet del agua caliente (fijo cada día) del de calefacción (según el frío).',
      'Clima pasa a la barra inferior; Inventario sigue en «Más».',
      'Las recargas nuevas proponen los mismos sacos que la última vez.',
    ],
  },
  {
    version: '1.2',
    date: '2026-11-12',
    summary: 'Nivel de la tolva con foto y gesto atrás',
    items: [
      'Nivel de la tolva midiendo con una foto, calibrado con el visor y con tus recargas.',
      'Más niveles de tolva para afinar la estimación.',
      'El gesto atrás cierra menús, vuelve a Inicio y pregunta antes de salir.',
    ],
  },
  {
    version: '1.0',
    date: '2026-11-12',
    summary: 'Primera versión',
    items: [
      'Inventario de sacos, compras, recargas, consumo y nivel de la tolva.',
      'Estadísticas, historial, gasto por temporada y exportar a Excel.',
      'Comparador de precios de pellet en tiendas online.',
      'Hogar compartido con un código de 6 dígitos.',
      'Termómetros SwitchBot y tiempo de tu zona para prever el consumo.',
      'Widget en la pantalla de inicio y avisos en el calendario.',
    ],
  },
];

export const APP_VERSION = CHANGELOG[0].version;

/** Compara «1.10» y «1.9» como versiones, no como texto. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** Versiones que no ha visto quien tenía `seen` instalada (todas si no se sabe). */
export function unseenReleases(seen: string | null, log: Release[] = CHANGELOG): Release[] {
  if (!seen) return log.slice(0, 1);
  return log.filter((r) => compareVersions(r.version, seen) > 0);
}

const SEEN_KEY = 'pellet-control:seen-version';

export function readSeenVersion(): string | null {
  try {
    return localStorage.getItem(SEEN_KEY);
  } catch {
    return null;
  }
}

export function markSeen(version = APP_VERSION) {
  try {
    localStorage.setItem(SEEN_KEY, version);
  } catch {
    /* sin almacenamiento: se volverá a enseñar */
  }
}
