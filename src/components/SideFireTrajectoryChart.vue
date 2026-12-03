<script setup>
import { computed } from "vue";

/**
 * サイドFIREの収入別の資産推移を重ねて描く部品。
 * trajectories は domain/progress.js の buildSideFireTrajectories の結果
 * （収入ごとに年1点の資産推移）。
 */
const props = defineProps({
  trajectories: { type: Array, default: () => [] },
});

const WIDTH = 720;
const HEIGHT = 320;
const PADDING = { top: 16, right: 16, bottom: 28, left: 64 };
const INNER_WIDTH = WIDTH - PADDING.left - PADDING.right;
const INNER_HEIGHT = HEIGHT - PADDING.top - PADDING.bottom;

const COLORS = ["#8b5cf6", "#3b82f6", "#10b981", "#f59e0b", "#ef4444"];

const hasData = computed(() => props.trajectories.some((t) => t.yearly.length > 0));

const ageRange = computed(() => {
  const ages = props.trajectories.flatMap((t) => t.yearly.map((p) => p.age));
  if (!ages.length) return { min: 0, max: 100 };
  return { min: Math.min(...ages), max: Math.max(...ages) };
});

const maxAssets = computed(() =>
  Math.max(...props.trajectories.flatMap((t) => t.yearly.map((p) => p.assetsYen)), 0),
);

// 目盛りは最大でも7本に抑え、刻みはきりのよい金額から選ぶ。
const TICK_STEP_CANDIDATES = [
  5000000, 10000000, 25000000, 50000000, 100000000, 250000000, 500000000, 1000000000,
];
const yStep = computed(
  () => TICK_STEP_CANDIDATES.find((step) => step * 6 >= maxAssets.value) ?? 1000000000,
);

// 縦軸の上限は刻み単位で切り上げて、目盛りがきりのよい金額になるようにする。
const yMax = computed(() =>
  Math.max(yStep.value, Math.ceil(maxAssets.value / yStep.value) * yStep.value),
);

const x = (age) =>
  PADDING.left +
  ((age - ageRange.value.min) / Math.max(1, ageRange.value.max - ageRange.value.min)) *
    INNER_WIDTH;
const y = (value) => PADDING.top + (1 - value / yMax.value) * INNER_HEIGHT;

const lines = computed(() =>
  props.trajectories.map((trajectory, index) => ({
    annualIncomeYen: trajectory.annualIncomeYen,
    color: COLORS[index % COLORS.length],
    points: trajectory.yearly.map((p) => `${x(p.age)},${y(Math.max(0, p.assetsYen))}`).join(" "),
  })),
);

const formatManYen = (value) => `${Math.round(value / 10000).toLocaleString("ja-JP")}万円`;

const yTicks = computed(() => {
  const ticks = [];
  for (let value = 0; value <= yMax.value; value += yStep.value) {
    ticks.push({ value, label: formatManYen(value), y: y(value) });
  }
  return ticks;
});

const xTicks = computed(() => {
  const ticks = [];
  const start = Math.ceil(ageRange.value.min / 10) * 10;
  for (let age = start; age <= ageRange.value.max; age += 10) {
    ticks.push({ age, x: x(age) });
  }
  return ticks;
});
</script>

<template>
  <div class="side-fire-trajectory-chart">
    <svg
      v-if="hasData"
      :viewBox="`0 0 ${WIDTH} ${HEIGHT}`"
      style="width: 100%; height: auto"
      role="img"
      aria-label="サイドFIREの手取り年収別の資産推移グラフ"
    >
      <g v-for="tick in yTicks" :key="`y-${tick.value}`">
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
          class="fire-y-axis-label"
        >
          {{ tick.label }}
        </text>
      </g>

      <polyline
        v-for="line in lines"
        :key="`line-${line.annualIncomeYen}`"
        :points="line.points"
        fill="none"
        :stroke="line.color"
        stroke-width="2"
      />

      <text
        v-for="tick in xTicks"
        :key="`x-${tick.age}`"
        :x="tick.x"
        :y="HEIGHT - 8"
        text-anchor="middle"
        font-size="10"
        fill="var(--muted)"
      >
        {{ tick.age }}歳
      </text>
    </svg>
    <p v-else class="meta">グラフのデータがまだありません。</p>

    <div class="legend">
      <div v-for="line in lines" :key="`legend-${line.annualIncomeYen}`" class="legend-item">
        <span class="line" :style="{ borderBottom: `3px solid ${line.color}` }"></span>
        手取り年収{{ Math.round(line.annualIncomeYen / 10000) }}万円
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

.legend-item .line {
  display: inline-block;
  width: 22px;
}
</style>
