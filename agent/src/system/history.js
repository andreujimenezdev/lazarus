/**
 * Histórico ligero de métricas en memoria (ring buffer). Guarda las últimas
 * MAX_POINTS muestras de cada serie para dibujar mini-gráficas en el panel.
 * No se persiste: al reiniciar el agente, el histórico empieza de cero.
 */
const MAX_POINTS = 120;

const series = {
  cpu: [],
  memory: [],
  temp: [],
  battery: [],
  timestamps: [],
};

function push(arr, value) {
  arr.push(value ?? null);
  if (arr.length > MAX_POINTS) arr.shift();
}

export function record({ cpu, memory, temp, battery }) {
  push(series.cpu, cpu);
  push(series.memory, memory);
  push(series.temp, temp);
  push(series.battery, battery);
  push(series.timestamps, Date.now());
}

export function getHistory() {
  return {
    cpu: [...series.cpu],
    memory: [...series.memory],
    temp: [...series.temp],
    battery: [...series.battery],
    timestamps: [...series.timestamps],
    maxPoints: MAX_POINTS,
  };
}
