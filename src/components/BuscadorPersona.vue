<script setup>
import { ref, computed, watch, nextTick } from 'vue'
import Avatar from './Avatar.vue'
import { normalizar } from '../firebase'
import { personaNueva } from '../online/inscripciones'

const props = defineProps({
  modelValue: { type: Object, default: null },
  usuarios: { type: Array, required: true },
  /** Map id → texto (con quién está inscrito) */
  inscritos: { type: Map, default: () => new Map() },
  excluirId: { type: [Number, String], default: null },
  etiqueta: { type: String, required: true },
  id: { type: String, required: true },
  placeholder: { type: String, default: 'Escribe nombre y apellido' },
  /** Deja inscribir a alguien que todavía no está en la lista (nuevo ingreso) */
  permitirNuevo: { type: Boolean, default: true },
})
const emit = defineEmits(['update:modelValue', 'elegido'])

const texto = ref('')
const abierto = ref(false)
const marcado = ref(0)
const entrada = ref(null)

const sugerencias = computed(() => {
  const palabras = normalizar(texto.value).split(' ').filter(Boolean)
  if (!palabras.length || palabras.join('').length < 2) return []
  return props.usuarios
    .filter((u) => u.id !== props.excluirId)
    .filter((u) => {
      const n = normalizar(u.nombre)
      return palabras.every((p) => n.includes(p))
    })
    .slice(0, 8)
})
watch(sugerencias, () => (marcado.value = Math.max(0, sugerencias.value.findIndex((u) => !props.inscritos.has(u.id)))))

const sinResultados = computed(() => normalizar(texto.value).length >= 3 && !sugerencias.value.length)

// Nuevo ingreso: hace falta nombre y apellido, y que no sea exactamente alguien de la lista
const nuevo = computed(() => {
  if (!props.permitirNuevo) return null
  const t = normalizar(texto.value)
  if (t.split(' ').filter((p) => p.length >= 2).length < 2) return null
  if (props.usuarios.some((u) => normalizar(u.nombre) === t)) return null
  const p = personaNueva(texto.value)
  return p.id === props.excluirId ? null : p
})
const nuevoOcupado = computed(() => !!nuevo.value && props.inscritos.has(nuevo.value.id))

function elegir(u) {
  if (!u || props.inscritos.has(u.id)) return
  emit('update:modelValue', u)
  emit('elegido', u)
  texto.value = ''
  abierto.value = false
}
const cerrarLuego = () => setTimeout(() => (abierto.value = false), 150)
async function quitar() {
  emit('update:modelValue', null)
  await nextTick()
  entrada.value?.focus()
}

function mover(paso) {
  const n = opciones.value.length
  if (!n) return
  abierto.value = true
  marcado.value = (marcado.value + paso + n) % n
}
// Opciones del menú: las sugerencias y, al final, "agregar como nuevo ingreso"
const opciones = computed(() => (nuevo.value && !nuevoOcupado.value ? [...sugerencias.value, nuevo.value] : sugerencias.value))
watch(opciones, () => {
  if (marcado.value >= opciones.value.length) marcado.value = 0
})
function enter() {
  const u = opciones.value[marcado.value]
  if (u) elegir(u)
}

defineExpose({ focus: () => entrada.value?.focus() })
</script>

