<script setup>
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue'
import Swal from 'sweetalert2'
import PartidoCard from '../../components/PartidoCard.vue'
import ListadoParejas from '../../components/ListadoParejas.vue'
import BuscadorPersona from '../../components/BuscadorPersona.vue'
import { escucharSesion, entrar, salir } from '../../online/admin'
import { usuarios as cargarUsuarios, escucharParejas, inscribir, editarPareja, borrarInscripcion } from '../../online/inscripciones'
import {
  escucharTorneo,
  comenzarTorneo,
  guardarResultado,
  deshacerResultado,
  reiniciarTorneo,
  cerrarInscripciones,
  abrirInscripciones,
  cambiarRival,
  armarAMano,
  quitarPartidoPendiente,
  emparejarAhora,
  retirarPareja,
  meterPareja,
  actualizarPareja,
  nombrePareja,
  integrantes,
} from '../../online/torneo'
import { escucharLobby, cerrarSala, limpiarAbandonadas } from '../../online/salas'

const OSCURO = { background: '#1a1c22', color: '#fff', confirmButtonColor: '#003da5' }

const sesion = ref({ cargando: true, usuario: null, esAdmin: false })
const correo = ref('')
const clave = ref('')
const entrando = ref(false)
const parejas = ref([])
const torneo = ref(null)
const usuarios = ref([])
const lobby = ref({ espera: [], jugando: [], jugadores: 0 })
const ocupado = ref(false)
const pestana = ref('torneo')
const offs = []

onMounted(() => {
  offs.push(escucharSesion((s) => (sesion.value = { cargando: false, ...s })))
  offs.push(escucharParejas((l) => (parejas.value = l)))
  offs.push(escucharTorneo((t) => (torneo.value = t)))
  offs.push(escucharLobby((l) => (lobby.value = l)))
  cargarUsuarios()
    .then((l) => (usuarios.value = l))
    .catch(() => {})
})
onUnmounted(() => offs.forEach((f) => f?.()))

async function login() {
  entrando.value = true
  try {
    await entrar(correo.value, clave.value)
    clave.value = ''
  } catch (e) {
    Swal.fire({ icon: 'error', title: 'No se pudo entrar', text: e.message, ...OSCURO })
  } finally {
    entrando.value = false
  }
}

function copiarUid() {
  navigator.clipboard?.writeText(sesion.value.usuario.uid).catch(() => {})
  aviso('UID copiado')
}

const aviso = (title) => Swal.fire({ toast: true, position: 'top-end', icon: 'success', title, timer: 1800, showConfirmButton: false, ...OSCURO })

async function confirmar(opciones) {
  const r = await Swal.fire({ showCancelButton: true, cancelButtonText: 'Cancelar', ...OSCURO, ...opciones })
  return r.isConfirmed
}

