<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import PartidoCard from '../../components/PartidoCard.vue'
import ListadoParejas from '../../components/ListadoParejas.vue'
import { escucharTorneo, nombrePareja, integrantes } from '../../online/torneo'
import { escucharParejas } from '../../online/inscripciones'

const torneo = ref(null)
const cargando = ref(true)
const error = ref('')
const inscritas = ref(0)
const offs = []

const pendientes = computed(() => (torneo.value?.sorteado ? torneo.value.partidos.filter((m) => !m.g) : []))
const jugados = computed(() => (torneo.value?.sorteado ? torneo.value.partidos.filter((m) => m.g).sort((x, y) => (y.tf || 0) - (x.tf || 0)) : []))
const podio = computed(() => !!torneo.value && (torneo.value.campeon || torneo.value.final))

onMounted(() => {
  offs.push(
    escucharTorneo(
      (t) => {
        torneo.value = t
        cargando.value = false
      },
      () => {
        error.value = 'No se pudo cargar el torneo. Revisa tu conexión.'
        cargando.value = false
      },
    ),
  )
  offs.push(escucharParejas((l) => (inscritas.value = l.length)))
})
onUnmounted(() => offs.forEach((f) => f?.()))
</script>

<template>
  <div>
    <header class="page-head">
      <span class="eyebrow"><span class="punto-vivo"></span>En vivo</span>
      <h1>Partidos del torneo</h1>
      <p>La pareja que pierde queda fuera; la que gana espera a su siguiente rival. Se actualiza solo con cada resultado.</p>
    </header>

    <div v-if="cargando" class="text-center py-5"><div class="spinner-border text-warning"></div></div>
    <div v-else-if="error" class="alert alert-danger">{{ error }}</div>

    <div v-else-if="!torneo?.sorteado" class="panel vacio-estado">
      <div class="icono"><i class="bi bi-hourglass-split"></i></div>
      <h2>El torneo todavía no comienza</h2>
      <p v-if="torneo">Las inscripciones ya se cerraron con <b>{{ inscritas }}</b> parejas. Pronto se arman los partidos y aquí verás quién juega contra quién.</p>
      <template v-else>
        <p>Hay <b>{{ inscritas }}</b> parejas inscritas. Cuando comience el torneo aquí verás quién juega contra quién.</p>
        <router-link to="/40-Prolipa/parejas" class="btn btn-quito-gold"><i class="bi bi-pencil-square me-1"></i>Inscribir mi pareja</router-link>
      </template>
    </div>

    <template v-else>
      <div v-if="podio" class="podio mb-3">
        <div class="lugar primero">
          <i class="bi bi-trophy-fill"></i>
          <div class="min-w-0">
            <div class="etiqueta">Campeones</div>
            <div class="nombre">{{ torneo.campeon ? nombrePareja(torneo, torneo.campeon) : 'Se juega la final' }}</div>
            <div v-if="integrantes(torneo, torneo.campeon)" class="quienes">{{ integrantes(torneo, torneo.campeon) }}</div>
          </div>
        </div>
        <div class="lugar segundo">
          <span class="medalla">2</span>
          <div class="min-w-0">
            <div class="etiqueta">2.º lugar</div>
            <div class="nombre">{{ torneo.subcampeon ? nombrePareja(torneo, torneo.subcampeon) : 'Por definir' }}</div>
            <div v-if="integrantes(torneo, torneo.subcampeon)" class="quienes">{{ integrantes(torneo, torneo.subcampeon) }}</div>
          </div>
        </div>
        <div class="lugar tercero">
          <span class="medalla">3</span>
          <div class="min-w-0">
            <div class="etiqueta">3.er lugar</div>
            <div class="nombre">{{ torneo.tercero ? nombrePareja(torneo, torneo.tercero) : 'Por jugarse' }}</div>
            <div v-if="integrantes(torneo, torneo.tercero)" class="quienes">{{ integrantes(torneo, torneo.tercero) }}</div>
          </div>
        </div>
      </div>

      <div class="cifras mb-3">
        <div v-if="!torneo.campeon"><b>{{ torneo.activas.length }}</b> siguen en carrera</div>
        <div><b>{{ jugados.length }}</b> partidos jugados</div>
        <div v-if="pendientes.length"><b>{{ pendientes.length }}</b> por jugar</div>
      </div>

      <div class="row g-3">
        <div class="col-lg-6">
          <div v-if="pendientes.length" class="panel mb-3">
            <h2 class="h6 mb-3"><i class="bi bi-play-circle text-quito-gold me-2"></i>Por jugar</h2>
            <div class="d-grid gap-2">
              <PartidoCard v-for="m in pendientes" :key="m.id" :torneo="torneo" :partido="m" />
            </div>
          </div>
          <div v-if="torneo.esperando.length && !torneo.campeon" class="panel mb-3">
            <h2 class="h6 mb-2"><i class="bi bi-hourglass-split text-quito-gold me-2"></i>Esperando rival</h2>
            <p class="small text-soft mb-2">Juegan contra la próxima pareja que gane.</p>
            <div class="d-flex flex-wrap gap-2">
              <span v-for="id in torneo.esperando" :key="id" class="chip">#{{ torneo.parejas[id]?.numero }} {{ nombrePareja(torneo, id) }}<template v-if="integrantes(torneo, id)"> ({{ integrantes(torneo, id) }})</template></span>
            </div>
          </div>
          <div v-if="jugados.length" class="panel">
            <h2 class="h6 mb-3"><i class="bi bi-check2-square text-quito-gold me-2"></i>Resultados</h2>
            <div class="d-grid gap-2">
              <PartidoCard v-for="m in jugados" :key="m.id" :torneo="torneo" :partido="m" />
            </div>
          </div>
        </div>
        <div class="col-lg-6">
          <div class="panel">
            <h2 class="h6 mb-3"><i class="bi bi-list-ol text-quito-gold me-2"></i>Listado general de parejas</h2>
            <ListadoParejas :torneo="torneo" />
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.podio {
  display: grid;
  gap: 0.75rem;
  grid-template-columns: 1fr;
}
@media (min-width: 768px) {
  .podio {
    grid-template-columns: 2fr 1fr 1fr;
  }
}
.lugar {
  display: flex;
  align-items: center;
  gap: 0.9rem;
  min-width: 0;
  padding: 1rem 1.2rem;
  border-radius: var(--radio);
  border: 1px solid var(--borde);
  background: linear-gradient(180deg, var(--superficie-2), var(--superficie));
}
.lugar.primero {
  border-color: rgba(255, 215, 0, 0.6);
  background: linear-gradient(135deg, rgba(255, 215, 0, 0.18), rgba(255, 215, 0, 0.03));
}
.lugar.primero > i {
  font-size: 2.6rem;
  color: var(--quito-gold);
}
.etiqueta {
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--texto-suave);
}
.nombre {
  font-family: var(--fuente-titulos);
  font-weight: 700;
  font-size: 1.05rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.quienes {
  font-size: 0.8rem;
  color: var(--texto-suave);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.primero .nombre {
  font-size: 1.45rem;
  font-weight: 800;
  color: var(--quito-gold);
}
.medalla {
  flex-shrink: 0;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: var(--fuente-titulos);
  font-weight: 800;
  color: #111;
}
.segundo .medalla {
  background: #c9ced6;
}
.tercero .medalla {
  background: #d9a35b;
}
.min-w-0 {
  min-width: 0;
}
.cifras {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 1.5rem;
  color: var(--texto-suave);
  font-size: 0.9rem;
}
.cifras b {
  color: #fff;
  font-family: var(--fuente-titulos);
  font-size: 1.15rem;
}
</style>
