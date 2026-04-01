const state = {
  calcChart: null,
  compareChart: null,
  compareLoaded: false,
  calcReqId: 0,
  optReqId: 0,
  cmpReqId: 0,
};

const byId = (id) => document.getElementById(id);



function debounce(fn, delay = 200) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

function formatUsd(value, digits = 2) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return "-";
  }
  return `$${Number(value).toFixed(digits)}`;
}

function formatPct(value, digits = 1) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return "-";
  }
  return `${Number(value).toFixed(digits)}%`;
}

function formatSignedPct(value, digits = 1) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return "-";
  }
  const n = Number(value);
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toFixed(digits)}%`;
}

function setError(id, message) {
  const box = byId(id);
  if (!message) {
    box.textContent = "";
    box.classList.add("hidden");
    return;
  }

  box.textContent = message;
  box.classList.remove("hidden");
}

function setWarnings(id, warnings) {
  const box = byId(id);
  if (!warnings || warnings.length === 0) {
    box.textContent = "";
    box.classList.add("hidden");
    return;
  }

  box.textContent = warnings.join(" | ");
  box.classList.remove("hidden");
}

async function postJson(url, payload) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.detail || "Request failed");
  }

  return data;
}

async function getJson(url) {
  const response = await fetch(url);
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.detail || "Request failed");
  }
  return data;
}

function getCalcPayload() {
  return {
    budget: Number(byId("calc-budget").value),
    leverage: Number(byId("calc-leverage").value),
    direction: byId("calc-direction").value,
    entry_size: Number(byId("calc-entry-size").value),
    frequency_days: Number(byId("calc-frequency").value),
    hold_days: Number(byId("calc-hold").value),
    order_type: byId("calc-order-type").value,
    funding_scenario: byId("calc-funding-scenario").value,
    market_outlook: byId("calc-market-outlook").value,
  };
}

function getOptimizerPayload() {
  return {
    budget: Number(byId("opt-budget").value),
    leverage: Number(byId("opt-leverage").value),
    direction: byId("opt-direction").value,
    order_type: byId("opt-order-type").value,
    funding_scenario: byId("opt-funding-scenario").value,
    market_outlook: byId("opt-market-outlook").value,
    top_n: 15,
  };
}

function getComparePayload() {
  return {
    budget: Number(byId("cmp-budget").value),
    leverage: Number(byId("cmp-leverage").value),
    order_type: byId("cmp-order-type").value,
    funding_scenario: byId("cmp-funding-scenario").value,
    market_outlook: byId("cmp-market-outlook").value,
    top_n: 15,
  };
}

function renderScenarioRows(targetId, scenarios) {
  const tbody = byId(targetId);
  tbody.innerHTML = "";

  scenarios.forEach((row) => {
    const tr = document.createElement("tr");
    if (row.status === "LIQUIDATION") {
      tr.className = "row-liquidation";
    } else if (Number(row.net_pnl) >= 0) {
      tr.className = "row-positive";
    } else {
      tr.className = "row-negative";
    }

    const position = row.position_pnl === null ? "LIQUIDATION" : formatUsd(row.position_pnl, 2);

    tr.innerHTML = `
      <td>${formatSignedPct(row.btc_move_pct, 0)}</td>
      <td>${position}</td>
      <td>${formatUsd(row.costs, 3)}</td>
      <td>${formatUsd(row.net_pnl, 2)}</td>
      <td>${formatPct(row.roi_pct, 1)}</td>
    `;

    tbody.appendChild(tr);
  });
}

function renderCalcChart(scenarios, strategy) {
  // Destroy previous chart and canvas completely
  if (state.calcChart) {
    state.calcChart.destroy();
    state.calcChart = null;
  }

  const wrapper = document.querySelector("#tab-calculator .chart-wrap");
  wrapper.innerHTML = "";

  const canvas = document.createElement("canvas");
  canvas.width = wrapper.clientWidth;
  canvas.height = wrapper.clientHeight;
  wrapper.appendChild(canvas);

  const sorted = [...scenarios].sort((a, b) => a.btc_move_pct - b.btc_move_pct);
  const netPoints = sorted.map((row) => ({ x: row.btc_move_pct, y: Number(row.net_pnl) }));

  const ys = netPoints.map((point) => point.y).concat([0]);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const minX = sorted[0].btc_move_pct;
  const maxX = sorted[sorted.length - 1].btc_move_pct;
  const liqX = Number(strategy.liquidation_move_pct);

  const datasets = [
    {
      label: "Net P&L",
      data: netPoints,
      borderColor: "#60a5fa",
      backgroundColor: "rgba(96, 165, 250, 0.2)",
      fill: true,
      tension: 0.25,
      pointRadius: 2,
      pointBackgroundColor: "#93c5fd",
    },
    {
      label: "Break-even",
      data: [
        { x: minX, y: 0 },
        { x: maxX, y: 0 },
      ],
      borderColor: "rgba(226, 232, 240, 0.65)",
      borderDash: [6, 6],
      fill: false,
      pointRadius: 0,
      tension: 0,
    },
    {
      label: "Liquidation",
      data: [
        { x: liqX, y: minY },
        { x: liqX, y: maxY },
      ],
      borderColor: "rgba(250, 204, 21, 0.9)",
      borderDash: [5, 4],
      fill: false,
      pointRadius: 0,
      tension: 0,
    },
  ];

  state.calcChart = new Chart(canvas, {
    type: "line",
    data: { datasets },
    options: {
      responsive: false,
      animation: false,
      plugins: {
        legend: {
          labels: {
            color: "#cbd5e1",
          },
        },
        tooltip: {
          callbacks: {
            label(context) {
              if (context.dataset.label === "Net P&L") {
                return `${context.dataset.label}: ${formatUsd(context.raw.y, 2)}`;
              }
              return context.dataset.label;
            },
          },
        },
      },
      scales: {
        x: {
          type: "linear",
          title: { display: true, text: "BTC Move %", color: "#cbd5e1" },
          grid: { color: "rgba(148, 163, 184, 0.18)" },
          ticks: { color: "#cbd5e1" },
        },
        y: {
          title: { display: true, text: "Net P&L ($)", color: "#cbd5e1" },
          grid: { color: "rgba(148, 163, 184, 0.18)" },
          ticks: {
            color: "#cbd5e1",
            callback: (val) => `$${val}`,
          },
        },
      },
    },
  });
}

async function updateCalculator() {
  const requestId = ++state.calcReqId;
  setError("calc-error", "");

  try {
    const data = await postJson("/api/calculate", getCalcPayload());
    if (requestId !== state.calcReqId) {
      return;
    }

    const strategy = data.strategy;
    const scenarios = data.scenarios;

    byId("calc-metric-notional").textContent = formatUsd(strategy.total_notional, 2);
    byId("calc-metric-cost").textContent = `${formatUsd(strategy.net_cost, 3)} (${formatPct(strategy.net_cost_pct_of_margin, 1)})`;
    byId("calc-metric-entries").textContent = `${strategy.num_entries} x ${strategy.frequency_days}d`;
    byId("calc-metric-liquidation").textContent = formatSignedPct(strategy.liquidation_move_pct, 1);

    const fundingNet = Number(strategy.funding_cost) - Number(strategy.funding_income);

    byId("calc-entry-fees").textContent = formatUsd(strategy.entry_fees, 3);
    byId("calc-close-fee").textContent = formatUsd(strategy.close_fee, 3);
    byId("calc-funding-net").textContent = formatUsd(fundingNet, 3);

    const components = [
      Math.abs(Number(strategy.entry_fees)),
      Math.abs(Number(strategy.close_fee)),
      Math.abs(fundingNet),
    ];
    const total = components.reduce((acc, value) => acc + value, 0);

    const widths = total > 0 ? components.map((value) => (value / total) * 100) : [0, 0, 0];
    byId("bar-entry").style.width = `${widths[0]}%`;
    byId("bar-close").style.width = `${widths[1]}%`;
    byId("bar-funding").style.width = `${widths[2]}%`;

    setWarnings("calc-warnings", strategy.warnings || []);
    renderScenarioRows("calc-scenarios-body", scenarios);
    renderCalcChart(scenarios, strategy);
  } catch (error) {
    if (requestId !== state.calcReqId) {
      return;
    }
    setError("calc-error", error.message);
  }
}

function renderWinnerCard(strategy) {
  // Hero metrics
  byId("opt-hero-dca").textContent = formatUsd(strategy.dca_benefit, 3);
  byId("opt-hero-liq").textContent = formatSignedPct(strategy.liquidation_move_pct, 1);
  byId("opt-hero-timeline").textContent = `${strategy.total_days}d total`;
  byId("opt-hero-timeline-detail").textContent =
    `build ${strategy.build_days}d + hold ${strategy.hold_days}d  ·  every ${strategy.frequency_days}d × ${strategy.num_entries} entries`;

  const winner = byId("opt-winner");
  winner.innerHTML = `
    <p>Entry Size: <strong>${formatUsd(strategy.entry_size, 2)}</strong></p>
    <p>Position: <strong>${formatUsd(strategy.total_notional, 2)}</strong></p>
    <p>Cost: <strong>${formatUsd(strategy.net_cost, 3)}</strong></p>
    <p>Risk Penalty: <strong>${formatUsd(strategy.risk_penalty, 3)}</strong></p>
    <p>Score: <strong>${Number(strategy.score).toFixed(3)}</strong></p>
  `;
}

function renderTopStrategies(rows) {
  const tbody = byId("opt-top-body");
  tbody.innerHTML = "";

  rows.slice(0, 10).forEach((row, idx) => {
    const tr = document.createElement("tr");
    if (idx === 0) {
      tr.style.background = "rgba(59,130,246,0.16)";
    }
    tr.innerHTML = `
      <td>${idx + 1}</td>
      <td>${formatUsd(row.entry_size, 2)}</td>
      <td>${row.frequency_days}d</td>
      <td>${row.num_entries}</td>
      <td>${row.build_days}</td>
      <td>${row.hold_days}</td>
      <td>${row.total_days}</td>
      <td>${formatUsd(row.total_notional, 2)}</td>
      <td>${formatUsd(row.net_cost, 3)}</td>
      <td>${formatPct(row.net_cost_pct_of_margin, 1)}</td>
      <td>${formatUsd(row.dca_benefit, 3)}</td>
      <td>${formatUsd(row.risk_penalty, 3)}</td>
      <td>${Number(row.score).toFixed(3)}</td>
    `;
    tbody.appendChild(tr);
  });
}

function mixColor(a, b, t) {
  return {
    r: Math.round(a.r + (b.r - a.r) * t),
    g: Math.round(a.g + (b.g - a.g) * t),
    b: Math.round(a.b + (b.b - a.b) * t),
  };
}

function heatColor(normalized) {
  if (normalized === null || normalized === undefined) {
    return "rgba(71, 85, 105, 0.35)";
  }

  const red = { r: 239, g: 68, b: 68 };
  const yellow = { r: 234, g: 179, b: 8 };
  const green = { r: 34, g: 197, b: 94 };

  let color;
  if (normalized <= 0.5) {
    color = mixColor(red, yellow, normalized / 0.5);
  } else {
    color = mixColor(yellow, green, (normalized - 0.5) / 0.5);
  }

  return `rgba(${color.r}, ${color.g}, ${color.b}, 0.35)`;
}

function renderHeatmap(heatmapData) {
  const container = byId("opt-heatmap");
  const frequencies = heatmapData.frequencies;

  let html = '<table class="heatmap-table">';
  html += '<thead><tr><th>Entry \\ Freq</th>';
  frequencies.forEach((freq) => {
    html += `<th>${freq}d</th>`;
  });
  html += "</tr></thead><tbody>";

  heatmapData.rows.forEach((row) => {
    html += `<tr><th>${formatUsd(row.entry_size, 0)}</th>`;
    row.cells.forEach((cell) => {
      if (!cell) {
        html += '<td class="heatmap-cell">-</td>';
        return;
      }

      html += `
        <td class="heatmap-cell" style="background:${heatColor(cell.normalized)}">
          <span class="heatmap-score">${Number(cell.score).toFixed(2)}</span>
          <span class="heatmap-hold">h:${cell.hold_days}d</span>
        </td>
      `;
    });
    html += "</tr>";
  });

  html += "</tbody></table>";
  container.innerHTML = html;
}

async function updateOptimizer() {
  const requestId = ++state.optReqId;
  setError("opt-error", "");

  let showLoadingTimer = null;
  showLoadingTimer = setTimeout(() => {
    byId("opt-loading").classList.remove("hidden");
  }, 100);

  try {
    const data = await postJson("/api/optimize", getOptimizerPayload());
    if (requestId !== state.optReqId) {
      return;
    }

    renderWinnerCard(data.best);
    renderTopStrategies(data.top_strategies);
    renderHeatmap(data.heatmap_data);
    renderScenarioRows("opt-scenarios-body", data.scenarios);
  } catch (error) {
    if (requestId !== state.optReqId) {
      return;
    }
    setError("opt-error", error.message);
  } finally {
    clearTimeout(showLoadingTimer);
    byId("opt-loading").classList.add("hidden");
  }
}

function renderCompareCard(targetId, strategy) {
  const card = byId(targetId);
  card.innerHTML = `
    <p>Entry: <strong>${formatUsd(strategy.entry_size, 2)}</strong></p>
    <p>Frequency: <strong>${strategy.frequency_days}d</strong></p>
    <p>Hold: <strong>${strategy.hold_days}d</strong></p>
    <p>Entries: <strong>${strategy.num_entries}</strong></p>
    <p>Position: <strong>${formatUsd(strategy.total_notional, 2)}</strong></p>
    <p>Cost: <strong>${formatUsd(strategy.net_cost, 3)}</strong></p>
    <p>Funding In/Out: <strong>${formatUsd(strategy.funding_income, 3)} / ${formatUsd(strategy.funding_cost, 3)}</strong></p>
    <p>Score: <strong>${Number(strategy.score).toFixed(3)}</strong></p>
    <p>Liq: <strong>${formatSignedPct(strategy.liquidation_move_pct, 1)}</strong></p>
  `;
}

function renderCompareTable(rows) {
  const tbody = byId("cmp-pnl-body");
  tbody.innerHTML = "";

  rows.forEach((row) => {
    const tr = document.createElement("tr");
    if (row.long_status === "LIQUIDATION" || row.short_status === "LIQUIDATION") {
      tr.className = "row-liquidation";
    }

    tr.innerHTML = `
      <td>${formatSignedPct(row.btc_move_pct, 0)}</td>
      <td>${formatUsd(row.long_net_pnl, 2)}</td>
      <td>${formatPct(row.long_roi_pct, 1)}</td>
      <td>${formatUsd(row.short_net_pnl, 2)}</td>
      <td>${formatPct(row.short_roi_pct, 1)}</td>
    `;
    tbody.appendChild(tr);
  });
}

function renderCompareChart(rows) {
  // Destroy previous chart and canvas completely
  if (state.compareChart) {
    state.compareChart.destroy();
    state.compareChart = null;
  }

  const wrapper = document.querySelector("#tab-compare .chart-wrap");
  wrapper.innerHTML = "";

  const canvas = document.createElement("canvas");
  canvas.width = wrapper.clientWidth;
  canvas.height = wrapper.clientHeight;
  wrapper.appendChild(canvas);

  const sorted = [...rows].sort((a, b) => a.btc_move_pct - b.btc_move_pct);

  const longData = sorted.map((row) => ({ x: row.btc_move_pct, y: Number(row.long_net_pnl) }));
  const shortData = sorted.map((row) => ({ x: row.btc_move_pct, y: Number(row.short_net_pnl) }));

  const minX = sorted[0].btc_move_pct;
  const maxX = sorted[sorted.length - 1].btc_move_pct;

  const datasets = [
    {
      label: "Long Net P&L",
      data: longData,
      borderColor: "#34d399",
      backgroundColor: "rgba(52, 211, 153, 0.15)",
      fill: false,
      tension: 0.25,
      pointRadius: 2,
    },
    {
      label: "Short Net P&L",
      data: shortData,
      borderColor: "#f87171",
      backgroundColor: "rgba(248, 113, 113, 0.15)",
      fill: false,
      tension: 0.25,
      pointRadius: 2,
    },
    {
      label: "Break-even",
      data: [
        { x: minX, y: 0 },
        { x: maxX, y: 0 },
      ],
      borderColor: "rgba(226, 232, 240, 0.65)",
      borderDash: [6, 6],
      pointRadius: 0,
      fill: false,
    },
  ];

  state.compareChart = new Chart(canvas, {
    type: "line",
    data: { datasets },
    options: {
      responsive: false,
      animation: false,
      plugins: {
        legend: {
          labels: {
            color: "#cbd5e1",
          },
        },
      },
      scales: {
        x: {
          type: "linear",
          title: { display: true, text: "BTC Move %", color: "#cbd5e1" },
          grid: { color: "rgba(148, 163, 184, 0.18)" },
          ticks: { color: "#cbd5e1" },
        },
        y: {
          title: { display: true, text: "Net P&L ($)", color: "#cbd5e1" },
          grid: { color: "rgba(148, 163, 184, 0.18)" },
          ticks: {
            color: "#cbd5e1",
            callback: (val) => `$${val}`,
          },
        },
      },
    },
  });
}

function renderFundingTable(rows) {
  const tbody = byId("cmp-funding-body");
  tbody.innerHTML = "";

  rows.forEach((row) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${row.scenario}</td>
      <td>${formatPct(Number(row.funding_rate_8h) * 100, 4)}</td>
      <td>${formatUsd(row.long_income, 3)}</td>
      <td>${formatUsd(row.long_cost, 3)}</td>
      <td>${formatUsd(row.short_income, 3)}</td>
      <td>${formatUsd(row.short_cost, 3)}</td>
    `;
    tbody.appendChild(tr);
  });
}

