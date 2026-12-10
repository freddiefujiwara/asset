<script setup>
import { computed } from "vue";

/**
 * 年ごとの資産増減グラフ。左軸（円）で3本の棒（純収支・運用損益など・
 * 資産の増減）、右軸（％）でそれぞれの増減率（前年末の総資産に対する
 * 割合）を折れ線で描く。rows は年の昇順で、各行は
 * { key, label, net, market, delta, netRate, marketRate, deltaRate }。
 * null の値は描かない（線は値のある点同士を結び、欠けた年で分断する）。
 * 率の軸は独立した目盛りのため、0％の位置は棒の0円と一致しない
 * （0％は点線で示す）。
 */
const props = defineProps({
  rows: { type: Array, default: () => [] },
  // 縦軸（円）の目盛り間隔。
  step: { type: Number, default: 5000000 },
  ariaLabel: { type: String, default: "年ごとの資産増減グラフ" },
});

const WIDTH = 720;
const HEIGHT = 320;
const PADDING = { top: 16, right: 56, bottom: 28, left: 64 };
const INNER_WIDTH = WIDTH - PADDING.left - PADDING.right;
const INNER_HEIGHT = HEIGHT - PADDING.top - PADDING.bottom;

const BAR_FIELDS = [
  { field: "net", label: "純収支", color: "#3b82f6" },
  { field: "market", label: "運用損益など", color: "#06b6d4" },
  { field: "delta", label: "資産の増減", color: "#f97316" },
];
const LINE_FIELDS = [
  { field: "netRate", label: "純収支率", color: "#3b82f6", dashed: true },
  { field: "marketRate", label: "運用損益率", color: "#06b6d4", dashed: true },
  { field: "deltaRate", label: "資産増減率", color: "#f97316", dashed: false },
];

const hasData = computed(() => props.rows.length > 0);

const yenValues = computed(() => {
  const values = [];
  for (const row of props.rows) {
    for (const { field } of BAR_FIELDS) {
      if (row[field] != null) values.push(row[field]);
    }
  }
  return values;
});
const yMax = computed(() => {
  const maxValue = Math.max(...yenValues.value, 0);
  return Math.max(props.step, Math.ceil(maxValue / props.step) * props.step);
});
const yMin = computed(() => {
  const minValue = Math.min(...yenValues.value, 0);
  return minValue < 0 ? Math.floor(minValue / props.step) * props.step : 0;
});
const y = (value) =>
  PADDING.top + (1 - (value - yMin.value) / (yMax.value - yMin.value)) * INNER_HEIGHT;

const rateValues = computed(() => {
  const values = [];
  for (const row of props.rows) {
    for (const { field } of LINE_FIELDS) {
      if (row[field] != null) values.push(row[field]);
    }
  }
  return values;
});
const RATE_STEPS = [0.05, 0.1, 0.2, 0.5];
const rateStep = computed(() => {
  const span = Math.max(...rateValues.value, 0) - Math.min(...rateValues.value, 0);
  return RATE_STEPS.find((step) => span / step <= 10) ?? 0.5;
});
const rMax = computed(() => {
  const maxValue = Math.max(...rateValues.value, 0);
  return Math.max(rateStep.value, Math.ceil(maxValue / rateStep.value) * rateStep.value);
});
const rMin = computed(() => {
  const minValue = Math.min(...rateValues.value, 0);
  return minValue < 0 ? Math.floor(minValue / rateStep.value) * rateStep.value : 0;
});
const yRate = (value) =>
  PADDING.top + (1 - (value - rMin.value) / (rMax.value - rMin.value)) * INNER_HEIGHT;

const slotWidth = computed(() => INNER_WIDTH / Math.max(1, props.rows.length));
const BAR_GAP = 2;
const barWidth = computed(() =>
  Math.min(13, (slotWidth.value * 0.72 - BAR_GAP * 2) / 3),
);
const centerX = (index) => PADDING.left + slotWidth.value * (index + 0.5);

const bars = computed(() => {
  const result = [];
  props.rows.forEach((row, index) => {
    BAR_FIELDS.forEach(({ field, color }, order) => {
      const value = row[field];
      if (value == null) return;
      const groupWidth = barWidth.value * 3 + BAR_GAP * 2;
      result.push({
        key: `${field}-${row.key}`,
        x: centerX(index) - groupWidth / 2 + order * (barWidth.value + BAR_GAP),
        y: value >= 0 ? y(value) : y(0),
        width: barWidth.value,
        height: Math.abs(y(0) - y(value)),
        color,
      });
    });
  });
  return result;
});