async function hacer(fn, hecho) {
  ocupado.value = true
  try {
    await fn()
    if (hecho) aviso(hecho)
    return true
  } catch (e) {
    const sinPermiso = String(e?.message || e).toLowerCase().includes('permission')
    Swal.fire({
      icon: 'error',
      title: 'Ups',
      text: sinPermiso ? 'Firebase no dejó guardar: revisa que esta cuenta esté en "admins" y que las reglas estén publicadas.' : e.message,
      ...OSCURO,
    })
    return false
  } finally {
    ocupado.value = false
  }
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const nombreDe = (p) => `${p.jugador1.nombre} y ${p.jugador2.nombre}`

/* ---------- Etapas ---------- */
const etapa = computed(() => (!torneo.value ? 'abiertas' : torneo.value.sorteado ? 'sorteado' : 'cerradas'))
const enCuadro = (id) => !!torneo.value?.sorteado && !!torneo.value.parejas[id]

async function sortear() {
  const n = parejas.value.length
  const ok = await confirmar({
    icon: 'question',
    title: etapa.value === 'sorteado' ? '¿Volver a sortear los partidos?' : '¿Comenzar el torneo?',
    html:
      `<p><b>${n}</b> parejas. Se arman al azar los primeros ${Math.floor(n / 2)} partidos.</p>` +
      (n % 2 ? '<p class="small">Como son impares, una pareja espera y juega contra la primera que gane. Nadie pasa sin jugar.</p>' : '') +
      '<p class="small">Las inscripciones quedan cerradas. La que pierde queda fuera; la que gana espera a su siguiente rival.</p>',
    confirmButtonText: 'Comenzar',
  })
  if (ok) hacer(() => comenzarTorneo(parejas.value), 'Torneo comenzado')
}

async function cerrar() {
  const ok = await confirmar({
    icon: 'question',
    title: '¿Cerrar inscripciones?',
    text: 'Nadie más podrá inscribirse desde la página. Tú sí puedes agregar, editar o borrar parejas. El torneo lo comienzas cuando quieras.',
    confirmButtonText: 'Cerrar inscripciones',
  })
  if (ok) hacer(cerrarInscripciones, 'Inscripciones cerradas')
}
const abrir = () => hacer(abrirInscripciones, 'Inscripciones abiertas')

async function reiniciar() {
  const r = await Swal.fire({
    icon: 'warning',
    title: '¿Reiniciar el torneo?',
    html: 'Se borran los partidos y <b>todos los resultados</b>. Las parejas inscritas se mantienen y se vuelven a abrir las inscripciones.',
    input: 'text',
    inputPlaceholder: 'Escribe REINICIAR',
    showCancelButton: true,
    confirmButtonText: 'Reiniciar',
    cancelButtonText: 'Cancelar',
    ...OSCURO,
    confirmButtonColor: '#e4002b',
    preConfirm: (v) => (v?.trim().toUpperCase() === 'REINICIAR' ? true : (Swal.showValidationMessage('Escribe REINICIAR para confirmar'), false)),
  })
  if (r.isConfirmed) hacer(reiniciarTorneo, 'Torneo reiniciado')
}

/* ---------- Torneo en curso ---------- */
const pendientes = computed(() => (torneo.value?.sorteado ? torneo.value.partidos.filter((m) => !m.g) : []))
const jugadosLista = computed(() => (torneo.value?.sorteado ? torneo.value.partidos.filter((m) => m.g).sort((x, y) => (y.tf || 0) - (x.tf || 0)) : []))
const totalPartidos = computed(() => {
  const t = torneo.value
  if (!t?.sorteado) return 0
  const enJuego = Object.keys(t.parejas).length - Object.keys(t.datos.retiradas || {}).length
  return Math.max(0, enJuego - 1) + (t.partidos.some((m) => m.tercer) ? 1 : 0)
})
const tardias = computed(() => (etapa.value === 'sorteado' ? parejas.value.filter((p) => !torneo.value.parejas[p.id]) : []))
const hayResultados = computed(() => !!torneo.value?.sorteado && torneo.value.partidos.some((m) => m.g))
const nombre = (id) => esc(nombrePareja(torneo.value, id))
const conNumero = (id) => {
  const quienes = integrantes(torneo.value, id)
  return `#${torneo.value.parejas[id]?.numero ?? '?'} ${nombrePareja(torneo.value, id)}${quienes ? ` (${quienes})` : ''}`
}

/** Título corto de un partido: "Partido 3", "Final" o "Por el 3.er lugar" */
function tituloPartido(m) {
  const t = torneo.value
  if (m.tercer) return 'Por el 3.er lugar'
  if (t.final?.id === m.id) return 'Final'
  return `Partido ${t.partidos.filter((x) => !x.tercer).findIndex((x) => x.id === m.id) + 1}`
}

/** Ventana con una lista de botones grandes. Devuelve el valor tocado o null si se cancela. */
async function elegir({ titulo, texto, opciones }) {
  let elegido = null
  const botones = opciones
    .map(
      (o, i) => `
      <button type="button" class="btn btn-outline-light w-100 text-start px-3 py-2 mb-2 opcion-elegir" data-i="${i}">
        <span class="d-block fw-bold">${esc(o.titulo)}</span>
        ${o.detalle ? `<span class="d-block small mt-1" style="opacity:.7">${esc(o.detalle)}</span>` : ''}
      </button>`,
    )
    .join('')
  await Swal.fire({
    title: titulo,
    html: `${texto ? `<p class="mb-3">${texto}</p>` : ''}<div class="text-start" style="max-height:55vh;overflow:auto">${botones}</div>`,
    showConfirmButton: false,
    showCancelButton: true,
    cancelButtonText: 'Cancelar',
    ...OSCURO,
    didOpen: (el) =>
      el.querySelectorAll('.opcion-elegir').forEach((b) =>
        b.addEventListener('click', () => {
          elegido = opciones[Number(b.dataset.i)].valor
          Swal.close()
        }),
      ),
  })
  return elegido
}

/** Marcar quién ganó: basta con tocar la pareja ganadora */
async function marcar(m) {
  const t = torneo.value
  const ayuda = m.tercer ? 'Toca la pareja que gana el 3.er lugar.' : t.final?.id === m.id ? 'Toca la pareja campeona.' : 'Toca la pareja que ganó. La otra queda fuera del torneo.'
  const g = await elegir({
    titulo: '¿Quién ganó?',
    texto: `<span style="opacity:.75">${tituloPartido(m)} · ${ayuda}<br>Si te equivocas, lo deshaces en "Jugados".</span>`,
    opciones: [m.a, m.b].map((id) => ({ valor: id, titulo: conNumero(id) })),
  })
  if (g) hacer(() => guardarResultado(m.id, g, { pa: null, pb: null, wo: false }), `Ganó ${nombrePareja(t, g)}`)
}

/** Deshacer el resultado de un partido jugado */
async function deshacer(m) {
  const ok = await confirmar({
    icon: 'warning',
    title: '¿Deshacer el resultado?',
    html: `<b>${nombre(m.a)}</b> vs <b>${nombre(m.b)}</b> vuelve a quedar por jugar y <b>${nombre(m.g === m.a ? m.b : m.a)}</b> vuelve al torneo.`,
    confirmButtonText: 'Sí, deshacer',
    confirmButtonColor: '#e4002b',
  })
  if (ok) hacer(() => deshacerResultado(m.id), 'Resultado borrado')
}

/** Cambiar rival en dos pasos: a quién se le busca otro rival y contra quién juega ahora */
async function cambiarRivales(m) {
  const t = torneo.value
  const quien = await elegir({
    titulo: 'Cambiar rival',
    texto: `${tituloPartido(m)}: <b>${nombre(m.a)}</b> contra <b>${nombre(m.b)}</b>.<br><span style="opacity:.75">¿A qué pareja le buscamos otro rival?</span>`,
    opciones: [m.a, m.b].map((id) => ({ valor: id, titulo: conNumero(id) })),
  })
  if (!quien) return
  const sale = quien === m.a ? m.b : m.a
  const opciones = t.esperando.map((c) => ({
    valor: c,
    titulo: conNumero(c),
    detalle: `Está esperando rival. #${t.parejas[sale]?.numero} se queda esperando.`,
  }))
  pendientes.value.forEach((p) => {
    if (p.id === m.id || p.tercer) return
    ;[
      [p.a, p.b],
      [p.b, p.a],
    ].forEach(([c, su]) => opciones.push({ valor: c, titulo: conNumero(c), detalle: `Iba a jugar contra #${t.parejas[su]?.numero}. A cambio, #${t.parejas[sale]?.numero} juega contra #${t.parejas[su]?.numero}.` }))
  })
  if (!opciones.length) return Swal.fire({ icon: 'info', title: 'No hay con quién cambiar', text: 'No hay otras parejas por jugar ni esperando rival.', ...OSCURO })
  const nuevo = await elegir({
    titulo: 'Nuevo rival',
    texto: `¿Contra quién juega ahora <b>${nombre(quien)}</b>?`,
    opciones,
  })
  if (nuevo) hacer(() => cambiarRival(sale, nuevo), `${nombrePareja(t, quien)} ahora juega contra ${nombrePareja(t, nuevo)}`)
}

async function quitar(m) {
  const ok = await confirmar({
    icon: 'question',
    title: '¿Quitar este partido?',
    html: `<b>${nombre(m.a)}</b> y <b>${nombre(m.b)}</b> quedan esperando rival. Luego armas el partido a mano o con "Emparejar automático".`,
    confirmButtonText: 'Quitar partido',
  })
  if (ok) hacer(() => quitarPartidoPendiente(m.id), 'Partido quitado')
}

/** Armar a mano un partido entre dos parejas que esperan rival */
async function armar() {
  const t = torneo.value
  const ops = t.esperando.map((id) => `<option value="${esc(id)}">${esc(conNumero(id))} · ${t.jugados[id] || 0} jugados</option>`).join('')
  const r = await Swal.fire({
    title: 'Armar partido',
    html: `
      <div class="text-start">
        <label class="small mb-1" for="pa1">Pareja 1</label><select id="pa1" class="form-select mb-3">${ops}</select>
        <label class="small mb-1" for="pa2">Pareja 2</label><select id="pa2" class="form-select">${ops}</select>
      </div>`,
    didOpen: () => {
      const b = document.getElementById('pa2')
      if (b.options.length > 1) b.selectedIndex = 1
    },
    showCancelButton: true,
    confirmButtonText: 'Armar',
    cancelButtonText: 'Cancelar',
    ...OSCURO,
    preConfirm: () => {
      const a = document.getElementById('pa1').value
      const b = document.getElementById('pa2').value
      if (a === b) {
        Swal.showValidationMessage('Elige dos parejas distintas')
        return false
      }
      return { a, b }
    },
  })
  if (r.isConfirmed) hacer(() => armarAMano(r.value.a, r.value.b), 'Partido armado')
}
const emparejar = () => hacer(emparejarAhora, 'Partidos armados')

async function retirar(id) {
  const ok = await confirmar({
    icon: 'warning',
    title: '¿Retirar del torneo?',
    html: `<b>${nombre(id)}</b> queda fuera (por ejemplo, si se fue o no se presentó).`,
    confirmButtonText: 'Retirar',
    confirmButtonColor: '#e4002b',
  })
  if (ok) hacer(() => retirarPareja(id), 'Pareja retirada')
}

/** Mete al torneo una pareja que se inscribió después del comienzo */
async function meter(p) {
  const ok = await confirmar({
    icon: 'question',
    title: '¿Meter al torneo?',
    html: `<b>${esc(nombreDe(p))}</b> entra esperando rival y juega con la próxima pareja disponible (las que llevan menos partidos van primero). No se borra nada.`,
    confirmButtonText: 'Sí, meterla',
  })
  if (ok) hacer(() => meterPareja(p), 'Pareja metida al torneo')
}

/* ---------- Parejas: agregar, editar, borrar ---------- */
const form = ref(null) // { id | null, j1, j2, nombre }
const ocupados = computed(() => {
  const m = new Map()
  parejas.value.forEach((p) => {
    if (p.id === form.value?.id) return
    m.set(p.jugador1.id, true)
    m.set(p.jugador2.id, true)
  })
  return m
})

const nuevaPareja = () => (form.value = { id: null, j1: null, j2: null, nombre: '' })
const editar = (p) => (form.value = { id: p.id, j1: p.jugador1, j2: p.jugador2, nombre: p.nombre_pareja })

async function guardarPareja() {
  const f = form.value
  const ok = await hacer(async () => {
    if (!f.id) return inscribir(f.j1, f.j2, f.nombre)
    await editarPareja(f.id, f.j1, f.j2, f.nombre)
    if (enCuadro(f.id) || torneo.value?.parejas?.[f.id]) {
      const actual = parejas.value.find((p) => p.id === f.id)
      await actualizarPareja({ id: f.id, jugador1: f.j1, jugador2: f.j2, nombre_pareja: f.nombre.trim(), numero: actual?.numero })
    }
  }, f.id ? 'Pareja actualizada' : 'Pareja agregada')
  if (!ok) return
  if (f.id) return (form.value = null)
  // Para cargar muchas parejas seguidas: el formulario queda listo para la siguiente
  nuevaPareja()
  await nextTick()
  document.getElementById('admin-j1')?.focus()
}

async function borrarPareja(p) {
  if (enCuadro(p.id)) {
    return Swal.fire({
      icon: 'info',
      title: 'Está jugando el torneo',
      html: `<b>${esc(nombreDe(p))}</b> ya está en el torneo. Si se va, márcale W.O. en su partido o usa <b>Retirar</b> en Torneo → Esperando rival.`,
      ...OSCURO,
    })
  }
  const ok = await confirmar({
    icon: 'warning',
    title: '¿Borrar esta pareja?',
    text: `#${p.numero} ${nombreDe(p)}. Podrán volver a inscribirse.`,
    confirmButtonText: 'Sí, borrar',
    confirmButtonColor: '#e4002b',
  })
  if (ok) hacer(() => borrarInscripcion(p.id), 'Pareja borrada')
}

/* ---------- Salas de juego ---------- */
const salas = computed(() => [...lobby.value.jugando, ...lobby.value.espera])

async function cerrarUna(s) {
  const ok = await confirmar({
    icon: 'warning',
    title: `¿Cerrar la sala ${s.codigo}?`,
    text: `Se borra la sala y la partida. ${s.conectados} persona(s) conectada(s) verán "Esta sala ya no existe".`,
    confirmButtonText: 'Cerrar sala',
    confirmButtonColor: '#e4002b',
  })
  if (ok) hacer(() => cerrarSala(s.codigo), 'Sala cerrada')
}

async function limpiar() {
  let n = 0
  const ok = await hacer(async () => (n = await limpiarAbandonadas()))
  if (ok) aviso(n ? `${n} sala(s) abandonada(s) borradas` : 'No había salas abandonadas')
}

const enlacePublico = computed(() => location.href.split('#')[0] + '#/40-Prolipa/torneo')
</script>

<template>
  <div class="admin">
    <header class="page-head d-flex flex-wrap justify-content-between align-items-end gap-3">
      <div>
        <span class="eyebrow"><i class="bi bi-shield-lock-fill"></i>Solo organizadores</span>
        <h1>Administración del torneo</h1>
        <p>Inscripciones, partidos, resultados y salas. Lo que cambies aquí se ve al instante en la página pública.</p>
      </div>
      <div v-if="sesion.usuario" class="d-flex align-items-center gap-2">
        <span class="small text-soft">{{ sesion.usuario.email }}</span>
        <button class="btn btn-sm btn-outline-light" @click="salir"><i class="bi bi-box-arrow-right me-1"></i>Salir</button>
      </div>
    </header>

    <div v-if="sesion.cargando" class="text-center py-5"><div class="spinner-border text-warning"></div></div>

    <!-- Inicio de sesión -->
    <div v-else-if="!sesion.usuario" class="panel form-dark login">
      <h2 class="h5 mb-3">Entrar como administrador</h2>
      <form @submit.prevent="login">
        <label class="form-label" for="correo">Correo</label>
        <input id="correo" v-model="correo" type="email" class="form-control mb-3" autocomplete="username" required />
        <label class="form-label" for="clave">Contraseña</label>
        <input id="clave" v-model="clave" type="password" class="form-control mb-3" autocomplete="current-password" required />
        <button class="btn btn-quito-gold w-100" :disabled="entrando">{{ entrando ? 'Entrando…' : 'Entrar' }}</button>
      </form>
    </div>

    <!-- Cuenta sin permiso -->
    <div v-else-if="!sesion.esAdmin" class="panel login">
      <h2 class="h5"><i class="bi bi-exclamation-triangle text-warning me-1"></i>Esta cuenta todavía no es administradora</h2>
      <p class="text-soft">En la consola de Firebase, en <b>Realtime Database → Datos</b>, agrega <code>admins / (este UID) = true</code>:</p>
      <div class="d-flex gap-2 align-items-center mb-2">
        <code class="uid">{{ sesion.usuario.uid }}</code>
        <button class="btn btn-sm btn-outline-light" @click="copiarUid"><i class="bi bi-clipboard"></i></button>
      </div>
      <p class="small text-soft mb-0">Luego recarga esta página.</p>
    </div>

    <!-- Administrador -->
    <template v-else>
      <ul class="nav nav-pills pestanas mb-3">
        <li class="nav-item">
          <button class="nav-link" :class="{ active: pestana === 'torneo' }" @click="pestana = 'torneo'"><i class="bi bi-trophy me-1"></i>Torneo</button>
        </li>
        <li class="nav-item">
          <button class="nav-link" :class="{ active: pestana === 'parejas' }" @click="pestana = 'parejas'">
            <i class="bi bi-people me-1"></i>Parejas <span class="badge text-bg-dark">{{ parejas.length }}</span>
          </button>
        </li>
        <li class="nav-item">
          <button class="nav-link" :class="{ active: pestana === 'salas' }" @click="pestana = 'salas'">
            <i class="bi bi-controller me-1"></i>Salas de juego <span class="badge text-bg-dark">{{ salas.length }}</span>
          </button>
        </li>
      </ul>

      <!-- ===== TORNEO ===== -->
      <template v-if="pestana === 'torneo'">
        <!-- Antes de comenzar -->
        <div v-if="etapa !== 'sorteado'" class="row g-4">
          <div class="col-lg-5">
            <div class="panel">
              <span class="chip mb-2" :class="etapa === 'abiertas' ? 'chip-gold' : 'chip-amber'">
                {{ etapa === 'abiertas' ? 'Inscripciones abiertas' : 'Inscripciones cerradas' }}
              </span>
              <div class="grande">{{ parejas.length }}</div>
              <div class="text-soft mb-3">parejas inscritas</div>
              <p v-if="parejas.length >= 2" class="small">
                Se arman al azar <b>{{ Math.floor(parejas.length / 2) }}</b> partidos.
                <template v-if="parejas.length % 2">Una pareja espera y juega con la primera que gane: nadie pasa sin jugar.</template>
              </p>
              <p v-else class="small text-warning"><i class="bi bi-info-circle me-1"></i>Se necesitan al menos 2 parejas para comenzar.</p>
              <button class="btn btn-quito-gold w-100 mb-2" :disabled="parejas.length < 2 || ocupado" @click="sortear"><i class="bi bi-play-fill me-1"></i>Comenzar el torneo</button>
              <button v-if="etapa === 'abiertas'" class="btn btn-outline-light w-100 btn-sm mb-2" :disabled="ocupado" @click="cerrar">
                <i class="bi bi-lock me-1"></i>Cerrar inscripciones (sin comenzar)
              </button>
              <button v-else class="btn btn-outline-light w-100 btn-sm mb-2" :disabled="ocupado" @click="abrir"><i class="bi bi-unlock me-1"></i>Volver a abrir inscripciones</button>
              <button class="btn btn-outline-light w-100 btn-sm" @click="pestana = 'parejas'"><i class="bi bi-people me-1"></i>Agregar, editar o borrar parejas</button>
            </div>
          </div>
          <div class="col-lg-7">
            <div class="panel pasos">
              <h2 class="h6 mb-3">Cómo funciona el torneo</h2>
              <ol class="small mb-0">
                <li><b>Inscripciones:</b> la gente se inscribe sola. En <b>Parejas</b> puedes agregar, corregir o borrar.</li>
                <li><b>Comenzar:</b> se arman al azar los primeros partidos con todas las parejas.</li>
                <li><b>Eliminación:</b> la pareja que pierde queda fuera. La que gana espera a su siguiente rival.</li>
                <li><b>Siguientes partidos:</b> se arman solos; juegan primero las que llevan menos partidos, así nadie avanza sin jugar.</li>
                <li><b>Cambios:</b> puedes cambiar rivales de un partido por jugar, armar partidos a mano o meter parejas que lleguen tarde.</li>
                <li><b>Podio:</b> al final quedan 1.º, 2.º y 3.er lugar.</li>
              </ol>
            </div>
          </div>
        </div>

        <!-- Torneo en curso -->
        <template v-else>
          <div class="resumen panel mb-3">
            <div>
              <span class="chip" :class="torneo.terminado ? 'chip-gold' : ''">{{ torneo.terminado ? 'Torneo terminado' : 'Torneo en curso' }}</span>
              <div class="mt-2">
                <b>{{ torneo.activas.length }}</b> pareja(s) siguen en carrera · <b>{{ jugadosLista.length }}</b> de {{ totalPartidos }} partidos jugados
              </div>
              <div v-if="torneo.campeon" class="mt-1 campeon"><i class="bi bi-trophy-fill me-1"></i>Campeones: {{ nombrePareja(torneo, torneo.campeon) }}</div>
              <div v-if="torneo.subcampeon" class="small text-soft">2.º lugar: {{ nombrePareja(torneo, torneo.subcampeon) }}</div>
              <div v-if="torneo.tercero" class="small text-soft">3.er lugar: {{ nombrePareja(torneo, torneo.tercero) }}</div>
            </div>
            <div class="d-flex flex-wrap gap-2">
              <a :href="enlacePublico" target="_blank" class="btn btn-sm btn-outline-light"><i class="bi bi-box-arrow-up-right me-1"></i>Ver página pública</a>
              <button v-if="!hayResultados" class="btn btn-sm btn-outline-light" :disabled="ocupado" @click="sortear"><i class="bi bi-shuffle me-1"></i>Volver a sortear</button>
              <button class="btn btn-sm btn-outline-danger" :disabled="ocupado" @click="reiniciar"><i class="bi bi-arrow-counterclockwise me-1"></i>Reiniciar torneo</button>
            </div>
          </div>

          <div v-if="tardias.length" class="alert alert-warning py-2 small">
            <div class="mb-2"><i class="bi bi-exclamation-triangle me-1"></i>{{ tardias.length }} pareja(s) se inscribieron después de comenzar y no están jugando:</div>
            <div class="d-flex flex-wrap gap-2">
              <button v-for="p in tardias" :key="p.id" class="btn btn-sm btn-quito-gold" :disabled="ocupado" @click="meter(p)">
                <i class="bi bi-box-arrow-in-right me-1"></i>Meter #{{ p.numero }} {{ nombreDe(p) }}
              </button>
            </div>
          </div>

          <div class="row g-3">
            <div class="col-lg-7 col-xxl-8">
              <div class="panel mb-3">
                <h2 class="h6 mb-3"><i class="bi bi-play-circle text-quito-gold me-2"></i>Por jugar ({{ pendientes.length }})</h2>
                <p v-if="!pendientes.length" class="small text-soft mb-0">{{ torneo.terminado ? 'Ya se jugaron todos los partidos.' : 'No hay partidos armados.' }}</p>
                <div class="rejilla-partidos">
                  <PartidoCard v-for="m in pendientes" :key="m.id" :torneo="torneo" :partido="m">
                    <button class="btn btn-sm btn-quito-gold" :disabled="ocupado" @click="marcar(m)"><i class="bi bi-hand-index me-1"></i>Marcar ganador</button>
                    <template v-if="!m.tercer">
                      <button class="btn btn-sm btn-outline-light" :disabled="ocupado" @click="cambiarRivales(m)"><i class="bi bi-arrow-left-right me-1"></i>Cambiar rival</button>
                      <button class="btn btn-sm btn-outline-light" :disabled="ocupado" title="Quitar partido" aria-label="Quitar partido" @click="quitar(m)"><i class="bi bi-x-lg"></i></button>
                    </template>
                  </PartidoCard>
                </div>
              </div>

              <div v-if="torneo.esperando.length && !torneo.campeon" class="panel mb-3">
                <h2 class="h6 mb-2"><i class="bi bi-hourglass-split text-quito-gold me-2"></i>Esperando rival ({{ torneo.esperando.length }})</h2>
                <p class="small text-soft">Juegan con la próxima pareja que gane. Si quieres, arma el partido tú.</p>
                <div v-for="id in torneo.esperando" :key="id" class="item">
                  <span class="num">{{ torneo.parejas[id]?.numero }}</span>
                  <span class="flex-grow-1 min-w-0">
                    <span class="d-block text-truncate">{{ nombrePareja(torneo, id) }}</span>
                    <span v-if="integrantes(torneo, id)" class="d-block small text-soft text-truncate">{{ integrantes(torneo, id) }}</span>
                  </span>
                  <span class="small text-soft text-nowrap">{{ torneo.jugados[id] || 0 }} jugados</span>
                  <button class="btn btn-sm btn-outline-danger" :disabled="ocupado" @click="retirar(id)">Retirar</button>
                </div>
                <div v-if="torneo.esperando.length >= 2" class="d-flex flex-wrap gap-2 mt-3">
                  <button class="btn btn-sm btn-quito-gold" :disabled="ocupado" @click="armar"><i class="bi bi-plus-lg me-1"></i>Armar partido a mano</button>
                  <button class="btn btn-sm btn-outline-light" :disabled="ocupado" @click="emparejar"><i class="bi bi-magic me-1"></i>Emparejar automático</button>
                </div>
              </div>

              <div v-if="jugadosLista.length" class="panel">
                <h2 class="h6 mb-3"><i class="bi bi-check2-square text-quito-gold me-2"></i>Jugados ({{ jugadosLista.length }})</h2>
                <div class="rejilla-partidos">
                  <PartidoCard v-for="m in jugadosLista" :key="m.id" :torneo="torneo" :partido="m">
                    <button class="btn btn-sm btn-outline-light" :disabled="ocupado" @click="deshacer(m)"><i class="bi bi-arrow-counterclockwise me-1"></i>Deshacer</button>
                  </PartidoCard>
                </div>
              </div>
            </div>

            <div class="col-lg-5 col-xxl-4">
              <div class="panel">
                <h2 class="h6 mb-3"><i class="bi bi-list-ol text-quito-gold me-2"></i>Listado general</h2>
                <ListadoParejas :torneo="torneo" />
              </div>
            </div>
          </div>
        </template>
      </template>

      <!-- ===== PAREJAS ===== -->
      <template v-else-if="pestana === 'parejas'">
        <div v-if="form" class="panel form-dark mb-3">
          <h2 class="h6 mb-3">{{ form.id ? 'Editar pareja' : 'Agregar pareja' }}</h2>
          <div class="row g-3">
            <div class="col-md-6">
              <BuscadorPersona id="admin-j1" v-model="form.j1" etiqueta="Jugador 1" :usuarios="usuarios" :inscritos="ocupados" :excluir-id="form.j2?.id ?? null" />
            </div>
            <div class="col-md-6">
              <BuscadorPersona id="admin-j2" v-model="form.j2" etiqueta="Jugador 2" :usuarios="usuarios" :inscritos="ocupados" :excluir-id="form.j1?.id ?? null" />
            </div>
            <div class="col-md-6">
              <label class="form-label" for="admin-nombre">Nombre de la pareja <span class="text-soft fw-normal">(opcional)</span></label>
              <input id="admin-nombre" v-model="form.nombre" class="form-control" maxlength="40" placeholder="Ej: Los Chullas" />
            </div>
          </div>
          <div class="d-flex gap-2 mt-3">
            <button class="btn btn-quito-gold" :disabled="!form.j1 || !form.j2 || ocupado" @click="guardarPareja"><i class="bi bi-check-lg me-1"></i>Guardar</button>
            <button class="btn btn-outline-light" @click="form = null">Cancelar</button>
          </div>
        </div>

        <div class="panel">
          <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
            <h2 class="h6 mb-0">Parejas inscritas ({{ parejas.length }})</h2>
            <button v-if="!form" class="btn btn-sm btn-quito-gold" @click="nuevaPareja"><i class="bi bi-plus-lg me-1"></i>Agregar pareja</button>
          </div>
          <p class="small text-soft">Como administrador puedes agregar y corregir parejas aunque las inscripciones estén cerradas.</p>
          <p v-if="!parejas.length" class="text-soft small mb-0">Nadie se ha inscrito todavía.</p>
          <div v-for="p in parejas" :key="p.id" class="item">
            <span class="num">{{ p.numero }}</span>
            <div class="flex-grow-1 min-w-0">
              <div class="fw-bold text-truncate">{{ nombreDe(p) }}</div>
              <div class="small text-soft">
                <span v-if="p.nombre_pareja">"{{ p.nombre_pareja }}"</span>
                <span v-if="etapa === 'sorteado'" class="chip ms-1" :class="enCuadro(p.id) ? 'chip-gold' : 'chip-amber'">{{ enCuadro(p.id) ? 'En el torneo' : 'Fuera del torneo' }}</span>
              </div>
            </div>
            <button class="btn btn-sm btn-outline-light" :disabled="ocupado" title="Editar pareja" @click="editar(p)"><i class="bi bi-pencil"></i></button>
            <button class="btn btn-sm btn-outline-danger" :disabled="ocupado" title="Borrar pareja" @click="borrarPareja(p)"><i class="bi bi-trash"></i></button>
          </div>
        </div>
      </template>

      <!-- ===== SALAS ===== -->
      <template v-else>
        <div class="panel">
          <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
            <h2 class="h6 mb-0">Salas con gente conectada · {{ lobby.jugadores }} jugador(es)</h2>
            <button class="btn btn-sm btn-outline-light" :disabled="ocupado" @click="limpiar"><i class="bi bi-trash3 me-1"></i>Borrar salas abandonadas</button>
          </div>
          <p class="small text-soft">"Borrar salas abandonadas" quita las salas sin nadie conectado y sin movimiento en la última hora.</p>
          <p v-if="!salas.length" class="text-soft small mb-0">No hay salas con gente ahora mismo.</p>
          <div v-for="s in salas" :key="s.codigo" class="item">
            <span class="codigo">{{ s.codigo }}</span>
            <div class="flex-grow-1 min-w-0">
              <div class="fw-bold text-truncate">{{ s.anfitrion || 'Mesa' }}</div>
              <div class="small text-soft">
                <span class="chip" :class="s.estado === 'jugando' ? 'chip-gold' : ''">{{ s.estado === 'jugando' ? 'Jugando' : 'Esperando' }}</span>
                {{ s.conectados }} conectado(s)<template v-if="s.bots"> · {{ s.bots }} bot(s)</template>
              </div>
            </div>
            <router-link :to="`/40-Prolipa/practica/${s.codigo}`" class="btn btn-sm btn-outline-light" title="Ver sala"><i class="bi bi-eye"></i></router-link>
            <button class="btn btn-sm btn-outline-danger" :disabled="ocupado" title="Cerrar sala" @click="cerrarUna(s)"><i class="bi bi-x-octagon"></i></button>
          </div>
        </div>
      </template>
    </template>
  </div>
</template>

<style scoped>
/* Los partidos se acomodan en varias columnas cuando hay espacio */
.rejilla-partidos {
  display: grid;
  gap: 0.6rem;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr));
  align-items: start;
}
.login {
  max-width: 440px;
}
.uid {
  background: #111;
  padding: 0.4rem 0.6rem;
  border-radius: 8px;
  color: #ffd700;
  word-break: break-all;
}
.pestanas .nav-link {
  color: #ddd;
  border-radius: 999px;
}
.pestanas .nav-link.active {
  background: #ffd700;
  color: #111;
  font-weight: 800;
}
.grande {
  font-size: 3rem;
  font-weight: 900;
  color: #ffd700;
  line-height: 1;
}
.pasos li + li {
  margin-top: 0.5rem;
}
.item {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.55rem 0;
  border-top: 1px solid var(--borde);
}
.min-w-0 {
  min-width: 0;
}
.num {
  font-size: 0.75rem;
  font-weight: 800;
  background: #262a35;
  border-radius: 6px;
  padding: 0.1rem 0.45rem;
}
.codigo {
  font-family: monospace;
  font-weight: 800;
  color: #ffd700;
  letter-spacing: 0.1em;
}
.resumen {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
}
.campeon {
  color: #ffd700;
  font-weight: 800;
}
</style>
