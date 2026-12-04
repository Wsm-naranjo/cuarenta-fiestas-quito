<script setup>
import { computed } from 'vue'
import { nombrePareja, integrantes } from '../online/torneo'

const props = defineProps({
  torneo: { type: Object, required: true },
  partido: { type: Object, required: true },
})

const numero = (id) => props.torneo.parejas?.[id]?.numero
const m = computed(() => props.partido)
const etiqueta = computed(() => {
  if (m.value.tercer) return { texto: 'Por el 3.er lugar', icono: 'bi-award-fill', clase: 'tercer' }
  if (props.torneo.final && props.torneo.final.id === m.value.id) return { texto: 'Final', icono: 'bi-trophy-fill', clase: 'final' }
  const i = props.torneo.partidos.filter((x) => !x.tercer).findIndex((x) => x.id === m.value.id)
  return { texto: `Partido ${i + 1}`, icono: '', clase: '' }
})

function marcador(lado) {
  const r = m.value
  if (!r.g) return ''
  if (r.wo) return r.g === r[lado] ? 'W.O.' : ''
  const v = lado === 'a' ? r.pa : r.pb
  return v ?? ''
}
</script>

<template>
  <div class="partido" :class="[etiqueta.clase, { jugado: !!partido.g }]">
    <div class="cabecera">
      <span class="etiqueta"><i v-if="etiqueta.icono" class="bi me-1" :class="etiqueta.icono"></i>{{ etiqueta.texto }}</span>
      <span v-if="!partido.g" class="estado">Por jugar</span>
    </div>
    <div
      v-for="lado in ['a', 'b']"
      :key="lado"
      class="fila"
      :class="{ ganador: partido.g === partido[lado], perdedor: partido.g && partido.g !== partido[lado] }"
    >
      <span v-if="numero(partido[lado])" class="num">{{ numero(partido[lado]) }}</span>
      <span class="quien">
        <span class="nombre" :title="nombrePareja(torneo, partido[lado])">{{ nombrePareja(torneo, partido[lado]) }}</span>
        <span v-if="integrantes(torneo, partido[lado])" class="integrantes" :title="integrantes(torneo, partido[lado])">{{ integrantes(torneo, partido[lado]) }}</span>
      </span>
      <i v-if="partido.g === partido[lado]" class="bi bi-check-circle-fill marca"></i>
      <span class="pts">{{ marcador(lado) }}</span>
    </div>
    <div v-if="$slots.default" class="acciones"><slot /></div>
  </div>
</template>

<style scoped>
.partido {
  min-width: 0;
  background: #101218;
  border: 1px solid var(--borde);
  border-radius: 12px;
  overflow: hidden;
}
.partido:not(.jugado) {
  border-color: #3d6fc4;
}
.partido.final {
  border-color: rgba(255, 215, 0, 0.7);
  box-shadow: 0 0 0 3px rgba(255, 215, 0, 0.08);
}
.partido.tercer {
  border-color: rgba(217, 163, 91, 0.7);
}
.cabecera {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.4rem 0.75rem;
  font-size: 0.7rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  color: var(--texto-suave);
  border-bottom: 1px solid var(--borde);
}
.final .etiqueta {
  color: var(--quito-gold);
}
.tercer .etiqueta {
  color: #d9a35b;
}
.estado {
  color: #7fb2ff;
}
.fila {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
  padding: 0.55rem 0.75rem;
  font-size: 0.9rem;
}
.fila + .fila {
  border-top: 1px solid var(--borde);
}
.quien {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.nombre,
.integrantes {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.integrantes {
  font-size: 0.75rem;
  font-weight: 400;
  color: var(--texto-suave);
}
.pts {
  font-family: var(--fuente-titulos);
  font-weight: 800;
  min-width: 1.5rem;
  text-align: right;
}
.fila.ganador {
  background: linear-gradient(90deg, rgba(255, 215, 0, 0.16), rgba(255, 215, 0, 0.04));
  font-weight: 700;
  color: var(--quito-gold);
}
.fila.perdedor {
  color: var(--texto-tenue);
}
.fila.perdedor .nombre {
  text-decoration: line-through;
  text-decoration-color: rgba(255, 255, 255, 0.3);
}
.marca {
  font-size: 0.85rem;
}
.num {
  flex-shrink: 0;
  font-size: 0.68rem;
  font-weight: 800;
  min-width: 1.4rem;
  text-align: center;
  background: #262a35;
  border-radius: 6px;
  padding: 0.1rem 0.3rem;
  color: rgba(255, 255, 255, 0.75);
}
.acciones {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  padding: 0.5rem 0.6rem;
  background: #141822;
  border-top: 1px solid var(--borde);
}
</style>
