/**
 * Torneo en Firebase: torneo = { estado, ts, datos } (datos = texto JSON).
 * Formato "listado de partidos" (ver ../torneo/cola.js):
 * - datos.iniciado: ya se armaron los primeros partidos
 * - datos.parejas: copia de las parejas que juegan { id: { n1, n2, nombre, numero } }
 * - datos.partidos: [ { id, a, b, n, tercer?, g?, pa?, pb?, wo?, ts, tf? } ]
 * - datos.retiradas: { id: cuándo }
 * Si existe pero sin iniciar: inscripciones cerradas, esperando el comienzo.
 * Solo el administrador puede escribir (lo controlan las reglas de Firebase).
 */
import { ref as dbRef, onValue, runTransaction, remove } from 'firebase/database'
import { db, ahora } from '../firebase'
import { estado as calcularEstado, emparejar, anotar, deshacer, intercambiar, armarPartido, quitarPartido, retirar, agregar } from '../torneo/cola'

const RAIZ = 'torneo'

const datosDe = (nodo) => {
  const d = JSON.parse(nodo?.datos || '{}')
  return { iniciado: !!d.iniciado && Array.isArray(d.partidos), parejas: d.parejas || {}, partidos: d.partidos || [], retiradas: d.retiradas || {} }
}

function leer(nodo) {
  if (!nodo) return null
  const d = datosDe(nodo)
  const base = { estado: nodo.estado, ts: nodo.ts, sorteado: d.iniciado, datos: d }
  if (!d.iniciado)
    return { ...base, parejas: d.parejas, partidos: [], pendientes: [], terminados: [], activas: [], esperando: [], eliminadas: [], jugados: {}, ganados: {}, campeon: null, subcampeon: null, tercero: null, terminado: false }
  return { ...base, ...calcularEstado(d) }
}

const escribir = (d) => {
  const e = d.iniciado ? calcularEstado(d) : null
  return {
    estado: !d.iniciado ? 'cerrado' : e.terminado ? 'finalizado' : 'en_curso',
    ts: ahora(),
    datos: JSON.stringify(d),
  }
}

/** Escucha el torneo. callback(torneo | null) — null = inscripciones abiertas */
export function escucharTorneo(callback, alFallar) {
  return onValue(
    dbRef(db, RAIZ),
    (snap) => callback(leer(snap.val())),
    (e) => alFallar?.(e),
  )
}

/** Nombre a mostrar de una pareja */
export function nombrePareja(t, id) {
  const p = t?.parejas?.[id]
  if (!p) return 'Por definir'
  return p.nombre || `${p.n1} y ${p.n2}`
}

/** Quiénes juegan en la pareja, solo cuando la pareja tiene un nombre propio (si no, ya se ve en el nombre) */
export function integrantes(t, id) {
  const p = t?.parejas?.[id]
  return p?.nombre ? `${p.n1} y ${p.n2}` : ''
}

/**
 * Cambia el torneo en una transacción. fn(datos, existe) cambia `datos` y devuelve
 * un texto de error, o null si todo bien. Si devuelve 'BORRAR', se borra el torneo.
 */
async function cambiar(fn) {
  let error = null
  const res = await runTransaction(dbRef(db, RAIZ), (nodo) => {
    error = null
    const d = nodo ? datosDe(nodo) : { iniciado: false, parejas: {}, partidos: [], retiradas: {} }
    const r = fn(d, !!nodo)
    if (r === 'BORRAR') return null
    if (typeof r === 'string') {
      error = r
      return // cancela
    }
    return escribir(d)
  })
  if (error) throw new Error(error)
  if (!res.committed) throw new Error('No se pudo guardar.')
}

const copiaPareja = (p) => ({ n1: p.jugador1.nombre, n2: p.jugador2.nombre, nombre: p.nombre_pareja || '', numero: p.numero })
const opciones = () => ({ ahora: ahora() })

/** Cierra las inscripciones sin comenzar todavía */
export function cerrarInscripciones() {
  return cambiar((d, existe) => (existe ? 'Las inscripciones ya están cerradas.' : null))
}

/** Vuelve a abrir las inscripciones (solo si el torneo no ha comenzado) */
export function abrirInscripciones() {
  return cambiar((d) => (d.iniciado ? 'El torneo ya comenzó. Usa "Reiniciar torneo" para volver a inscripciones.' : 'BORRAR'))
}

/** Comienza el torneo: arma al azar los primeros partidos con todas las parejas inscritas */
export function comenzarTorneo(parejas) {
  return cambiar((d) => {
    if (d.partidos.some((m) => m.g)) return 'El torneo ya tiene resultados. Reinícialo si quieres volver a empezar.'
    if (parejas.length < 2) return 'Se necesitan al menos 2 parejas.'
    d.iniciado = true
    d.parejas = {}
    d.partidos = []
    d.retiradas = {}
    parejas.forEach((p) => (d.parejas[p.id] = copiaPareja(p)))
    emparejar(d, opciones())
    return null
  })
}

/** Guarda quién ganó un partido (con marcador opcional o W.O.) y arma los siguientes */
export function guardarResultado(idPartido, ganador, marcador = {}) {
  return cambiar((d) => (d.iniciado ? anotar(d, idPartido, ganador, marcador, opciones()) : 'El torneo no ha comenzado.'))
}

/** Borra el resultado de un partido */
export function deshacerResultado(idPartido) {
  return cambiar((d) => (d.iniciado ? deshacer(d, idPartido, opciones()) : 'El torneo no ha comenzado.'))
}

/** Cambia rivales: la pareja x (con partido por jugar) cambia de lugar con y */
export function cambiarRival(x, y) {
  return cambiar((d) => (d.iniciado ? intercambiar(d, x, y) : 'El torneo no ha comenzado.'))
}

/** Arma a mano un partido entre dos parejas que esperan rival */
export function armarAMano(a, b) {
  return cambiar((d) => (d.iniciado ? armarPartido(d, a, b, opciones()) : 'El torneo no ha comenzado.'))
}

/** Quita un partido por jugar (sus parejas quedan esperando rival) */
export function quitarPartidoPendiente(idPartido) {
  return cambiar((d) => (d.iniciado ? quitarPartido(d, idPartido) : 'El torneo no ha comenzado.'))
}

/** Arma automáticamente los partidos que falten */
export function emparejarAhora() {
  return cambiar((d) => {
    if (!d.iniciado) return 'El torneo no ha comenzado.'
    emparejar(d, opciones())
    return null
  })
}

/** Retira a una pareja que espera rival */
export function retirarPareja(id) {
  return cambiar((d) => (d.iniciado ? retirar(d, id, opciones()) : 'El torneo no ha comenzado.'))
}

/** Mete al torneo una pareja que se inscribió después del comienzo */
export function meterPareja(pareja) {
  return cambiar((d) => (d.iniciado ? agregar(d, pareja.id, copiaPareja(pareja), opciones()) : 'El torneo no ha comenzado.'))
}

/** Actualiza los nombres de una pareja que ya está en el torneo */
export function actualizarPareja(pareja) {
  return cambiar((d, existe) => {
    if (!existe) return 'BORRAR'
    if (d.parejas[pareja.id]) d.parejas[pareja.id] = { ...copiaPareja(pareja), numero: d.parejas[pareja.id].numero }
    return null
  })
}

/** Borra el torneo: se vuelve a la etapa de inscripción */
export function reiniciarTorneo() {
  return remove(dbRef(db, RAIZ))
}
