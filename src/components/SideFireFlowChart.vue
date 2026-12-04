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

const sum = (row, segments) => segments.reduce((total, seg) => total + (row[seg.key] || 0), 0);

const scaleMax = computed(() => {
  let max = 0;
  for (const row of props.flow) {
    max = Math.max(max, sum(row, UP_SEGMENTS), sum(row, DOWN_SEGMENTS));
  }
  return max > 0 ? max : 1;
});

const bars = computed(() => {
  const count = props.flow.length || 1;
  const slot = WIDTH / count;
  const barWidth = Math.max(1, slot - 1);
  return props.flow.map((row, index) => {
    const x = index * slot;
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

const ageTicks = computed(() =>
  props.flow
    .map((row, index) => ({ age: row.age, index }))
    .filter(({ age }) => age % 10 === 0)
    .map(({ age, index }) => ({
      age,
      pct: ((index + 0.5) / props.flow.length) * 100,
    })),
);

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
  const count = props.flow.length || 1;
  const slot = WIDTH / count;
  return props.flow.map((row, index) => ({
    age: row.age,
    index,
    x: index * slot,
    width: slot,
  }));
});
const selectedMark = computed(() => {
  if (selectedIndex.value === null) return null;
  const area = hitAreas.value[selectedIndex.value];
  return area ? { x: area.x, width: area.width } : null;
});
const manYen = (yen) => `${Math.round((yen || 0) / 10000).toLocaleString("ja-JP")}万円`;
const selectedDetail = computed(() => {
  if (selectedIndex.value === null) return null;
  const row = props.flow[selectedIndex.value];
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
  const count = props.flow.length || 1;
  const slot = WIDTH / count;
  return props.flow
    .map((row, index) => {
      const x = (index + 0.5) * slot;
      const y = HEIGHT - ((row.assetsYen || 0) / assetMax.value) * HEIGHT;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
});
const assetMaxLabel = computed(() => {
  const value = assetMax.value;
  if (!value) return "";
  return value >= 100000000
    ? `${(value / 100000000).toFixed(1)}億円`
    : `${Math.round(value / 10000).toLocaleString("ja-JP")}万円`;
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
      <line x1="0" :y1="HALF_HEIGHT" :x2="WIDTH" :y2="HALF_HEIGHT" class="zero-line" />
      <polyline v-if="assetLine" :points="assetLine" class="asset-line" />
      <text v-if="assetMaxLabel" :x="WIDTH - 2" y="10" class="asset-label" text-anchor="end">
        資産 {{ assetMaxLabel }}
      </text>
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

.asset-label {
  fill: var(--muted, #888);
  font-size: 9px;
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
