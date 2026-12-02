<script setup>
import { computed } from "vue";

/**
 * Money Forward の資産推移（bs-history）を総資産の折れ線で見る部品。
 * 直近は日次、それ以前は月末時点の点が混ざるため、横軸は日付の実間隔で引く。
 */
const props = defineProps({
  points: { type: Array, default: () => [] },
});

const WIDTH = 720;
const HEIGHT = 320;
const PADDING = { top: 16, right: 16, bottom: 28, left: 64 };

const dayIndex = (date) => Date.parse(date) / 86400000;

const xMin = computed(() =>
  props.points.length ? Math.min(...props.points.map((p) => dayIndex(p.date))) : 0,
);
const xMax = computed(() =>
  props.points.length ? Math.max(...props.points.map((p) => dayIndex(p.date))) : 1,
);
const yMax = computed(() =>
  props.points.length ? Math.max(...props.points.map((p) => p.total), 1) * 1.05 : 1,
);

const x = (date) =>
  PADDING.left +
  ((dayIndex(date) - xMin.value) / Math.max(1, xMax.value - xMin.value)) *
    (WIDTH - PADDING.left - PADDING.right);
const y = (value) =>
  PADDING.top + (1 - value / Math.max(1, yMax.value)) * (HEIGHT - PADDING.top - PADDING.bottom);

const linePoints = computed(() =>
  props.points.map((p) => `${x(p.date)},${y(p.total)}`).join(" "),
);
const areaPoints = computed(() => {
  if (!props.points.length) {
    return "";
  }
  const base = y(0);
  const first = props.points[0];
  const last = props.points[props.points.length - 1];
  return `${x(first.date)},${base} ${linePoints.value} ${x(last.date)},${base}`;
});

const formatOku = (value) => `${(value / 100000000).toFixed(1)}億円`;

const yTicks = computed(() => {
  const ticks = [];
  const steps = 4;
  for (let i = 0; i <= steps; i++) {
    const value = (yMax.value * i) / steps;
    ticks.push({ value, label: formatOku(value), y: y(value) });
  }
  return ticks;
});

const xTicks = computed(() => {
  if (!props.points.length) {
    return [];
  }
  const ticks = [];
  const startYear = new Date(props.points[0].date).getFullYear();
  const endYear = new Date(props.points[props.points.length - 1].date).getFullYear();
  for (let year = startYear; year <= endYear; year++) {
    ticks.push({ label: `${year}年`, x: x(`${year}-01-01`) });
  }
  return ticks;
});

const hasData = computed(() => props.points.length > 0);
</script>

<template>
  <div class="asset-history-chart">
    <svg
      v-if="hasData"
      :viewBox="`0 0 ${WIDTH} ${HEIGHT}`"
      style="width: 100%; height: auto"
      role="img"
      aria-label="総資産の推移グラフ"
    >
      <g v-for="tick in yTicks" :key="`y-${tick.label}-${tick.y}`">
        <line
          :x1="PADDING.left"
          :x2="WIDTH - PADDING.right"
          :y1="tick.y"
          :y2="tick.y"
          stroke="var(--border)"
          stroke-width="0.5"
        />
        <text
          :x="PADDING.left - 8"
          :y="tick.y"
          text-anchor="end"
          alignment-baseline="middle"
          font-size="10"
          fill="var(--muted)"
          class="asset-history-y-axis-label"
        >
          {{ tick.label }}
        </text>
      </g>
      <g v-for="tick in xTicks" :key="`x-${tick.label}`">
        <text
          :x="tick.x"
          :y="HEIGHT - 8"
          text-anchor="middle"
          font-size="10"
          fill="var(--muted)"
        >
          {{ tick.label }}
        </text>
      </g>

      <polygon :points="areaPoints" fill="#3b82f6" opacity="0.12" />
      <polyline
        :points="linePoints"
        fill="none"
        stroke="#3b82f6"
        stroke-width="2"
      />
    </svg>
    <p v-else class="meta">グラフのデータがまだありません。</p>
  </div>
</template>
