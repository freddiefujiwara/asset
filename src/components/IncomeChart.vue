<script setup>
import { computed } from "vue";

/**
 * 源泉徴収票の年次推移を見る部品。
 * 支払金額と手取り−支出を棒、手取り・源泉徴収税額・社会保険料等の
 * 金額と年次キャッシュアウト（Money Forward 明細の集計）を折れ線で描く。
 * rows は domain/income.js で正規化済みの年昇順データ。
 */
const props = defineProps({
  rows: { type: Array, default: () => [] },
});

const WIDTH = 720;
const HEIGHT = 320;
const PADDING = { top: 16, right: 16, bottom: 28, left: 64 };
const INNER_WIDTH = WIDTH - PADDING.left - PADDING.right;
const INNER_HEIGHT = HEIGHT - PADDING.top - PADDING.bottom;

const hasData = computed(() => props.rows.length > 0);

// 縦軸は500万円単位で切り上げて、目盛りがきりのよい金額になるようにする。
const yMax = computed(() => {
  const maxPayment = Math.max(...props.rows.map((row) => row.payment), 0);
  return Math.max(5000000, Math.ceil(maxPayment / 5000000) * 5000000);
});

// 手取り−支出がマイナスの年は下向きの棒で描くため、縦軸の下側にも
// 500万円単位の値域を用意する（マイナスが無ければ下限は0のまま）。
const yMin = computed(() => {
  const minNet = Math.min(
    ...props.rows.map((row) => row.netMinusCashOut ?? 0),
    0,
  );
  return minNet < 0 ? Math.floor(minNet / 5000000) * 5000000 : 0;
});

const y = (value) =>
  PADDING.top + (1 - (value - yMin.value) / (yMax.value - yMin.value)) * INNER_HEIGHT;

const slotWidth = computed(() => INNER_WIDTH / Math.max(1, props.rows.length));
// 支払金額と手取り−支出の2本を並べるため、棒は細めにして間隔を空ける。
const BAR_GAP = 3;
const barWidth = computed(() => Math.min(18, slotWidth.value * 0.36));
const centerX = (index) => PADDING.left + slotWidth.value * (index + 0.5);

const bars = computed(() =>
  props.rows.map((row, index) => ({
    year: row.year,
    x: centerX(index) - barWidth.value - BAR_GAP / 2,
    y: y(row.payment),
    width: barWidth.value,
    height: y(0) - y(row.payment),
  })),
);

// 手取り−支出の棒。支出の集計がある年だけ描く。
// マイナスの年は0の線から下向きに伸ばす。
const netBars = computed(() =>
  props.rows
    .map((row, index) => {
      if (row.netMinusCashOut == null) return null;
      const value = row.netMinusCashOut;
      return {
        year: row.year,
        x: centerX(index) + BAR_GAP / 2,
        y: value >= 0 ? y(value) : y(0),
        width: barWidth.value,
        height: Math.abs(y(0) - y(value)),
      };
    })
    .filter((bar) => bar !== null),
);

const linePoints = (field) =>
  props.rows.map((row, index) => `${centerX(index)},${y(row[field])}`).join(" ");

const netLine = computed(() => linePoints("net"));
const taxLine = computed(() => linePoints("withholdingTax"));
const socialLine = computed(() => linePoints("socialInsurance"));

// キャッシュアウトは明細のある年だけに点があり、それ以外は null。
// 線は点のある年同士を結ぶ（明細のない年は先頭側に固まる前提）。
const cashOutLine = computed(() =>
  props.rows
    .map((row, index) => (row.cashOut == null ? null : `${centerX(index)},${y(row.cashOut)}`))
    .filter((point) => point !== null)
    .join(" "),
);

const formatManYen = (value) => `${Math.round(value / 10000).toLocaleString("ja-JP")}万円`;

const yTicks = computed(() => {
  const ticks = [];
  for (let value = yMin.value; value <= yMax.value; value += 5000000) {
    ticks.push({ value, label: formatManYen(value), y: y(value) });
  }
  return ticks;
});
</script>

<template>
  <div class="income-chart">
    <svg
      v-if="hasData"
      :viewBox="`0 0 ${WIDTH} ${HEIGHT}`"
      style="width: 100%; height: auto"
      role="img"
      aria-label="年収（支払金額）と手取り・源泉徴収税額・社会保険料・支出・手取りから支出を引いた額の推移グラフ"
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
          class="income-y-axis-label"
        >
          {{ tick.label }}
        </text>
      </g>

      <rect
        v-for="bar in bars"
        :key="`bar-${bar.year}`"
        :x="bar.x"
        :y="bar.y"
        :width="bar.width"
        :height="bar.height"
        fill="#3b82f6"
        opacity="0.85"
      />
      <polyline :points="netLine" fill="none" stroke="#8b5cf6" stroke-width="2" />
      <polyline :points="taxLine" fill="none" stroke="#ef4444" stroke-width="2" />
      <polyline :points="socialLine" fill="none" stroke="#10b981" stroke-width="2" />
      <polyline
        v-if="cashOutLine"
        :points="cashOutLine"
        fill="none"
        stroke="#f59e0b"
        stroke-width="2"
      />
      <rect
        v-for="bar in netBars"
        :key="`netbar-${bar.year}`"
        :x="bar.x"
        :y="bar.y"
        :width="bar.width"
        :height="bar.height"
        fill="#06b6d4"
        opacity="0.85"
      />

      <text
        v-for="(row, index) in rows"
        :key="`x-${row.year}`"
        :x="centerX(index)"
        :y="HEIGHT - 8"
        text-anchor="middle"
        font-size="10"
        fill="var(--muted)"
      >
        {{ row.year }}
      </text>
    </svg>
    <p v-else class="meta">グラフのデータがまだありません。</p>

    <div class="legend">
      <div class="legend-item">
        <span class="swatch" style="background: #3b82f6"></span>支払金額
      </div>
      <div class="legend-item">
        <span class="line" style="border-bottom: 3px solid #8b5cf6"></span>手取り
      </div>
      <div class="legend-item">
        <span class="line" style="border-bottom: 3px solid #ef4444"></span>源泉徴収税額
      </div>
      <div class="legend-item">
        <span class="line" style="border-bottom: 3px solid #10b981"></span>社会保険料等の金額
      </div>
      <div class="legend-item">
        <span class="line" style="border-bottom: 3px solid #f59e0b"></span>支出（キャッシュアウト）
      </div>
      <div class="legend-item">
        <span class="swatch" style="background: #06b6d4"></span>手取り−支出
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
