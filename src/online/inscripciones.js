import { ref as dbRef, onValue, runTransaction, push, remove } from 'firebase/database'
import { db, ahora, cargarJSON } from '../firebase'

/** Colaboradores Prolipa (public/data/usuarios.json) */
export async function usuarios() {
  const lista = await cargarJSON('usuarios')
  return lista.map((u) => ({ id: u.id, nombre: u.nombre, nombre_corto: u.corto, iniciales: u.ini, departamento: u.depto || '' }))
}

const RAIZ = 'inscripciones'

const titulo = (s) => s.toLowerCase().replace(/(^|\s)(\p{L})/gu, (_, e, l) => e + l.toUpperCase())

/**
 * Persona que todavía no está en la lista de colaboradores (nuevo ingreso).
 * Su id sale del nombre, así la misma persona no puede quedar en dos parejas.
 */
export function personaNueva(nombre) {
  const limpio = titulo(String(nombre || '').replace(/\s+/g, ' ').trim()).slice(0, 60)
  const partes = limpio.split(' ')
  const apellido = partes.length > 2 ? partes[2] : partes[1] || ''
  return {
    id: 'n:' + limpio.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-'),
    nombre: limpio,
    nombre_corto: `${partes[0]} ${apellido}`.trim(),
    iniciales: ((partes[0]?.[0] || '') + (apellido[0] || '')).toUpperCase() || '?',
    departamento: 'Nuevo ingreso',
    nuevo: true,
  }
}

const persona = (mapa, id, nombre) =>
  mapa.get(id) || (String(id).startsWith('n:') ? personaNueva(nombre) : { id, nombre: nombre || '?', iniciales: '?', departamento: '' })

/** Escucha las parejas inscritas. Devuelve la función para dejar de escuchar. */
export function escucharParejas(callback, alFallar) {
  const porId = usuarios().then((l) => new Map(l.map((u) => [u.id, u])))
  return onValue(
    dbRef(db, RAIZ),
    async (snap) => {
      const mapa = await porId
      const datos = snap.val() || {}
      const parejas = Object.entries(datos)
        .map(([id, p]) => ({
          id,
          ts: p.ts || 0,
          nombre_pareja: p.nombre || '',
          jugador1: persona(mapa, p.u1, p.n1),
          jugador2: persona(mapa, p.u2, p.n2),
        }))
        .sort((a, b) => a.ts - b.ts)
        .map((p, i) => ({ ...p, numero: i + 1 }))
      callback(parejas)
    },
    (e) => alFallar?.(e),
  )
}

/**
 * Inscribe una pareja. Verifica en el mismo paso (transacción) que ninguno de los dos
 * ya esté inscrito, así no hay duplicados aunque dos personas lo hagan al mismo tiempo.
 */
export async function inscribir(yo, companero, nombrePareja = '') {
  if (!yo || !companero) throw new Error('Elige a los dos jugadores.')
  if (yo.id === companero.id) throw new Error('No puedes ser tu propia pareja.')

  const id = push(dbRef(db, RAIZ)).key
  let error = null
  const res = await runTransaction(dbRef(db, RAIZ), (actual) => {
    error = null
    const datos = actual || {}
    for (const p of Object.values(datos)) {
      for (const u of [yo, companero]) {
        if (p.u1 === u.id || p.u2 === u.id) {
          error = `${u.nombre} ya está inscrito en otra pareja.`
          return // cancela la transacción
        }
      }
    }
    datos[id] = {
      u1: yo.id,
      u2: companero.id,
      n1: yo.nombre,
      n2: companero.nombre,
      nombre: String(nombrePareja).trim().slice(0, 40),
      ts: ahora(),
    }
    return datos
  })
  if (error) throw new Error(error)
  if (!res.committed) throw new Error('No se pudo guardar. Intenta de nuevo.')
  return id
}

/** (Administrador) Cambia los jugadores o el nombre de una pareja, sin que nadie quede en dos parejas */
export async function editarPareja(id, j1, j2, nombrePareja = '') {
  if (!j1 || !j2) throw new Error('Elige a los dos jugadores.')
  if (j1.id === j2.id) throw new Error('Los dos jugadores no pueden ser la misma persona.')
  let error = null
  const res = await runTransaction(dbRef(db, RAIZ), (actual) => {
    error = null
    const datos = actual || {}
    if (!datos[id]) {
      error = 'Esa pareja ya no existe.'
      return
    }
    for (const [otro, p] of Object.entries(datos)) {
      if (otro === id) continue
      for (const u of [j1, j2]) {
        if (p.u1 === u.id || p.u2 === u.id) {
          error = `${u.nombre} ya está inscrito en otra pareja.`
          return
        }
      }
    }
    datos[id] = { ...datos[id], u1: j1.id, u2: j2.id, n1: j1.nombre, n2: j2.nombre, nombre: String(nombrePareja).trim().slice(0, 40) }
    return datos
  })
  if (error) throw new Error(error)
  if (!res.committed) throw new Error('No se pudo guardar. Intenta de nuevo.')
}

/** (Administrador) Borra una inscripción */
export const borrarInscripcion = (id) => remove(dbRef(db, `${RAIZ}/${id}`))
