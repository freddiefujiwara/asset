<script setup>
import { computed, ref, watch } from "vue";

const props = defineProps({
  flow: { type: Array, default: () => [] },
});

// 上向き＝入ってくるお金、下向き＝出ていくお金。不足分は「取り崩し」が
// 上向きに、余剰は「積立」が下向きに入り、毎年つり合う形で見せる。
const UP_SEGMENTS = [
  { key: "userSalary", label: "給与（本人）", color: "#38bdf8" },
  { key: "spouseSalary", label: "給与（妻）", color: "#818cf8" },
  { key: "side", label: "サイド収入", color: "#34d399" },
  { key: "pension", label: "年金", color: "#f59e0b" },
  { key: "withdrawal", label: "取り崩し", color: "#ef4444" },
];
const DOWN_SEGMENTS = [
  { key: "fixed", label: "固定費", color: "#94a3b8" },
  { key: "living", label: "変動費", color: "#fb923c" },
  { key: "special", label: "特別", color: "#e879f9" },
  { key: "tax", label: "税金", color: "#a78bfa" },
  { key: "surplus", label: "積立", color: "#78716c" },
];

const WIDTH = 360;
const HALF_HEIGHT = 105;
const HEIGHT = HALF_HEIGHT * 2;
// 縦軸ラベルの置き場（左＝収支、右＝資産）。
const PLOT_X = 36;
const PLOT_W = WIDTH - PLOT_X - 32;

const sum = (row, segments) => segments.reduce((total, seg) => total + (row[seg.key] || 0), 0);

const scaleMax = computed(() => {
  let max = 0;
  for (const row of props.flow) {
    max = Math.max(max, sum(row, UP_SEGMENTS), sum(row, DOWN_SEGMENTS));
  }
  return max > 0 ? max : 1;
});

const bars = computed(() => {
  const count = props.flow.length;
  const slot = PLOT_W / count;
  const barWidth = Math.max(1, slot - 1);
  return props.flow.map((row, index) => {
    const x = PLOT_X + index * slot;
    let upCursor = HALF_HEIGHT;
    const up = UP_SEGMENTS.map((seg) => {
      const height = ((row[seg.key] || 0) / scaleMax.value) * HALF_HEIGHT;
      upCursor -= height;
      return { ...seg, x, y: upCursor, width: barWidth, height };
    }).filter((rect) => rect.height > 0);
    let downCursor = HALF_HEIGHT;
    const down = DOWN_SEGMENTS.map((seg) => {
      const height = ((row[seg.key] || 0) / scaleMax.value) * HALF_HEIGHT;
      const rect = { ...seg, x, y: downCursor, width: barWidth, height };
      downCursor += height;
      return rect;
    }).filter((rect) => rect.height > 0);
    return { age: row.age, up, down };
  });
});

const ageTicks = computed(() => {
  const count = props.flow.length;
  const slot = PLOT_W / count;
  return props.flow
    .map((row, index) => ({ age: row.age, index }))
    .filter(({ age }) => age % 10 === 0)
    .map(({ age, index }) => ({
      age,
      pct: ((PLOT_X + (index + 0.5) * slot) / WIDTH) * 100,
    }));
});

// 左の縦軸（収支）：キリのよい刻みで上下に目盛りとグリッド線を出す。
const FLOW_TICK_STEPS = [1000000, 2000000, 2500000, 5000000, 10000000, 20000000, 25000000, 50000000];
const flowTicks = computed(() => {
  const step =
    FLOW_TICK_STEPS.find((candidate) => scaleMax.value / candidate <= 5) ??
    FLOW_TICK_STEPS[FLOW_TICK_STEPS.length - 1];
  const ticks = [];
  for (let value = step; value <= scaleMax.value; value += step) {
    const ratio = value / scaleMax.value;
    ticks.push({
      value,
      label: `${(value / 10000).toLocaleString("ja-JP")}万`,
      upY: HALF_HEIGHT - ratio * HALF_HEIGHT,
      downY: HALF_HEIGHT + ratio * HALF_HEIGHT,
    });
  }
  return ticks;
});