async function updateCompare() {
  const requestId = ++state.cmpReqId;
  setError("cmp-error", "");

  try {
    const data = await postJson("/api/compare", getComparePayload());
    if (requestId !== state.cmpReqId) {
      return;
    }

    renderCompareCard("cmp-long-card", data.best_long);
    renderCompareCard("cmp-short-card", data.best_short);
    renderCompareTable(data.scenarios);
    renderCompareChart(data.scenarios);
    renderFundingTable(data.funding_comparison);
  } catch (error) {
    if (requestId !== state.cmpReqId) {
      return;
    }
    setError("cmp-error", error.message);
  }
}

async function refreshLive() {
  byId("live-status").textContent = "Loading...";
  try {
    const [priceResp, fundingResp] = await Promise.all([
      getJson("/api/live/price"),
      getJson("/api/live/funding-rate"),
    ]);

    if (priceResp.ok && priceResp.price !== null) {
      byId("live-price").textContent = formatUsd(priceResp.price, 2);
    } else {
      byId("live-price").textContent = "N/A";
    }

    if (fundingResp.ok && fundingResp.funding_rate !== null) {
      byId("live-funding").textContent = formatPct(Number(fundingResp.funding_rate) * 100, 4);
    } else {
      byId("live-funding").textContent = "N/A";
    }

    byId("live-status").textContent = priceResp.ok || fundingResp.ok ? "Updated" : "Unavailable";
  } catch (error) {
    byId("live-status").textContent = `Error: ${error.message}`;
  }
}