const lines = computed(() =>
  LINE_FIELDS.map(({ field, label, color, dashed }) => {
    const segments = [];
    let current = [];
    props.rows.forEach((row, index) => {
      const value = row[field];
      if (value == null) {
        if (current.length) segments.push(current);
        current = [];
        return;
      }
      current.push(`${centerX(index)},${yRate(value)}`);
    });
    if (current.length) segments.push(current);
    return { field, label, color, dashed, segments };
  }),
);

const dots = computed(() => {
  const result = [];
  props.rows.forEach((row, index) => {
    for (const { field, color } of LINE_FIELDS) {
      const value = row[field];
      if (value == null) continue;
      result.push({
        key: `${field}-${row.key}`,
        cx: centerX(index),
        cy: yRate(value),
        color,
      });
    }
  });
  return result;
});

const formatManYen = (value) => `${Math.round(value / 10000).toLocaleString("ja-JP")}万円`;
const formatRate = (value) => `${Math.round(value * 100)}%`;

const yTicks = computed(() => {
  const ticks = [];
  for (let value = yMin.value; value <= yMax.value; value += props.step) {
    ticks.push({ value, label: formatManYen(value), y: y(value) });
  }
  return ticks;
});
const rateTicks = computed(() => {
  const ticks = [];
  for (let value = rMin.value; value <= rMax.value + 1e-9; value += rateStep.value) {
    ticks.push({ value, label: formatRate(value), y: yRate(value) });
  }
  return ticks;
});
</script>

<template>
  <div class="yearly-asset-change-chart">
    <svg
      v-if="hasData"
      :viewBox="`0 0 ${WIDTH} ${HEIGHT}`"
      style="width: 100%; height: auto"
      role="img"
      :aria-label="ariaLabel"
    >
      <g v-for="tick in yTicks" :key="`y-${tick.value}`">
        <line
          :x1="PADDING.left"
          :x2="WIDTH - PADDING.right"
          :y1="tick.y"
          :y2="tick.y"
          stroke="var(--border)"
          :stroke-width="tick.value === 0 ? 1.5 : 0.5"
        />
        <text
          :x="PADDING.left - 8"
          :y="tick.y"
          text-anchor="end"
          alignment-baseline="middle"
          font-size="10"
          fill="var(--muted)"
          class="trend-y-axis-label"
        >
          {{ tick.label }}
        </text>
      </g>

      <line
        :x1="PADDING.left"
        :x2="WIDTH - PADDING.right"
        :y1="yRate(0)"
        :y2="yRate(0)"
        stroke="var(--muted)"
        stroke-width="0.75"
        stroke-dasharray="4 4"
      />
      <g v-for="tick in rateTicks" :key="`r-${tick.label}`">
        <text
          :x="WIDTH - PADDING.right + 8"
          :y="tick.y"
          text-anchor="start"
          alignment-baseline="middle"
          font-size="10"
          fill="var(--muted)"
          class="trend-y-axis-label"
        >
          {{ tick.label }}
        </text>
      </g>

      <rect
        v-for="bar in bars"
        :key="bar.key"
        :x="bar.x"
        :y="bar.y"
        :width="bar.width"
        :height="bar.height"
        :fill="bar.color"
        opacity="0.85"
      />

      <template v-for="line in lines" :key="`line-${line.field}`">
        <polyline
          v-for="(segment, index) in line.segments"
          :key="`seg-${line.field}-${index}`"
          :points="segment.join(' ')"
          fill="none"
          :stroke="line.color"
          stroke-width="2"
          :stroke-dasharray="line.dashed ? '5 4' : undefined"
        />
      </template>
      <circle
        v-for="dot in dots"
        :key="dot.key"
        :cx="dot.cx"
        :cy="dot.cy"
        r="2.5"
        :fill="dot.color"
      />

      <text
        v-for="(row, index) in rows"
        :key="`x-${row.key}`"
        :x="centerX(index)"
        :y="HEIGHT - 8"
        text-anchor="middle"
        font-size="10"
        fill="var(--muted)"
      >
        {{ row.label }}
      </text>
    </svg>
    <p v-else class="meta">グラフのデータがまだありません。</p>

    <div class="legend">
      <div v-for="bar in BAR_FIELDS" :key="`legend-bar-${bar.field}`" class="legend-item">
        <span class="swatch" :style="{ background: bar.color }"></span>{{ bar.label }}
      </div>
      <div v-for="line in LINE_FIELDS" :key="`legend-line-${line.field}`" class="legend-item">
        <span class="line" :style="{ borderBottom: `3px ${line.dashed ? 'dashed' : 'solid'} ${line.color}` }"></span>{{ line.label }}
      </div>
    </div>
  </div>
</template>

<style scoped>
.legend {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
  margin-top: 8px;
  font-size: 12px;
}

.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.swatch {
  width: 12px;
  height: 12px;
  border-radius: 3px;
  display: inline-block;
}

.line {
  width: 18px;
  display: inline-block;
}
</style>
