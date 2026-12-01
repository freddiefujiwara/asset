<script setup>
import { computed } from "vue";

/**
 * 月次の推移を見る部品。年次の IncomeChart の月単位版で、
 * 収入と支出合計を棒、純収支を折れ線で描く。
 * rows は domain の buildMonthlyTrend で作った月昇順データ。
 * 棒の領域をタップするとその月への移動（select）を親へ通知する。
 */
const props = defineProps({
  rows: { type: Array, default: () => [] },
  selectedMonth: { type: String, default: "" },
});

const emit = defineEmits(["select"]);

const WIDTH = 720;
const HEIGHT = 320;
const PADDING = { top: 16, right: 16, bottom: 28, left: 64 };
const INNER_WIDTH = WIDTH - PADDING.left - PADDING.right;
const INNER_HEIGHT = HEIGHT - PADDING.top - PADDING.bottom;

// 縦軸は50万円単位で切り上げて、目盛りがきりのよい金額になるようにする。
const STEP = 500000;

const hasData = computed(() => props.rows.length > 0);

const yMax = computed(() => {
  const maxValue = Math.max(...props.rows.map((row) => Math.max(row.income, row.expense)), 0);
  return Math.max(STEP, Math.ceil(maxValue / STEP) * STEP);
});

// 純収支がマイナスの月は線が0より下へ出るため、縦軸の下側にも
// 50万円単位の値域を用意する（マイナスが無ければ下限は0のまま）。
const yMin = computed(() => {
  const minNet = Math.min(...props.rows.map((row) => row.net ?? 0), 0);
  return minNet < 0 ? Math.floor(minNet / STEP) * STEP : 0;
});

const y = (value) =>
  PADDING.top + (1 - (value - yMin.value) / (yMax.value - yMin.value)) * INNER_HEIGHT;

const slotWidth = computed(() => INNER_WIDTH / Math.max(1, props.rows.length));
const BAR_GAP = 3;
const barWidth = computed(() => Math.min(18, slotWidth.value * 0.36));
const centerX = (index) => PADDING.left + slotWidth.value * (index + 0.5);

const incomeBars = computed(() =>
  props.rows.map((row, index) => ({
    month: row.month,
    x: centerX(index) - barWidth.value - BAR_GAP / 2,
    y: y(row.income),
    width: barWidth.value,
    height: y(0) - y(row.income),
  })),
);

const expenseBars = computed(() =>
  props.rows.map((row, index) => ({
    month: row.month,
    x: centerX(index) + BAR_GAP / 2,
    y: y(row.expense),
    width: barWidth.value,
    height: y(0) - y(row.expense),
  })),
);

const netLine = computed(() =>
  props.rows.map((row, index) => `${centerX(index)},${y(row.net)}`).join(" "),
);

const formatManYen = (value) => `${Math.round(value / 10000).toLocaleString("ja-JP")}万円`;

const yTicks = computed(() => {
  const ticks = [];
  for (let value = yMin.value; value <= yMax.value; value += STEP) {
    ticks.push({ value, label: formatManYen(value), y: y(value) });
  }
  return ticks;
});

// 横軸ラベルは「YYYY/M」。12か月分でもスロットに収まる。
const monthLabel = (month) => {
  const [year, monthPart] = String(month).split("-");
  return `${year}/${Number(monthPart)}`;
};
</script>

<template>
  <div class="monthly-trend-chart">
    <svg
      v-if="hasData"
      :viewBox="`0 0 ${WIDTH} ${HEIGHT}`"
      style="width: 100%; height: auto"
      role="img"
      aria-label="直近12か月の収入・支出合計・純収支の推移グラフ"
    >
      <rect
        v-for="(row, index) in rows"
        v-show="row.month === selectedMonth"
        :key="`hl-${row.month}`"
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
        >
          {{ tick.label }}
        </text>
      </g>

      <rect
        v-for="bar in incomeBars"
        :key="`income-${bar.month}`"
        :x="bar.x"
        :y="bar.y"
        :width="bar.width"
        :height="bar.height"
        fill="#3b82f6"
        opacity="0.85"
      />
      <rect
        v-for="bar in expenseBars"
        :key="`expense-${bar.month}`"
        :x="bar.x"
        :y="bar.y"
        :width="bar.width"
        :height="bar.height"
        fill="#06b6d4"
        opacity="0.85"
      />
      <polyline :points="netLine" fill="none" stroke="#8b5cf6" stroke-width="2" />

      <text
        v-for="(row, index) in rows"
        :key="`x-${row.month}`"
        :x="centerX(index)"
        :y="HEIGHT - 8"
        text-anchor="middle"
        font-size="10"
        fill="var(--muted)"
      >
        {{ monthLabel(row.month) }}
      </text>

      <rect
        v-for="(row, index) in rows"
        :key="`hit-${row.month}`"
        :x="PADDING.left + slotWidth * index"
        :y="PADDING.top"
        :width="slotWidth"
        :height="INNER_HEIGHT"
        fill="transparent"
        style="cursor: pointer"
        @click="emit('select', row.month)"
      >
        <title>{{ monthLabel(row.month) }}の月次へ</title>
      </rect>
    </svg>
    <p v-else class="meta">グラフのデータがまだありません。</p>

    <div class="legend">
      <div class="legend-item">
        <span class="swatch" style="background: #3b82f6"></span>収入
      </div>
      <div class="legend-item">
        <span class="swatch" style="background: #06b6d4"></span>支出合計
      </div>
      <div class="legend-item">
        <span class="line" style="border-bottom: 3px solid #8b5cf6"></span>純収支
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