function activateTab(tabName) {
  document.querySelectorAll(".tab-button").forEach((button) => {
    button.classList.toggle("active", button.dataset.tab === tabName);
  });

  document.querySelectorAll(".tab-panel").forEach((panel) => {
    panel.classList.toggle("hidden", panel.id !== `tab-${tabName}`);
  });

  if (tabName === "compare" && !state.compareLoaded) {
    state.compareLoaded = true;
    updateCompare();
  }
}

function bindSlider(sliderId, valueId, callback) {
  const slider = byId(sliderId);
  const value = byId(valueId);

  const updateLabel = () => {
    value.textContent = `${slider.value}x`;
  };

  slider.addEventListener("input", () => {
    updateLabel();
    callback();
  });

  updateLabel();
}

function initTabs() {
  document.querySelectorAll(".tab-button").forEach((button) => {
    button.addEventListener("click", () => {
      activateTab(button.dataset.tab);
    });
  });
}

function bindFormEvents() {
  const calcUpdateDebounced = debounce(updateCalculator, 220);
  const optUpdateDebounced = debounce(updateOptimizer, 220);
  const cmpUpdateDebounced = debounce(updateCompare, 220);

  [
    "calc-budget",
    "calc-direction",
    "calc-entry-size",
    "calc-frequency",
    "calc-hold",
    "calc-order-type",
    "calc-funding-scenario",
    "calc-market-outlook",
  ].forEach((id) => {
    byId(id).addEventListener("input", calcUpdateDebounced);
    byId(id).addEventListener("change", calcUpdateDebounced);
  });

  [
    "opt-budget",
    "opt-direction",
    "opt-order-type",
    "opt-funding-scenario",
    "opt-market-outlook",
  ].forEach((id) => {
    byId(id).addEventListener("input", optUpdateDebounced);
    byId(id).addEventListener("change", optUpdateDebounced);
  });

  [
    "cmp-budget",
    "cmp-order-type",
    "cmp-funding-scenario",
    "cmp-market-outlook",
  ].forEach((id) => {
    byId(id).addEventListener("input", cmpUpdateDebounced);
    byId(id).addEventListener("change", cmpUpdateDebounced);
  });

  bindSlider("calc-leverage", "calc-leverage-value", calcUpdateDebounced);
  bindSlider("opt-leverage", "opt-leverage-value", optUpdateDebounced);
  bindSlider("cmp-leverage", "cmp-leverage-value", cmpUpdateDebounced);

  byId("live-refresh").addEventListener("click", refreshLive);
}

function init() {
  initTabs();
  bindFormEvents();

  updateCalculator();
  updateOptimizer();
}



window.addEventListener("DOMContentLoaded", init);
