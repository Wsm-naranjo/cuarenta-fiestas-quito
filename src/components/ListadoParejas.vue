<script setup>
import { computed } from 'vue'
import { nombrePareja, integrantes } from '../online/torneo'

const props = defineProps({
  torneo: { type: Object, required: true },
})

/** Todas las parejas: primero las que siguen en carrera (más ganados), luego las eliminadas (la última primero) */
const filas = computed(() => {
  const t = props.torneo
  const orden = new Map(t.eliminadas.map((id, i) => [id, i]))
  const enJuego = new Set(t.pendientes.flatMap((m) => [m.a, m.b]))
  return Object.keys(t.parejas)
    .map((id) => {
      let estado
      if (t.campeon === id) estado = { texto: 'Campeones', clase: 'oro', icono: 'bi-trophy-fill' }
      else if (t.subcampeon === id) estado = { texto: '2.º lugar', clase: 'plata', icono: 'bi-2-circle-fill' }
      else if (t.tercero === id) estado = { texto: '3.er lugar', clase: 'bronce', icono: 'bi-3-circle-fill' }
      else if (!orden.has(id)) estado = enJuego.has(id) ? { texto: 'Por jugar', clase: 'vivo', icono: 'bi-play-circle' } : { texto: 'Espera rival', clase: 'espera', icono: 'bi-hourglass-split' }
      else {
        const m = t.fueraEn?.[id]
        estado = m
          ? { texto: `Perdió con #${t.parejas[m.g]?.numero ?? '?'}`, clase: 'fuera', icono: 'bi-x-circle', titulo: `Perdió contra ${nombrePareja(t, m.g)}` }
          : { texto: 'Se retiró', clase: 'fuera', icono: 'bi-box-arrow-right' }
      }
      const enCarrera = !orden.has(id)
      return { id, numero: t.parejas[id].numero, jugados: t.jugados[id] || 0, ganados: t.ganados[id] || 0, enCarrera, salida: orden.get(id) ?? -1, estado }
    })
    .sort((x, y) => y.enCarrera - x.enCarrera || (x.enCarrera ? y.ganados - x.ganados || x.numero - y.numero : y.salida - x.salida))
})
</script>

<template>
  <div class="listado">
    <div class="encabezado">
      <span>Pareja</span>
      <span class="n" title="Partidos ganados">Ganados</span>
      <span class="est">Estado</span>
    </div>
    <div v-for="f in filas" :key="f.id" class="fila" :class="{ eliminada: !f.enCarrera && !['oro', 'plata', 'bronce'].includes(f.estado.clase) }">
      <span class="pareja">
        <span class="num">{{ f.numero }}</span>
        <span class="quien">
          <span class="nombre" :title="nombrePareja(torneo, f.id)">{{ nombrePareja(torneo, f.id) }}</span>
          <span v-if="integrantes(torneo, f.id)" class="integrantes" :title="integrantes(torneo, f.id)">{{ integrantes(torneo, f.id) }}</span>
        </span>
      </span>
      <span class="n">{{ f.ganados }}</span>
      <span class="est">
        <span class="estado" :class="f.estado.clase" :title="f.estado.titulo"><i class="bi me-1" :class="f.estado.icono"></i>{{ f.estado.texto }}</span>
        <slot :id="f.id" :fila="f" />
      </span>
    </div>
  </div>
</template>

<style scoped>
.listado {
  font-size: 0.9rem;
}
.encabezado,
.fila {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 4.5rem minmax(8.5rem, auto);
  align-items: center;
  gap: 0.75rem;
  padding: 0.5rem 0.25rem;
}
.encabezado {
  font-size: 0.7rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  color: var(--texto-suave);
  border-bottom: 1px solid var(--borde);
}
.fila + .fila {
  border-top: 1px solid var(--borde);
}
.fila.eliminada {
  color: var(--texto-tenue);
}
.pareja {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
}
.quien {
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.integrantes {
  font-size: 0.75rem;
  color: var(--texto-suave);
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.nombre {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.n {
  text-align: center;
  font-family: var(--fuente-titulos);
  font-weight: 800;
}
.est {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.4rem;
  flex-wrap: wrap;
}
.estado {
  font-size: 0.75rem;
  font-weight: 700;
  white-space: nowrap;
}
.oro {
  color: var(--quito-gold);
}
.plata {
  color: #c9ced6;
}
.bronce {
  color: #d9a35b;
}
.vivo {
  color: #7fb2ff;
}
.espera {
  color: #f0b44c;
}
.fuera {
  color: var(--texto-tenue);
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
@media (max-width: 575.98px) {
  .encabezado,
  .fila {
    grid-template-columns: minmax(0, 1fr) 2.5rem auto;
    gap: 0.5rem;
  }
  .encabezado .n {
    font-size: 0;
  }
  .encabezado .n::after {
    content: 'G';
    font-size: 0.7rem;
  }
}
</style>
