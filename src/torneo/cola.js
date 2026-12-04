/**
 * Torneo como listado general de partidos (sin rondas ni pases libres).
 *
 * - La pareja que pierde queda fuera. La que gana espera a su siguiente rival.
 * - Siempre se emparejan primero las que llevan menos partidos jugados, así nadie avanza sin jugar
 *   y todas llevan un ritmo parecido. Si sobra una, espera al siguiente ganador (no pasa gratis).
 * - 3.er lugar: las dos parejas a las que les ganaron las finalistas antes de la final. Si llegaron igual
 *   de lejos, juegan un partido por el 3.er lugar; si no, el 3.er lugar es la que llegó más lejos.
 *
 * datos = { parejas: { id: {...} }, partidos: [ { id, a, b, n, tercer?, g?, pa?, pb?, wo?, ts, tf? } ], retiradas: { id: cuándo } }
 *   n: cuántas parejas seguían en carrera cuando se armó el partido.
 *   g: ganadora (si ya se jugó). ts: cuándo se armó. tf: cuándo se jugó.
 */

const barajar = (lista, rng) => {
  const a = [...lista]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

const jugado = (m) => !!m.g
const perdedora = (m) => (m.g ? (m.g === m.a ? m.b : m.a) : null)

/** Estado completo calculado a partir de los datos guardados */
export function estado(datos) {
  const parejas = datos.parejas || {}
  const partidos = datos.partidos || []
  const retiradas = datos.retiradas || {}
  const ids = Object.keys(parejas)

  const jugados = {}
  const ganados = {}
  const ultimo = {} // cuándo terminó su último partido
  ids.forEach((id) => ((jugados[id] = 0), (ganados[id] = 0), (ultimo[id] = 0)))

  const normales = partidos.filter((m) => !m.tercer)
  const terminados = normales.filter(jugado).sort((x, y) => (x.tf || 0) - (y.tf || 0))
  const salidas = [] // [id, cuándo]
  const fueraEn = {} // id → partido donde perdió
  terminados.forEach((m) => {
    ;[m.a, m.b].forEach((id) => {
      jugados[id] = (jugados[id] || 0) + 1
      ultimo[id] = Math.max(ultimo[id] || 0, m.tf || 0)
    })
    ganados[m.g] = (ganados[m.g] || 0) + 1
    const p = perdedora(m)
    salidas.push([p, m.tf || 0])
    fueraEn[p] = m
  })
  Object.entries(retiradas).forEach(([id, t]) => {
    if (!fueraEn[id] && parejas[id]) salidas.push([id, Number(t) || 0])
  })
  const eliminadas = salidas.sort((x, y) => x[1] - y[1]).map((x) => x[0]) // en orden de eliminación
  const fuera = new Set(eliminadas)
  const activas = ids.filter((id) => !fuera.has(id))
  const pendientes = normales.filter((m) => !jugado(m))
  const ocupadas = new Set(pendientes.flatMap((m) => [m.a, m.b]))
  const esperando = activas.filter((id) => !ocupadas.has(id))

  // Podio
  const tercerPartido = partidos.find((m) => m.tercer) || null
  let campeon = null
  let subcampeon = null
  let tercero = null
  if (ids.length >= 2 && activas.length === 1 && !pendientes.length) {
    campeon = activas[0]
    const final = terminados[terminados.length - 1]
    subcampeon = final && final.g === campeon ? perdedora(final) : eliminadas[eliminadas.length - 1] || null
  }
  // 3.er lugar: las parejas a las que les ganaron las finalistas justo antes de la final.
  // Si llegaron igual de lejos (mismos partidos jugados), se juegan el 3.er lugar; si no, es la que llegó más lejos.
  const final = activas.length === 2 ? pendientes.find((m) => activas.includes(m.a) && activas.includes(m.b)) || null : campeon ? terminados[terminados.length - 1] : null
  let necesitaTercer = false
  let semis = []
  if (final) {
    const victima = (f) => {
      const previos = terminados.filter((m) => m !== final && m.g === f)
      const m = previos[previos.length - 1]
      return m && !retiradas[perdedora(m)] ? perdedora(m) : null
    }
    semis = [victima(final.a), victima(final.b)].filter(Boolean)
    if (semis.length === 2 && semis[0] !== semis[1] && jugados[semis[0]] === jugados[semis[1]]) necesitaTercer = true
    else if (semis.length) {
      const orden = (id) => eliminadas.indexOf(id)
      tercero = [...semis].sort((x, y) => jugados[y] - jugados[x] || orden(y) - orden(x))[0]
    }
  }
  if (tercerPartido) tercero = tercerPartido.g || null
  const terminado = !!campeon && (!necesitaTercer || !!tercerPartido?.g)

  return { parejas, partidos, retiradas, jugados, ganados, ultimo, eliminadas, fueraEn, activas, pendientes, esperando, terminados, final, semis, tercerPartido, campeon, subcampeon, tercero, terminado, necesitaTercer }
}

/**
 * Arma los partidos que se puedan con las parejas que esperan rival. Cambia `datos.partidos`.
 * Devuelve cuántos partidos nuevos armó.
 */
export function emparejar(datos, { rng = Math.random, ahora = Date.now() } = {}) {
  datos.partidos = datos.partidos || []
  let nuevos = 0
  let seq = datos.partidos.reduce((mx, m) => Math.max(mx, Number(String(m.id).replace(/\D/g, '')) || 0), 0)
  const nuevoId = () => `m${++seq}`

  for (let vuelta = 0; vuelta < 500; vuelta++) {
    const e = estado(datos)
    if (e.activas.length <= 1) break
    // Las que esperan, de menos a más partidos jugados (empate: la que terminó antes, luego al azar)
    const esperando = barajar(e.esperando, rng).sort((x, y) => e.jugados[x] - e.jugados[y] || e.ultimo[x] - e.ultimo[y])
    if (esperando.length < 2) break
    const k = e.jugados[esperando[0]]
    const mismoNivel = esperando.filter((id) => e.jugados[id] === k)
    let a, b
    if (mismoNivel.length >= 2) {
      ;[a, b] = mismoNivel
    } else {
      // Sobra una: si hay partidos en juego de parejas con menos partidos, espera a esa ganadora
      const llegaAlguienMenor = e.pendientes.some((m) => Math.max(e.jugados[m.a], e.jugados[m.b]) < k)
      if (llegaAlguienMenor) break
      ;[a, b] = esperando // juega con la que menos partidos tiene del resto
    }
    datos.partidos.push({ id: nuevoId(), a, b, n: e.activas.length, ts: ahora + vuelta })
    nuevos++
  }

  // Partido por el 3.er lugar entre las perdedoras de semifinales
  const e = estado(datos)
  if (e.necesitaTercer && !e.tercerPartido) {
    datos.partidos.push({ id: nuevoId(), a: e.semis[0], b: e.semis[1], n: 2, tercer: true, ts: ahora + 999 })
    nuevos++
  }
  return nuevos
}

/** Guarda el resultado de un partido pendiente y arma los siguientes */
export function anotar(datos, idPartido, ganador, { pa = null, pb = null, wo = false } = {}, opciones = {}) {
  const m = (datos.partidos || []).find((x) => x.id === idPartido)
  if (!m) return 'Ese partido ya no existe.'
  if (ganador !== m.a && ganador !== m.b) return 'La ganadora tiene que ser una de las dos parejas.'
  if (m.g) return 'Ese partido ya tiene resultado. Deshazlo primero para cambiarlo.'
  Object.assign(m, { g: ganador, pa, pb, wo: !!wo, tf: opciones.ahora ?? Date.now() })
  emparejar(datos, opciones)
  return null
}

/**
 * Deshace el resultado de un partido. Solo se puede si las dos parejas no han jugado nada después.
 * Los partidos por jugar que se armaron con la ganadora se quitan y se vuelve a emparejar.
 */
export function deshacer(datos, idPartido, opciones = {}) {
  const m = (datos.partidos || []).find((x) => x.id === idPartido)
  if (!m?.g) return 'Ese partido no tiene resultado.'
  const nombres = [m.a, m.b]
  const despues = datos.partidos.filter((x) => x !== m && x.g && (x.tf || 0) > (m.tf || 0) && (nombres.includes(x.a) || nombres.includes(x.b)))
  if (despues.length) return 'Una de estas parejas ya jugó otro partido después. Deshaz primero ese partido.'
  // Se quitan los partidos por jugar de estas parejas y el del 3.er lugar sin jugar
  datos.partidos = datos.partidos.filter((x) => x.g || !(nombres.includes(x.a) || nombres.includes(x.b) || x.tercer))
  ;['g', 'pa', 'pb', 'wo', 'tf'].forEach((k) => delete m[k])
  emparejar(datos, opciones)
  return null
}

/**
 * Cambia rivales: la pareja `x` (en un partido por jugar) cambia de lugar con `y`
 * (en otro partido por jugar, o esperando rival).
 */
export function intercambiar(datos, x, y) {
  if (x === y) return 'Elige otra pareja.'
  const pend = (datos.partidos || []).filter((m) => !m.g)
  const mx = pend.find((m) => m.a === x || m.b === x)
  if (!mx) return 'Esa pareja no tiene un partido por jugar.'
  if (mx.tercer) return 'El partido por el 3.er lugar no se puede cambiar.'
  const e = estado(datos)
  const my = pend.find((m) => m.a === y || m.b === y)
  if (my?.tercer) return 'El partido por el 3.er lugar no se puede cambiar.'
  if (my === mx) return 'Ya juegan entre ellas.'
  if (!my && !e.esperando.includes(y)) return 'Esa pareja ya no está en carrera.'
  const poner = (m, de, a) => (m.a === de ? (m.a = a) : (m.b = a))
  poner(mx, x, y)
  if (my) poner(my, y, x)
  return null
}

/** Arma a mano un partido entre dos parejas que esperan rival */
export function armarPartido(datos, a, b, { ahora = Date.now() } = {}) {
  const e = estado(datos)
  if (a === b) return 'Elige dos parejas distintas.'
  if (!e.esperando.includes(a) || !e.esperando.includes(b)) return 'Las dos parejas tienen que estar esperando rival.'
  const seq = datos.partidos.reduce((mx, m) => Math.max(mx, Number(String(m.id).replace(/\D/g, '')) || 0), 0)
  datos.partidos.push({ id: `m${seq + 1}`, a, b, n: e.activas.length, ts: ahora })
  return null
}

/** Quita un partido por jugar (sus parejas vuelven a esperar rival) */
export function quitarPartido(datos, idPartido) {
  const m = (datos.partidos || []).find((x) => x.id === idPartido)
  if (!m) return 'Ese partido ya no existe.'
  if (m.g) return 'Ese partido ya se jugó. Deshaz el resultado primero.'
  if (m.tercer) return 'El partido por el 3.er lugar se arma solo.'
  datos.partidos = datos.partidos.filter((x) => x !== m)
  return null
}

/** Retira del torneo a una pareja que espera rival (no se presentó o se fue) */
export function retirar(datos, id, opciones = {}) {
  const e = estado(datos)
  if (!e.activas.includes(id)) return 'Esa pareja ya no está en carrera.'
  if (!e.esperando.includes(id)) return 'Esa pareja tiene un partido por jugar: márcale W.O. en ese partido.'
  datos.retiradas = { ...(datos.retiradas || {}), [id]: opciones.ahora ?? Date.now() }
  emparejar(datos, opciones)
  return null
}

/** Mete una pareja nueva con el torneo empezado: entra esperando rival */
export function agregar(datos, id, copia, opciones = {}) {
  if (datos.parejas[id]) return 'Esa pareja ya está en el torneo.'
  datos.parejas[id] = copia
  emparejar(datos, opciones)
  return null
}
