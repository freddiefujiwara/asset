<script setup>
import SideFireTrajectoryChart from "@/components/SideFireTrajectoryChart.vue";
import { useSideFireViewModel } from "@/features/sideFire/useSideFireViewModel";

const {
  loading,
  error,
  inputs,
  annualReturnRate,
  returnRateOptions,
  inflationRate,
  inflationRateOptions,
  spendingSafetyMarginRate,
  spendingSafetyMarginOptions,
  graduationBars,
  graduationTargetPct,
  enduranceBars,
  trajectories,
  assumptions,
} = useSideFireViewModel();
</script>

<template>
  <section>
    <h1>サイドFIRE予測</h1>
    <p class="meta">
      キャッシュフローとバランスシートの実績から、「週5勤務をいつ卒業できて、
      サイド収入が年いくらなら100歳まで持つか」を予測します。
      前提はすべて実績から自動で組み立てています（下部の「計算の前提」参照）。
    </p>

    <p v-if="loading">読み込み中…</p>
    <p v-else-if="error" class="error">{{ error }}</p>

    <template v-else-if="inputs">
      <div class="section-block">
        <h2>利回り</h2>
        <div class="rate-switch" role="group" aria-label="利回りの切り替え">
          <button
            v-for="rate in returnRateOptions"
            :key="rate"
            type="button"
            :class="{ active: annualReturnRate === rate }"
            @click="annualReturnRate = rate"
          >
            年{{ (rate * 100).toFixed(0) }}%
          </button>
        </div>
        <h2>物価上昇率</h2>
        <div class="rate-switch" role="group" aria-label="物価上昇率の切り替え">
          <button
            v-for="rate in inflationRateOptions"
            :key="rate"
            type="button"
            :class="{ active: inflationRate === rate }"
            @click="inflationRate = rate"
          >
            年{{ (rate * 100).toFixed(0) }}%
          </button>
        </div>
        <h2>支出の安全余裕</h2>
        <div class="rate-switch" role="group" aria-label="支出の安全余裕の切り替え">
          <button
            v-for="rate in spendingSafetyMarginOptions"
            :key="rate"
            type="button"
            :class="{ active: spendingSafetyMarginRate === rate }"
            @click="spendingSafetyMarginRate = rate"
          >
            +{{ (rate * 100).toFixed(0) }}%
          </button>
        </div>
      </div>

      <div class="section-block">
        <h2>資産推移（50歳で卒業した場合）</h2>
        <SideFireTrajectoryChart :trajectories="trajectories" />
      </div>

      <div class="section-block">
        <h2>いつ卒業できるか</h2>
        <div class="bar-chart">
          <div v-for="bar in graduationBars" :key="bar.title" class="bar-row">
            <div class="bar-head">
              <span class="bar-dot" :style="{ background: bar.color }"></span>
              <span class="bar-name">{{ bar.title }}</span>
              <span class="bar-value">{{ bar.label }}</span>
            </div>
            <div class="bar-track">
              <div
                class="bar-fill"
                :style="{ width: `${bar.pct}%`, background: bar.color }"
              ></div>
            </div>
          </div>
          <div class="bar-axis">
            <span style="left: 0">45歳</span>
            <span class="axis-target" :style="{ left: `${graduationTargetPct}%` }">50歳</span>
            <span style="left: 50%">55歳</span>
            <span style="left: 75%">60歳</span>
            <span style="left: 100%">65歳</span>
          </div>
        </div>
        <p class="meta">バーが短いほど早く卒業できます。目標は50歳です。</p>
      </div>

      <div class="section-block">
        <h2>50歳で卒業したら、何歳まで持つか</h2>
        <div class="bar-chart">
          <div v-for="bar in enduranceBars" :key="bar.title" class="bar-row">
            <div class="bar-head">
              <span class="bar-dot" :style="{ background: bar.color }"></span>
              <span class="bar-name">{{ bar.title }}</span>
              <span class="bar-value">{{ bar.label }}</span>
            </div>
            <div class="bar-track">
              <div
                class="bar-fill"
                :style="{ width: `${bar.pct}%`, background: bar.color }"
              ></div>
            </div>
          </div>
          <div class="bar-axis">
            <span style="left: 0">50歳</span>
            <span style="left: 20%">60歳</span>
            <span style="left: 40%">70歳</span>
            <span style="left: 60%">80歳</span>
            <span style="left: 80%">90歳</span>
            <span style="left: 100%">100歳</span>
          </div>
        </div>
        <p class="meta">バーが右端（100歳）まで届けば、そのシナリオでは資産が持ちます。</p>
      </div>

      <div class="section-block">
        <h2>計算の前提</h2>
        <table class="assumptions">
          <tbody>
            <tr v-for="row in assumptions" :key="row.label">
              <th>{{ row.label }}</th>
              <td>{{ row.value }}</td>
            </tr>
          </tbody>
        </table>
        <p class="meta">
          計算は月単位で100歳まで行います。勤務中は給与と妻の給与が入り、
          卒業後はサイド収入（70歳まで）と年金（60歳から）が入ります。
          進捗表示（ホーム・バランスシート）は利回り年4%・物価上昇率年2%・支出の安全余裕+10%で計算しています。
        </p>
      </div>
    </template>
  </section>
</template>

<style scoped>
.rate-switch {
  display: flex;
  gap: 8px;
}

.rate-switch button {
  padding: 6px 16px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
  color: var(--text);
  cursor: pointer;
}

.rate-switch button.active {
  background: var(--accent);
  color: var(--on-accent, #fff);
  border-color: var(--accent);
}

.bar-axis {
  position: relative;
  height: 16px;
  margin-top: 2px;
}

.bar-axis span {
  position: absolute;
  transform: translateX(-50%);
  font-size: 11px;
  color: var(--muted, #888);
  white-space: nowrap;
}

.bar-axis span:first-child {
  transform: none;
}

.bar-axis span:last-child {
  transform: translateX(-100%);
}

.bar-axis .axis-target {
  font-weight: 700;
  color: var(--accent);
}

.bar-row {
  margin-bottom: 12px;
}

.bar-head {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin-bottom: 4px;
}

.bar-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  align-self: center;
  flex: none;
}

.bar-name {
  font-size: 13px;
  font-weight: 600;
}

.bar-value {
  margin-left: auto;
  font-size: 13px;
  font-weight: 700;
  white-space: nowrap;
}

.bar-track {
  height: 14px;
  border-radius: 7px;
  background: var(--surface);
  border: 1px solid var(--border);
  overflow: hidden;
}

.bar-fill {
  height: 100%;
  border-radius: 7px;
  min-width: 0;
}

.assumptions th {
  text-align: left;
  white-space: nowrap;
  padding: 4px 12px 4px 0;
  vertical-align: top;
}

.assumptions td {
  padding: 4px 0;
}
</style>
