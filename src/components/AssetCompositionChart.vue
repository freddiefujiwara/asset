<script setup>
import { computed } from "vue";
import { ASSET_COMPOSITION_CATEGORIES } from "@/domain/assetHistory";

/**
 * Money Forward の資産推移を、カテゴリ別の月次積み上げ棒グラフで見る部品。
 * points は buildMonthlyAssetComposition の出力（月の昇順）。
 */
const props = defineProps({
  points: { type: Array, default: () => [] },
});

const WIDTH = 720;
const HEIGHT = 320;
const PADDING = { top: 16, right: 16, bottom: 28, left: 64 };
const PLOT_WIDTH = WIDTH - PADDING.left - PADDING.right;
const PLOT_HEIGHT = HEIGHT - PADDING.top - PADDING.bottom;

const monthIndex = (monthKey) => {
  const [year, month] = monthKey.split("-").map(Number);
  return year * 12 + (month - 1);
};

const yMax = computed(() => {
  const max = Math.max(...props.points.map((p) => p.total), 0);
  return max > 0 ? max * 1.05 : 1;
});
const y = (value) =>
  PADDING.top + (1 - value / yMax.value) * PLOT_HEIGHT;

const barWidth = computed(() =>
  props.points.length ? Math.max(1, (PLOT_WIDTH / props.points.length) * 0.8) : 0,
);
const xFor = (index) =>
  PADDING.left +
  (PLOT_WIDTH / Math.max(1, props.points.length)) * (index + 0.5) -
  barWidth.value / 2;

const bars = computed(() =>
  props.points.map((point, index) => {
    let cumulative = 0;
    const segments = [];
    for (const def of ASSET_COMPOSITION_CATEGORIES) {
      const value = point.segments[def.key] ?? 0;
      if (value > 0) {
        segments.push({
          key: def.key,
          color: def.color,
          x: xFor(index),
          y: y(cumulative + value),
          height: Math.max(0, y(cumulative) - y(cumulative + value)),
        });
      }
      cumulative += value;
    }
    return { month: point.month, segments };
  }),
);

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
  if (!props.points.length) return [];
  const ticks = [];
  const startYear = Math.ceil(monthIndex(props.points[0].month) / 12);
  const endYear = Math.floor(
    monthIndex(props.points[props.points.length - 1].month) / 12,
  );
  const step = endYear - startYear > 20 ? 3 : endYear - startYear > 12 ? 2 : 1;
  for (let year = startYear; year <= endYear; year++) {
    if ((year - startYear) % step !== 0) continue;
    const index = props.points.findIndex((p) => p.month === `${year}-01`);
    const fallback = props.points.findIndex(
      (p) => p.month.startsWith(`${year}-`),
    );
    const pointIndex = index >= 0 ? index : fallback;
    if (pointIndex < 0) continue;
    ticks.push({
      label: `${year}年`,
      x: xFor(pointIndex) + barWidth.value / 2,
    });
  }
  return ticks;
});

const hasData = computed(() => props.points.length > 0);
</script>

<template>
  <div class="composition-chart">
    <svg
      v-if="hasData"
      :viewBox="`0 0 ${WIDTH} ${HEIGHT}`"
      style="width: 100%; height: auto"
      role="img"
      aria-label="カテゴリ別残高の月次推移（積み上げ棒グラフ）"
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
          class="asset-composition-y-axis-label"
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
      <g v-for="bar in bars" :key="bar.month">
        <rect
          v-for="segment in bar.segments"
          :key="segment.key"
          :x="segment.x"
          :y="segment.y"
          :width="barWidth"
          :height="segment.height"
          :fill="segment.color"
        />
      </g>
    </svg>
    <p v-else class="meta">グラフのデータがまだありません。</p>

    <div class="legend">
      <div
        v-for="def in ASSET_COMPOSITION_CATEGORIES"
        :key="def.key"
        class="legend-item"
      >
        <span class="swatch" :style="{ background: def.color }"></span>{{ def.label }}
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
  display: flex;
  align-items: center;
  gap: 6px;
}

.legend-item .swatch {
  display: inline-block;
  width: 12px;
  height: 12px;
  border-radius: 2px;
}
</style>