// 右の縦軸（資産）：キリのよい刻み＋最大値。0はグラフの下端に合わせる
// （収支の0＝中央とは別軸であることを、底辺の基準線でも示す）。
const ASSET_TICK_STEPS = [10000000, 20000000, 25000000, 50000000, 100000000];
const assetLabel = (value) => {
  if (value === 0) return "0";
  if (value >= 100000000) {
    const oku = value / 100000000;
    return `${Number.isInteger(oku) ? oku : oku.toFixed(1)}億`;
  }
  return `${Math.round(value / 10000).toLocaleString("ja-JP")}万`;
};
const assetTicks = computed(() => {
  if (!assetMax.value) return [];
  const step =
    ASSET_TICK_STEPS.find((candidate) => assetMax.value / candidate <= 5) ??
    ASSET_TICK_STEPS[ASSET_TICK_STEPS.length - 1];
  const values = [0];
  for (let value = step; value < assetMax.value; value += step) values.push(value);
  /* v8 ignore next -- the loop only pushes values below assetMax, so the last is never assetMax */
  if (values[values.length - 1] !== assetMax.value) values.push(assetMax.value);
  return values.map((value) => {
    const y = HEIGHT - (value / assetMax.value) * HEIGHT;
    return {
      value,
      label: assetLabel(value),
      y,
      labelY: Math.min(HEIGHT - 2, Math.max(8, y + 3)),
    };
  });
});

const legend = [...UP_SEGMENTS, ...DOWN_SEGMENTS];

// バーをタップ（クリック）すると、その年の内訳をツールチップで出す。
const selectedIndex = ref(null);
watch(
  () => props.flow,
  () => {
    selectedIndex.value = null;
  },
);
const selectBar = (index) => {
  selectedIndex.value = selectedIndex.value === index ? null : index;
};
const hitAreas = computed(() => {
  const count = props.flow.length;
  const slot = PLOT_W / count;
  return props.flow.map((row, index) => ({
    age: row.age,
    index,
    x: PLOT_X + index * slot,
    width: slot,
  }));
});
const selectedMark = computed(() => {
  if (selectedIndex.value === null) return null;
  const area = hitAreas.value[selectedIndex.value];
  /* v8 ignore next -- selection is cleared whenever flow changes, so area always exists here */
  return area ? { x: area.x, width: area.width } : null;
});
const manYen = (yen) => `${Math.round((yen || 0) / 10000).toLocaleString("ja-JP")}万円`;
const selectedDetail = computed(() => {
  if (selectedIndex.value === null) return null;
  const row = props.flow[selectedIndex.value];
  /* v8 ignore next -- selection is cleared whenever flow changes, so row always exists here */
  if (!row) return null;
  const items = [...UP_SEGMENTS, ...DOWN_SEGMENTS]
    .filter((seg) => (row[seg.key] || 0) > 0)
    .map((seg) => ({ label: seg.label, color: seg.color, value: manYen(row[seg.key]) }));
  return { age: row.age, items, assets: manYen(row.assetsYen) };
});

