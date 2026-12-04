
"use strict";

const $ = id => document.getElementById(id);
const read = (key, fallback) => {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value ?? fallback;
  } catch {
    return fallback;
  }
};

let providers = read("lv_providers", []);
let charges = read("lv_charges", []);
let selectedMonth = new Date();
let statsDate = new Date();
let editingCharge = null;

if (!providers.length) {
  providers = [
    { id: "tesla", name: "Tesla", color: "#e82127", includeStats: true },
    { id: "enbw", name: "EnBW", color: "#2585e8", includeStats: true }
  ];
  saveData();
}

function saveData() {
  localStorage.setItem("lv_providers", JSON.stringify(providers));
  localStorage.setItem("lv_charges", JSON.stringify(charges));
}

function euro(value) {
  return Number(value || 0).toLocaleString("de-DE", {
    style: "currency",
    currency: "EUR"
  });
}

function number(value, digits = 1) {
  return Number(value || 0).toLocaleString("de-DE", {
    maximumFractionDigits: digits
  });
}

function safe(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function providerFor(id) {
  return providers.find(p => p.id === id) || {
    name: "Unbekannt",
    color: "#888888",
    includeStats: true
  };
}

function includedCharges() {
  return charges.filter(c => providerFor(c.providerId).includeStats !== false);
}

function showSection(name) {
  document.querySelectorAll(".section").forEach(section => {
    section.classList.toggle("active", section.id === name);
  });

  document.querySelectorAll(".tabs button").forEach(button => {
    button.classList.toggle("active", button.dataset.section === name);
  });

  if (name === "overview") renderOverview();
  if (name === "history") renderHistory();
  if (name === "statistics") renderStatistics();
  if (name === "providers") renderProviders();
  if (name === "calendar") renderCalendar();
  if (name === "budget") renderBudget();
}

function monthKey(date) {
  return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0");
}

function monthName(date) {
  return date.toLocaleDateString("de-DE", {
    month: "long",
    year: "numeric"
  });
}

function monthCharges() {
  return includedCharges().filter(c => c.date.startsWith(monthKey(selectedMonth)));
}

function changeMonth(direction) {
  selectedMonth.setMonth(selectedMonth.getMonth() + direction);
  renderOverview();
}

function renderOverview() {
  $("overviewMonth").textContent = monthName(selectedMonth);

  const list = monthCharges();
  const kwh = list.reduce((sum, c) => sum + Number(c.kwh), 0);
  const cost = list.reduce((sum, c) => sum + Number(c.price), 0);

  $("totalKwh").textContent = number(kwh) + " kWh";
  $("totalCost").textContent = euro(cost);
  $("averagePrice").textContent = euro(kwh ? cost / kwh : 0);

  const withOdometer = includedCharges()
    .filter(c => Number(c.odometer) > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  let distance = 0;
  let distanceCost = 0;

  for (let i = 1; i < withOdometer.length; i++) {
    const km = Number(withOdometer[i].odometer) -
      Number(withOdometer[i - 1].odometer);

    if (km > 0) {
      distance += km;
      distanceCost += Number(withOdometer[i].price);
    }
  }

  $("costPer100").textContent = distance
    ? euro(distanceCost / distance * 100)
    : "–";

  renderPie("kwhChart", list, "kwh");
  renderPie("costChart", list, "price");
}

function renderPie(elementId, list, field) {
  const element = $(elementId);
  const totals = {};

  list.forEach(charge => {
    const id = charge.providerId;
    totals[id] = (totals[id] || 0) + Number(charge[field] || 0);
  });

  const entries = Object.entries(totals).filter(([, value]) => value > 0);
  const total = entries.reduce((sum, [, value]) => sum + value, 0);

  if (!total) {
    element.className = "chart-placeholder";
    element.innerHTML = "Noch keine Ladevorgänge vorhanden";
    return;
  }

  let current = 0;
  const gradients = entries.map(([id, value]) => {
    const start = current;
    current += value / total * 100;
    return `${providerFor(id).color} ${start}% ${current}%`;
  });

  element.className = "";
  element.innerHTML = `
    <div style="display:flex;align-items:center;gap:20px;flex-wrap:wrap">
      <div style="width:145px;height:145px;border-radius:50%;
        background:conic-gradient(${gradients.join(",")});
        flex-shrink:0"></div>
      <div style="flex:1;min-width:130px">
        ${entries.map(([id, value]) => {
          const p = providerFor(id);
          return `
            <div class="list-item" style="cursor:pointer"
              onclick="alert('${safe(p.name)}: ${number(value, 2)} ${field === "kwh" ? "kWh" : "€"}')">
              <span class="provider-color" style="background:${safe(p.color)}"></span>
              ${safe(p.name)}
              <strong style="float:right">${number(value, 1)}</strong>
            </div>`;
        }).join("")}
        <p class="muted">Gesamt: ${field === "kwh" ? number(total) + " kWh" : euro(total)}</p>
      </div>
    </div>`;
}

function renderProviderOptions() {
  $("chargeProvider").innerHTML = providers.map(p =>
    `<option value="${safe(p.id)}">${safe(p.name)}</option>`
  ).join("");
}

function resetChargeForm() {
  $("chargeForm").reset();
  $("chargeId").value = "";
  $("chargeDate").value = new Date().toISOString().slice(0, 10);
  $("chargeTitle").textContent = "Neuer Ladevorgang";
  editingCharge = null;
  renderProviderOptions();
}

$("chargeForm").addEventListener("submit", event => {
  event.preventDefault();

  const charge = {
    id: $("chargeId").value || String(Date.now()),
    date: $("chargeDate").value,
    providerId: $("chargeProvider").value,
    kwh: Number($("chargeKwh").value),
    price: Number($("chargePrice").value),
    odometer: $("chargeOdometer").value,
    location: $("chargeLocation").value.trim(),
    note: $("chargeNote").value.trim()
  };

  if (!charge.date || !charge.providerId || charge.kwh <= 0 || charge.price < 0) {
    alert("Bitte prüfe deine Eingaben.");
    return;
  }

  const index = charges.findIndex(c => c.id === charge.id);

  if (index >= 0) {
    charges[index] = charge;
  } else {
    charges.push(charge);
  }

  saveData();
  resetChargeForm();
  renderOverview();
  showSection("history");
});

function editCharge(id) {
  const c = charges.find(item => item.id === id);
  if (!c) return;

  renderProviderOptions();
  $("chargeId").value = c.id;
  $("chargeDate").value = c.date;
  $("chargeProvider").value = c.providerId;
  $("chargeKwh").value = c.kwh;
  $("chargePrice").value = c.price;
  $("chargeOdometer").value = c.odometer || "";
  $("chargeLocation").value = c.location || "";
  $("chargeNote").value = c.note || "";
  $("chargeTitle").textContent = "Ladevorgang bearbeiten";

  showSection("charge");
}

function deleteCharge(id) {
  if (!confirm("Diesen Ladevorgang wirklich löschen?")) return;

  charges = charges.filter(c => c.id !== id);
  saveData();
  renderHistory();
  renderOverview();
}

function renderHistory() {
  const sorted = [...charges].sort((a, b) => b.date.localeCompare(a.date));

  if (!sorted.length) {
    $("chargeHistory").innerHTML = "Noch keine Ladevorgänge vorhanden.";
    return;
  }

  $("chargeHistory").innerHTML = sorted.map(c => {
    const p = providerFor(c.providerId);

    return `
      <div class="list-item">
        <div class="row-between">
          <strong>
            <span class="provider-color" style="background:${safe(p.color)}"></span>
            ${safe(p.name)}
          </strong>
          <strong>${euro(c.price)}</strong>
        </div>
        <div class="muted" style="font-size:13px;margin-top:7px">
          ${safe(c.date)} · ${number(c.kwh)} kWh
          ${c.odometer ? " · " + number(c.odometer, 0) + " km" : ""}
        </div>
        ${c.location ? `<div class="muted">${safe(c.location)}</div>` : ""}
        ${c.note ? `<div style="margin-top:5px">${safe(c.note)}</div>` : ""}
        <div style="margin-top:10px">
          <button class="secondary small-button" onclick="editCharge('${safe(c.id)}')">Bearbeiten</button>
          <button class="secondary small-button" onclick="deleteCharge('${safe(c.id)}')">Löschen</button>
        </div>
      </div>`;
  }).join("");
}

$("providerForm").addEventListener("submit", event => {
  event.preventDefault();

  const id = $("providerId").value || String(Date.now());
  const provider = {
    id,
    name: $("providerName").value.trim(),
    color: $("providerColor").value,
    includeStats: $("providerIncludeStats").checked
  };

  if (!provider.name) return;

  const index = providers.findIndex(p => p.id === id);

  if (index >= 0) {
    providers[index] = provider;
  } else {
    providers.push(provider);
  }

  saveData();
  $("providerForm").reset();
  $("providerId").value = "";
  $("providerColor").value = "#e82127";
  $("providerIncludeStats").checked = true;

  renderProviders();
  renderProviderOptions();
  renderOverview();
});

function editProvider(id) {
  const p = providers.find(item => item.id === id);
  if (!p) return;

  $("providerId").value = p.id;
  $("providerName").value = p.name;
  $("providerColor").value = p.color;
  $("providerIncludeStats").checked = p.includeStats !== false;
}

function deleteProvider(id) {
  if (charges.some(c => c.providerId === id)) {
    alert("Dieser Anbieter wird noch von Ladevorgängen verwendet. Bitte ändere zuerst deren Anbieter.");
    return;
  }

  if (!confirm("Diesen Anbieter wirklich löschen?")) return;

  providers = providers.filter(p => p.id !== id);
  saveData();
  renderProviders();
  renderProviderOptions();
}

function renderProviders() {
  if (!providers.length) {
    $("providerList").innerHTML = "Noch keine Anbieter vorhanden.";
    return;
  }

  $("providerList").innerHTML = providers.map(p => `
    <div class="list-item">
      <div class="row-between">
        <strong>
          <span class="provider-color" style="background:${safe(p.color)}"></span>
          ${safe(p.name)}
        </strong>
        <span class="muted">${p.includeStats === false ? "Nicht in Statistiken" : "In Statistiken"}</span>
      </div>
      <div style="margin-top:10px">
        <button class="secondary small-button" onclick="editProvider('${safe(p.id)}')">Bearbeiten</button>
        <button class="secondary small-button" onclick="deleteProvider('${safe(p.id)}')">Löschen</button>
      </div>
    </div>
  `).join("");
}

function periodBounds() {
  const d = new Date(statsDate);
  const period = $("statisticsPeriod").value;

  if (period === "day") {
    return [new Date(d.getFullYear(), d.getMonth(), d.getDate()), new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)];
  }

  if (period === "week") {
    const start = new Date(d);
    const weekday = (start.getDay() + 6) % 7;
    start.setDate(start.getDate() - weekday);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    return [start, end];
  }

  if (period === "month") {
    return [
      new Date(d.getFullYear(), d.getMonth(), 1),
      new Date(d.getFullYear(), d.getMonth() + 1, 1)
    ];
  }

  if (period === "year") {
    return [
      new Date(d.getFullYear(), 0, 1),
      new Date(d.getFullYear() + 1, 0, 1)
    ];
  }

  return [new Date(0), new Date(9999, 0, 1)];
}

function renderStatistics() {
  const period = $("statisticsPeriod").value;
  const [start, end] = periodBounds();

  const list = includedCharges().filter(c => {
    const date = new Date(c.date + "T12:00:00");
    return date >= start && date < end;
  });

  const kwh = list.reduce((sum, c) => sum + Number(c.kwh), 0);
  const cost = list.reduce((sum, c) => sum + Number(c.price), 0);

  $("statsKwh").textContent = number(kwh) + " kWh";
  $("statsCost").textContent = euro(cost);

  if (period === "all") {
    $("statisticsLabel").textContent = "Gesamter Zeitraum";
  } else if (period === "day") {
    $("statisticsLabel").textContent = statsDate.toLocaleDateString("de-DE");
  } else if (period === "week") {
    $("statisticsLabel").textContent = start.toLocaleDateString("de-DE") + " – " +
      new Date(end.getTime() - 86400000).toLocaleDateString("de-DE");
  } else if (period === "month") {
    $("statisticsLabel").textContent = monthName(statsDate);
  } else {
    $("statisticsLabel").textContent = String(statsDate.getFullYear());
  }

  const comparison = providers.map(p => {
    const own = list.filter(c => c.providerId === p.id);
    const ownKwh = own.reduce((s, c) => s + Number(c.kwh), 0);
    const ownCost = own.reduce((s, c) => s + Number(c.price), 0);
    return { p, ownKwh, ownCost, price: ownKwh ? ownCost / ownKwh : 0 };
  }).filter(x => x.ownKwh > 0);

  $("providerComparison").innerHTML = comparison.length
    ? comparison.map(x => `
      <div class="list-item">
        <strong><span class="provider-color" style="background:${safe(x.p.color)}"></span>${safe(x.p.name)}</strong>
        <div class="muted">${number(x.ownKwh)} kWh · ${euro(x.ownCost)} · ${euro(x.price)}/kWh</div>
      </div>`).join("")
    : "Noch keine Daten vorhanden.";

  const year = statsDate.getFullYear();
  const yearTotals = [year - 1, year].map(y => {
    const own = includedCharges().filter(c => c.date.startsWith(String(y)));
    return {
      year: y,
      kwh: own.reduce((s, c) => s + Number(c.kwh), 0),
      cost: own.reduce((s, c) => s + Number(c.price), 0)
    };
  });

  $("yearComparison").innerHTML = yearTotals.map(x => `
    <div class="list-item">
      <strong>${x.year}</strong>
      <div class="muted">${number(x.kwh)} kWh · ${euro(x.cost)}</div>
    </div>`).join("");
}

function changeStatsPeriod(direction) {
  const period = $("statisticsPeriod").value;

  if (period === "all") return;
  if (period === "day") statsDate.setDate(statsDate.getDate() + direction);
  if (period === "week") statsDate.setDate(statsDate.getDate() + 7 * direction);
  if (period === "month") statsDate.setMonth(statsDate.getMonth() + direction);
  if (period === "year") statsDate.setFullYear(statsDate.getFullYear() + direction);

  renderStatistics();
}

$("statisticsPeriod").addEventListener("change", renderStatistics);

function renderCalendar() {
  const year = selectedMonth.getFullYear();
  const month = selectedMonth.getMonth();
  const firstDay = new Date(year, month, 1);
  const days = new Date(year, month + 1, 0).getDate();
  const offset = (firstDay.getDay() + 6) % 7;

  const dates = charges.filter(c => c.date.startsWith(monthKey(selectedMonth)));
  let html = `<h3>${safe(monthName(selectedMonth))}</h3>
    <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:5px;text-align:center">
    ${["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map(d => `<strong class="muted">${d}</strong>`).join("")}`;

  for (let i = 0; i < offset; i++) html += "<div></div>";

  for (let day = 1; day <= days; day++) {
    const date = year + "-" + String(month + 1).padStart(2, "0") + "-" + String(day).padStart(2, "0");
    const hasCharge = dates.some(c => c.date === date);

    html += `<div style="padding:9px 2px;border-radius:8px;background:${hasCharge ? "#285b3b" : "#24262b"}">
      ${day}${hasCharge ? '<div style="font-size:10px">●</div>' : ""}
    </div>`;
  }

  html += "</div><p class='muted'>Grün markierte Tage enthalten Ladevorgänge.</p>";
  $("chargeCalendar").innerHTML = html;
}

function renderBudget() {
  const budget = Number(localStorage.getItem("lv_budget") || 0);
  $("monthlyBudget").value = budget || "";

  const spent = monthCharges().reduce((s, c) => s + Number(c.price), 0);
  const remaining = budget - spent;

  $("budgetStatus").innerHTML = budget
    ? `<strong>${euro(spent)} von ${euro(budget)}</strong>
       <p class="muted">${remaining >= 0 ? "Noch verfügbar: " + euro(remaining) : "Budget überschritten um: " + euro(-remaining)}</p>
       <div style="height:12px;background:#333;border-radius:10px;overflow:hidden">
         <div style="height:100%;width:${Math.min(100, spent / budget * 100)}%;background:${spent > budget ? "#e82127" : "#22c55e"}"></div>
       </div>`
    : "Lege dein monatliches Ladebudget fest.";
}

$("saveBudget").addEventListener("click", () => {
  const value = Number($("monthlyBudget").value);

  if (value < 0) return alert("Bitte gib ein gültiges Budget ein.");

  localStorage.setItem("lv_budget", String(value));
  renderBudget();
});

$("exportBackup").addEventListener("click", () => {
  downloadFile(
    "tesla-charge-sicherung.json",
    JSON.stringify({
      providers,
      charges,
      budget: localStorage.getItem("lv_budget") || "0"
    }, null, 2),
    "application/json"
  );
});

$("importBackup").addEventListener("change", async event => {
  const file = event.target.files[0];
  if (!file) return;

  try {
    const data = JSON.parse(await file.text());

    if (!Array.isArray(data.providers) || !Array.isArray(data.charges)) {
      throw new Error("Ungültige Sicherungsdatei");
    }

    if (!confirm("Vorhandene Daten durch die Sicherung ersetzen?")) return;

    providers = data.providers;
    charges = data.charges;
    localStorage.setItem("lv_budget", data.budget || "0");
    saveData();
    renderAll();
    alert("Sicherung wurde wiederhergestellt.");
  } catch {
    alert("Die Sicherungsdatei konnte nicht gelesen werden.");
  }

  event.target.value = "";
});

$("exportCsv").addEventListener("click", () => {
  const rows = [
    ["Datum", "Anbieter", "kWh", "Kosten", "Kilometerstand", "Standort", "Notiz"],
    ...charges.map(c => [
      c.date,
      providerFor(c.providerId).name,
      c.kwh,
      c.price,
      c.odometer || "",
      c.location || "",
      c.note || ""
    ])
  ];

  const csv = rows.map(row =>
    row.map(value => '"' + String(value).replace(/"/g, '""') + '"').join(";")
  ).join("\n");

  downloadFile("tesla-charge-export.csv", "\uFEFF" + csv, "text/csv;charset=utf-8");
});

function downloadFile(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function renderAll() {
  renderProviderOptions();
  renderOverview();
  renderHistory();
  renderProviders();
  renderStatistics();
  renderCalendar();
  renderBudget();
}

$("chargeDate").value = new Date().toISOString().slice(0, 10);
renderAll();
