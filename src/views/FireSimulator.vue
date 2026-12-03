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
  cards,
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
        <h2>シナリオ別：最も早い卒業時期</h2>
        <div class="scenario-grid">
          <article v-for="card in cards" :key="card.annualIncomeYen" class="scenario-card">
            <h3>{{ card.title }}</h3>
            <p class="earliest">{{ card.earliestLabel }}</p>
            <p class="meta">{{ card.earliestNote }}</p>
            <hr />
            <p class="at-fifty">{{ card.atFiftyMain }}</p>
            <p class="meta">{{ card.atFiftySub }}</p>
          </article>
        </div>
      </div>

      <div class="section-block">
        <h2>資産推移（50歳で卒業した場合）</h2>
        <SideFireTrajectoryChart :trajectories="trajectories" />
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

.scenario-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 12px;
}

.scenario-card {
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 12px 14px;
  background: var(--surface);
}

.scenario-card h3 {
  margin: 0 0 8px;
  font-size: 14px;
}

.scenario-card .earliest {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
}

.scenario-card .at-fifty {
  margin: 0;
  font-weight: 600;
}

.scenario-card hr {
  border: none;
  border-top: 1px solid var(--border);
  margin: 10px 0;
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