// 年末資産は収支とは桁が違うため、折れ線で重ねる（独自スケール：
// 0がグラフ下端、最大値が上端）。軸ラベルは右上に最大値だけ出す。
const assetMax = computed(() => Math.max(0, ...props.flow.map((row) => row.assetsYen || 0)));
const assetLine = computed(() => {
  if (!assetMax.value) return "";
  const count = props.flow.length;
  const slot = PLOT_W / count;
  return props.flow
    .map((row, index) => {
      const x = PLOT_X + (index + 0.5) * slot;
      const y = Math.min(
        HEIGHT,
        Math.max(0, HEIGHT - ((row.assetsYen || 0) / assetMax.value) * HEIGHT),
      );
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
});
</script>

<template>
  <div v-if="flow.length">
    <svg
      :viewBox="`0 0 ${WIDTH} ${HEIGHT}`"
      class="flow-chart"
      role="img"
      aria-label="年ごとの収支の内訳グラフ"
    >
      <template v-for="bar in bars" :key="bar.age">
        <rect
          v-for="rect in bar.up"
          :key="`u-${rect.key}`"
          :x="rect.x"
          :y="rect.y"
          :width="rect.width"
          :height="rect.height"
          :fill="rect.color"
        />
        <rect
          v-for="rect in bar.down"
          :key="`d-${rect.key}`"
          :x="rect.x"
          :y="rect.y"
          :width="rect.width"
          :height="rect.height"
          :fill="rect.color"
        />
      </template>
      <line
        :x1="PLOT_X"
        :y1="HALF_HEIGHT"
        :x2="PLOT_X + PLOT_W"
        :y2="HALF_HEIGHT"
        class="zero-line"
      />
      <template v-for="tick in flowTicks" :key="`g-${tick.value}`">
        <line :x1="PLOT_X" :y1="tick.upY" :x2="PLOT_X + PLOT_W" :y2="tick.upY" class="grid-line" />
        <line
          :x1="PLOT_X"
          :y1="tick.downY"
          :x2="PLOT_X + PLOT_W"
          :y2="tick.downY"
          class="grid-line"
        />
        <text :x="PLOT_X - 3" :y="tick.upY + 3" class="axis-label" text-anchor="end">
          +{{ tick.label }}
        </text>
        <text :x="PLOT_X - 3" :y="tick.downY + 3" class="axis-label" text-anchor="end">
          −{{ tick.label }}
        </text>
      </template>
      <text :x="PLOT_X - 3" :y="HALF_HEIGHT + 3" class="axis-label" text-anchor="end">0</text>
      <template v-for="tick in assetTicks" :key="`a-${tick.value}`">
        <line
          v-if="tick.value > 0 && tick.value < assetMax"
          :x1="PLOT_X"
          :y1="tick.y"
          :x2="PLOT_X + PLOT_W"
          :y2="tick.y"
          class="asset-grid-line"
        />
        <text :x="PLOT_X + PLOT_W + 3" :y="tick.labelY" class="axis-label">
          {{ tick.label }}
        </text>
      </template>
      <line
        :x1="PLOT_X"
        :y1="HEIGHT"
        :x2="PLOT_X + PLOT_W"
        :y2="HEIGHT"
        class="asset-baseline"
      />
      <polyline v-if="assetLine" :points="assetLine" class="asset-line" />
      <rect
        v-if="selectedMark"
        :x="selectedMark.x"
        y="0"
        :width="selectedMark.width"
        :height="HEIGHT"
        class="selected-mark"
      />
      <rect
        v-for="area in hitAreas"
        :key="`hit-${area.age}`"
        :x="area.x"
        y="0"
        :width="area.width"
        :height="HEIGHT"
        class="hit-area"
        @click="selectBar(area.index)"
      />
    </svg>
    <div v-if="selectedDetail" class="flow-tooltip">
      <p class="tooltip-title">
        {{ selectedDetail.age }}歳の内訳（年末資産 {{ selectedDetail.assets }}）
      </p>
      <p class="tooltip-items">
        <span v-for="item in selectedDetail.items" :key="item.label" class="tooltip-item">
          <span class="legend-dot" :style="{ background: item.color }"></span
          >{{ item.label }} {{ item.value }}
        </span>
      </p>
    </div>
    <div class="age-axis">
      <span
        v-for="tick in ageTicks"
        :key="tick.age"
        :style="{ left: `${tick.pct}%` }"
      >
        {{ tick.age }}歳
      </span>
    </div>
    <div class="legend">
      <span v-for="seg in legend" :key="seg.key" class="legend-item">
        <span class="legend-dot" :style="{ background: seg.color }"></span>{{ seg.label }}
      </span>
      <span class="legend-item">
        <span class="legend-line"></span>年末資産
      </span>
    </div>
  </div>
  <p v-else class="meta">データがありません。</p>
</template>

<style scoped>
.flow-chart {
  width: 100%;
  height: auto;
  display: block;
}

.zero-line {
  stroke: var(--border);
  stroke-width: 1;
}

.asset-line {
  fill: none;
  stroke: var(--text);
  stroke-width: 1.6;
  stroke-linejoin: round;
  opacity: 0.85;
}

.axis-label {
  fill: var(--muted, #888);
  font-size: 8px;
}

.grid-line {
  stroke: var(--border);
  stroke-width: 0.5;
  opacity: 0.5;
}

.asset-grid-line {
  stroke: var(--border);
  stroke-width: 0.5;
  stroke-dasharray: 2 2;
  opacity: 0.35;
}

.asset-baseline {
  stroke: var(--text);
  stroke-width: 1;
  opacity: 0.35;
}

.legend-line {
  width: 14px;
  height: 0;
  border-top: 2px solid var(--text);
  flex: none;
}

.hit-area {
  fill: transparent;
  cursor: pointer;
}

.selected-mark {
  fill: var(--text);
  opacity: 0.12;
  pointer-events: none;
}

.flow-tooltip {
  margin-top: 8px;
  padding: 8px 10px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface);
}

.tooltip-title {
  margin: 0 0 4px;
  font-size: 13px;
  font-weight: 700;
}

.tooltip-items {
  margin: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 2px 12px;
}

.tooltip-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
}

.age-axis {
  position: relative;
  height: 16px;
  margin-top: 2px;
}

.age-axis span {
  position: absolute;
  transform: translateX(-50%);
  font-size: 11px;
  color: var(--muted, #888);
  white-space: nowrap;
}

.legend {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  margin-top: 6px;
}

.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
}

.legend-dot {
  width: 10px;
  height: 10px;
  border-radius: 3px;
  flex: none;
}
</style>