<template>
  <div class="buscador form-dark">
    <label class="form-label" :for="id">{{ etiqueta }}</label>

    <div v-if="modelValue" class="elegido">
      <Avatar :usuario="modelValue" size="sm" />
      <div class="min-w-0 flex-grow-1">
        <div class="fw-bold text-truncate">{{ modelValue.nombre }}</div>
        <div class="small text-soft text-truncate">{{ modelValue.departamento }}</div>
      </div>
      <button type="button" class="btn btn-sm btn-outline-light" :aria-label="'Cambiar ' + etiqueta" @click="quitar">Cambiar</button>
    </div>

    <div v-else class="position-relative">
      <input
        :id="id"
        ref="entrada"
        v-model="texto"
        class="form-control form-control-lg"
        :placeholder="placeholder"
        autocomplete="off"
        role="combobox"
        :aria-expanded="abierto && opciones.length > 0"
        @focus="abierto = true"
        @input="abierto = true"
        @blur="cerrarLuego"
        @keydown.down.prevent="mover(1)"
        @keydown.up.prevent="mover(-1)"
        @keydown.esc="abierto = false"
        @keydown.enter.prevent="enter"
      />
      <ul v-if="abierto && sugerencias.length" class="lista" role="listbox">
        <li v-for="(u, i) in sugerencias" :key="u.id">
          <button
            type="button"
            class="opcion"
            :class="{ marcada: i === marcado }"
            :disabled="inscritos.has(u.id)"
            @mousedown.prevent="elegir(u)"
            @mouseenter="marcado = i"
          >
            <Avatar :usuario="u" size="sm" />
            <span class="min-w-0 flex-grow-1 text-start">
              <span class="d-block fw-semibold text-truncate">{{ u.nombre }}</span>
              <span class="d-block small text-soft text-truncate">{{ u.departamento }}</span>
            </span>
            <span v-if="inscritos.has(u.id)" class="chip chip-amber">Ya inscrito</span>
            <kbd v-else-if="i === marcado" class="tecla">Enter</kbd>
          </button>
        </li>
        <li v-if="nuevo && !nuevoOcupado" class="separado">
          <button
            type="button"
            class="opcion"
            :class="{ marcada: marcado === sugerencias.length }"
            @mousedown.prevent="elegir(nuevo)"
            @mouseenter="marcado = sugerencias.length"
          >
            <span class="icono-nuevo"><i class="bi bi-person-plus-fill"></i></span>
            <span class="min-w-0 flex-grow-1 text-start">
              <span class="d-block fw-semibold text-truncate">Agregar «{{ nuevo.nombre }}»</span>
              <span class="d-block small text-soft">No está en la lista: nuevo ingreso</span>
            </span>
            <kbd v-if="marcado === sugerencias.length" class="tecla">Enter</kbd>
          </button>
        </li>
      </ul>

      <div v-if="sinResultados" class="no-esta mt-2">
        <div class="small text-warning"><i class="bi bi-exclamation-circle me-1"></i>No aparece en la lista de colaboradores.</div>
        <template v-if="permitirNuevo">
          <button v-if="nuevo && !nuevoOcupado" type="button" class="btn btn-sm btn-outline-light mt-2" @mousedown.prevent="elegir(nuevo)">
            <i class="bi bi-person-plus me-1"></i>Es nuevo ingreso: usar «{{ nuevo.nombre }}»
          </button>
          <div v-else-if="nuevoOcupado" class="small text-soft mt-1">«{{ nuevo.nombre }}» ya está inscrito en otra pareja.</div>
          <div v-else class="small text-soft mt-1">Si entró hace poco a Prolipa, escribe su nombre y apellido completos.</div>
        </template>
      </div>
      <div v-else-if="permitirNuevo && !texto" class="small text-soft mt-2">
        <i class="bi bi-person-plus me-1"></i>¿No apareces en la lista? Escribe tu nombre y apellido completos y elige <b>Agregar</b>.
      </div>
    </div>
  </div>
</template>

<style scoped>
.elegido {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  background: #0f1116;
  border: 2px solid #ffd700;
  border-radius: 12px;
  padding: 0.6rem 0.75rem;
}
.lista {
  position: absolute;
  z-index: 20;
  left: 0;
  right: 0;
  top: calc(100% + 4px);
  list-style: none;
  margin: 0;
  padding: 0.3rem;
  background: var(--superficie-2);
  border: 1px solid var(--borde-fuerte);
  border-radius: 12px;
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.6);
  max-height: 340px;
  overflow-y: auto;
}
.opcion {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  width: 100%;
  background: none;
  border: 0;
  border-radius: 8px;
  padding: 0.45rem 0.5rem;
  color: #fff;
}
.opcion.marcada:not(:disabled) {
  background: rgba(255, 215, 0, 0.12);
}
.opcion:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.separado {
  border-top: 1px solid var(--borde);
  margin-top: 0.3rem;
  padding-top: 0.3rem;
}
.icono-nuevo {
  flex-shrink: 0;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 215, 0, 0.15);
  color: var(--quito-gold);
}
.tecla {
  flex-shrink: 0;
  font-size: 0.65rem;
  background: #262a35;
  color: var(--texto-suave);
  border-radius: 5px;
  padding: 0.1rem 0.35rem;
}
.min-w-0 {
  min-width: 0;
}
</style>
