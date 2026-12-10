<script setup>
import { computed } from "vue";

/**
 * 年次・月次で共通の推移グラフ。
 * 棒2本（青・水色）と折れ線（系列は lineSeries で渡す）を同じ文法で描く。
 * rows は期間の昇順で、各行は
 * { key, label, barPrimary, barSecondary, lines: { 系列キー: 金額|null } }。
 * 棒・線とも null の値は描かない（線は値のある点同士を結ぶ）。
 * 系列に dashed: true を付けると点線で描く（凡例も点線になる）。
 * 棒はマイナスなら0の線から下向きに伸ばす。
 * 各期間の領域をタップすると select（key）を親へ通知し、
 * selectedKey の期間は帯でハイライトする。
 */
const props = defineProps({
  rows: { type: Array, default: () => [] },
  lineSeries: { type: Array, default: () => [] },
  barPrimaryLabel: { type: String, default: "" },
  barSecondaryLabel: { type: String, default: "" },
  selectedKey: { type: String, default: "" },
  // 縦軸の目盛り間隔（円）。年次は500万円、月次は50万円のように
  // 期間のスケールに合わせて呼び出し側が決める。
  step: { type: Number, default: 500000 },
  ariaLabel: { type: String, default: "推移グラフ" },
});

const emit = defineEmits(["select"]);

const WIDTH = 720;
const HEIGHT = 320;
const PADDING = { top: 16, right: 16, bottom: 28, left: 64 };
const INNER_WIDTH = WIDTH - PADDING.left - PADDING.right;
const INNER_HEIGHT = HEIGHT - PADDING.top - PADDING.bottom;

const BAR_PRIMARY_COLOR = "#3b82f6";
const BAR_SECONDARY_COLOR = "#06b6d4";

const hasData = computed(() => props.rows.length > 0);

const allValues = computed(() => {
  const values = [];
  for (const row of props.rows) {
    if (row.barPrimary != null) values.push(row.barPrimary);
    if (row.barSecondary != null) values.push(row.barSecondary);
    for (const series of props.lineSeries) {
      const value = row.lines?.[series.key];
      if (value != null) values.push(value);
    }
  }
  return values;
});

// 縦軸は step 単位で切り上げ・切り下げて、目盛りがきりのよい金額に
// なるようにする。マイナスの値が無ければ下限は0のまま。
const yMax = computed(() => {
  const maxValue = Math.max(...allValues.value, 0);
  return Math.max(props.step, Math.ceil(maxValue / props.step) * props.step);
});
const yMin = computed(() => {
  const minValue = Math.min(...allValues.value, 0);
  return minValue < 0 ? Math.floor(minValue / props.step) * props.step : 0;
});

const y = (value) =>
  PADDING.top + (1 - (value - yMin.value) / (yMax.value - yMin.value)) * INNER_HEIGHT;

const slotWidth = computed(() => INNER_WIDTH / Math.max(1, props.rows.length));
const BAR_GAP = 3;
const barWidth = computed(() => Math.min(18, slotWidth.value * 0.36));
const centerX = (index) => PADDING.left + slotWidth.value * (index + 0.5);

const barsOf = (field, side) =>
  props.rows
    .map((row, index) => {
      const value = row[field];
      if (value == null) return null;
      return {
        key: row.key,
        x:
          side === "left"
            ? centerX(index) - barWidth.value - BAR_GAP / 2
            : centerX(index) + BAR_GAP / 2,
        y: value >= 0 ? y(value) : y(0),
        width: barWidth.value,
        height: Math.abs(y(0) - y(value)),
      };
    })
    .filter((bar) => bar !== null);

const primaryBars = computed(() => barsOf("barPrimary", "left"));
const secondaryBars = computed(() => barsOf("barSecondary", "right"));

const lines = computed(() =>
  props.lineSeries.map((series) => ({
    ...series,
    points: props.rows
      .map((row, index) => {
        const value = row.lines?.[series.key];
        return value == null ? null : `${centerX(index)},${y(value)}`;
      })
      .filter((point) => point !== null)
      .join(" "),
  })),
);

const formatManYen = (value) => `${Math.round(value / 10000).toLocaleString("ja-JP")}万円`;

const yTicks = computed(() => {
  const ticks = [];
  for (let value = yMin.value; value <= yMax.value; value += props.step) {
    ticks.push({ value, label: formatManYen(value), y: y(value) });
  }
  return ticks;
});
</script>

<template>
  <div class="trend-chart">
    <svg
      v-if="hasData"
      :viewBox="`0 0 ${WIDTH} ${HEIGHT}`"
      style="width: 100%; height: auto"
      role="img"
      :aria-label="ariaLabel"
    >
      <rect
        v-for="(row, index) in rows"
        v-show="row.key === selectedKey"
        :key="`hl-${row.key}`"
        :x="PADDING.left + slotWidth * index"
        :y="PADDING.top"
        :width="slotWidth"
        :height="INNER_HEIGHT"
        fill="var(--border)"
        opacity="0.35"
      />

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

      <rect
        v-for="bar in primaryBars"
        :key="`primary-${bar.key}`"
        :x="bar.x"
        :y="bar.y"
        :width="bar.width"
        :height="bar.height"
        :fill="BAR_PRIMARY_COLOR"
        opacity="0.85"
      />
      <rect
        v-for="bar in secondaryBars"
        :key="`secondary-${bar.key}`"
        :x="bar.x"
        :y="bar.y"
        :width="bar.width"
        :height="bar.height"
        :fill="BAR_SECONDARY_COLOR"
        opacity="0.85"
      />
      <polyline
        v-for="line in lines"
        :key="`line-${line.key}`"
        :points="line.points"
        fill="none"
        :stroke="line.color"
        stroke-width="2"
        :stroke-dasharray="line.dashed ? '5 4' : undefined"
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

      <rect
        v-for="(row, index) in rows"
        :key="`hit-${row.key}`"
        :x="PADDING.left + slotWidth * index"
        :y="PADDING.top"
        :width="slotWidth"
        :height="INNER_HEIGHT"
        fill="transparent"
        style="cursor: pointer"
        @click="emit('select', row.key)"
      >
        <title>{{ row.label }}へ</title>
      </rect>
    </svg>
    <p v-else class="meta">グラフのデータがまだありません。</p>

    <div class="legend">
      <div class="legend-item">
        <span class="swatch" :style="{ background: BAR_PRIMARY_COLOR }"></span>{{ barPrimaryLabel }}
      </div>
      <div class="legend-item">
        <span class="swatch" :style="{ background: BAR_SECONDARY_COLOR }"></span>{{ barSecondaryLabel }}
      </div>
      <div v-for="series in lineSeries" :key="`legend-${series.key}`" class="legend-item">
        <span class="line" :style="{ borderBottom: `3px ${series.dashed ? 'dashed' : 'solid'} ${series.color}` }"></span>{{ series.label }}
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
  height: 0;
}

.legend-item .swatch {
  display: inline-block;
  width: 12px;
  height: 12px;
  border-radius: 2px;
}
</style>
