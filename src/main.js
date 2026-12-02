import { createApp } from "vue";
import { createPinia } from "pinia";
import { createRouter, createWebHistory } from "vue-router";
import App from "./App.vue";
import { isStagingBuild, showStagingBanner } from "./staging-banner.js";
import Home from "./views/Home.vue";
import BalanceSheet from "./views/BalanceSheet.vue";
import CashFlow from "./views/CashFlow.vue";
import FireSimulator from "./views/FireSimulator.vue";
import "./style.css";

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    // 既定の着地先はホーム（アプリのルートそのもの）。/home というパスは作らない。
    { path: "/", component: Home },
    // バランスシートはタブ（概要・明細・推移）を URL で分ける。入口は概要。
    { path: "/balance-sheet", component: BalanceSheet },
    { path: "/balance-sheet/detail", component: BalanceSheet },
    { path: "/balance-sheet/trend", component: BalanceSheet },
    { path: "/holdings", redirect: "/balance-sheet" },
    // キャッシュフローの状態（タブ・月・絞り込み・並び順）は URL が正本。
    // /cash-flow は入口で、表示する月が決まり次第 /cash-flow/YYYYMM へ寄せる。
    { path: "/cash-flow", component: CashFlow },
    { path: "/cash-flow/yearly", component: CashFlow },
    { path: "/cash-flow/yearly/:yyyy(\\d{4})", component: CashFlow },
    { path: "/cash-flow/yearly/:yyyy(\\d{4})/open/:section(income|fixed|variable|special)", component: CashFlow },
    { path: "/cash-flow/detail", component: CashFlow },
    { path: "/cash-flow/:yyyymm(\\d{6})", component: CashFlow },
    { path: "/cash-flow/:yyyymm(\\d{6})/open/:section(income|fixed|variable|special)", component: CashFlow },
    { path: "/cash-flow/detail/:yyyymm(\\d{6}|\\d{4}|all)/:filter/:sort", component: CashFlow },
    { path: "/cash-flow/detail/:yyyymm(\\d{6}|\\d{4}|all)/:filter/:sort/open/:section(income|fixed|variable|special)", component: CashFlow },
    { path: "/fire", component: FireSimulator },
    { path: "/:pathMatch(.*)*", redirect: "/" },
  ],
  // 画面遷移では先頭へ、ブラウザの戻るでは元のスクロール位置へ。
  // ページ内アンカー（#section-... や #balance-sheet-top）は、その要素へ移動する。
  // これを返さないと、先頭へ戻す処理がアンカー移動を打ち消してしまう。
  // 一時アクセスリンクの #share=... は要素IDの形ではないので対象外（先頭のまま）。
  scrollBehavior: (to, from, savedPosition) => {
    if (savedPosition) return savedPosition;
    if (/^#[A-Za-z][\w-]*$/.test(to.hash) && document.querySelector(to.hash)) {
      return { el: to.hash };
    }
    return { top: 0 };
  },
});

const app = createApp(App);
app.use(createPinia());
app.use(router);
app.mount("#app");
if (isStagingBuild()) {
  showStagingBanner();
}
