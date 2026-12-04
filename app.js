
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

if (!providers.length) {
  providers = [
    { id: "tesla", name: "Tesla", color: "#e82127", pricePerKwh: 0, includeStats: true },
    { id: "enbw", name: "EnBW", color: "#2585e8", pricePerKwh: 0, includeStats: true }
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
}

function monthKey(date) {
  return date.getFullYear() + "-" +
    String(date.getMonth() + 1).padStart(2, "0");
}

function monthName(date) {
  return date.toLocaleDateString("de-DE", {
    month: "long",
    year: "numeric"
  });
}

function monthCharges() {
  return includedCharges().filter(c =>
    c.date.startsWith(monthKey(selectedMonth))
  );
}

function changeMonth(direction) {
  selectedMonth.setMonth(selectedMonth.getMonth() + direction);
  renderOverview();
  renderCalendar();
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
    const km =
      Number(withOdometer[i].odometer) -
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

function piePath(cx, cy, radius, startAngle, endAngle) {
  const x1 = cx + radius * Math.cos(startAngle);
  const y1 = cy + radius * Math.sin(startAngle);
  const x2 = cx + radius * Math.cos(endAngle);
  const y2 = cy + radius * Math.sin(endAngle);

  const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;

  return `M ${cx} ${cy} L ${x1} ${y1}
    A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2} Z`;
}

function renderPie(elementId, list, field) {
  const element = $(elementId);
  const totals = {};

  list.forEach(charge => {
    const id = charge.providerId;
    totals[id] = (totals[id] || 0) +
      Number(charge[field] || 0);
  });

  const entries = Object.entries(totals)
    .filter(([, value]) => value > 0);

  const total = entries.reduce(
    (sum, [, value]) => sum + value, 0
  );

  if (!total) {
    element.className = "chart-placeholder";
    element.innerHTML = "Noch keine Ladevorgänge vorhanden";
    return;
  }

  let angle = -Math.PI / 2;

  const slices = entries.map(([id, value]) => {
    const start = angle;
    angle += value / total * Math.PI * 2;

    return {
      id,
      value,
      start,
      end: angle,
      provider: providerFor(id)
    };
  });

  const paths = slices.map(slice => `
    <path
      class="pie-slice"
      tabindex="0"
      role="button"
      aria-label="${safe(slice.provider.name)}: ${number(slice.value, 2)} ${field === "kwh" ? "kWh" : "Euro"}"
      data-provider-id="${safe(slice.id)}"
      d="${piePath(75, 75, 70, slice.start, slice.end)}"
      fill="${safe(slice.provider.color)}">
    </path>
  `).join("");

  const legend = slices.map(slice => `
    <button type="button" data-provider-id="${safe(slice.id)}">
      <span class="provider-color"
        style="background:${safe(slice.provider.color)}"></span>
      <span>${safe(slice.provider.name)}</span>
      <strong>${field === "kwh"
        ? number(slice.value) + " kWh"
        : euro(slice.value)}</strong>
    </button>
  `).join("");

  element.className = "";

  element.innerHTML = `
    <div class="pie-layout">
      <svg class="pie-svg" viewBox="0 0 150 150"
        role="group" aria-label="Kuchendiagramm">
        ${paths}
      </svg>
      <div class="pie-legend">${legend}</div>
    </div>
    <div class="chart-detail" aria-live="polite">
      Tippe auf ein farbiges Segment oder einen Anbieternamen.
    </div>
  `;

  const detail = element.querySelector(".chart-detail");

  const selectProvider = id => {
    const slice = slices.find(item => item.id === id);
    if (!slice) return;

    element.querySelectorAll(".pie-slice").forEach(path => {
      path.classList.toggle("selected", path.dataset.providerId === id);
    });

    element.querySelectorAll(".pie-legend button").forEach(button => {
      button.classList.toggle("selected", button.dataset.providerId === id);
    });

    const ownCharges = list.filter(c => c.providerId === id);
    const kwh = ownCharges.reduce((sum, c) => sum + Number(c.kwh || 0), 0);
    const cost = ownCharges.reduce((sum, c) => sum + Number(c.price || 0), 0);

    detail.innerHTML = `
      <strong>${safe(slice.provider.name)}</strong><br>
      Geladen: ${number(kwh)} kWh<br>
      Kosten: ${euro(cost)}<br>
      Anteil: ${number(slice.value / total * 100)} %
    `;
  };

  element.querySelectorAll("[data-provider-id]").forEach(control => {
    control.addEventListener("click", () => {
      selectProvider(control.dataset.providerId);
    });

    if (control.classList.contains("pie-slice")) {
      control.addEventListener("keydown", event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          selectProvider(control.dataset.providerId);
        }
      });
    }
  });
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

  if (!charge.date || !charge.providerId ||
      charge.kwh <= 0 || charge.price < 0) {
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
  const sorted = [...charges].sort(
    (a, b) => b.date.localeCompare(a.date)
  );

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
            <span class="provider-color"
              style="background:${safe(p.color)}"></span>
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
          <button class="secondary small-button"
            onclick="editCharge('${safe(c.id)}')">Bearbeiten</button>
          <button class="secondary small-button"
            onclick="deleteCharge('${safe(c.id)}')">Löschen</button>
        </div>
      </div>
    `;
  }).join("");
}

$("providerForm").addEventListener("submit", event => {
  event.preventDefault();

  const id = $("providerId").value || String(Date.now());

  const provider = {
    id,
    name: $("providerName").value.trim(),
    color: $("providerColor").value,
    pricePerKwh: Number($("providerPrice").value || 0),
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
  renderStatistics();
});

function editProvider(id) {
  const p = providers.find(item => item.id === id);
  if (!p) return;

  $("providerId").value = p.id;
  $("providerName").value = p.name;
  $("providerColor").value = p.color;
  $("providerPrice").value = p.pricePerKwh || "";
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
  renderOverview();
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
          <span class="provider-color"
            style="background:${safe(p.color)}"></span>
          ${safe(p.name)}
        </strong>
        <span class="muted">
          ${p.includeStats === false ? "Nicht in Statistiken" : "In Statistiken"}
        </span>
      </div>

      <div style="margin-top:10px">
        <button class="secondary small-button"
          onclick="editProvider('${safe(p.id)}')">Bearbeiten</button>
        <button class="secondary small-button"
          onclick="deleteProvider('${safe(p.id)}')">Löschen</button>
      </div>
    </div>
  `).join("");
}

function periodBounds() {
  const d = new Date(statsDate);
  const period = $("statisticsPeriod").value;

  if (period === "day") {
    return [
      new Date(d.getFullYear(), d.getMonth(), d.getDate()),
      new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)
    ];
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
function saveBatterySettings() {
  const capacity = document.getElementById("batteryCapacity").value;
  const degradation = document.getElementById("batteryDegradation").value;

  localStorage.setItem("teslaBatteryCapacity", capacity);
  localStorage.setItem("teslaBatteryDegradation", degradation);

  calculateBatteryCapacity();

  alert("Akku-Einstellungen wurden gespeichert!");
}
function calculateBatteryCapacity() {
  const capacityInput = document.getElementById("batteryCapacity");
  const degradationInput = document.getElementById("batteryDegradation");
  const output = document.getElementById("currentBatteryCapacity");

  if (!capacityInput || !degradationInput || !output) return;

  const capacity = Number(capacityInput.value);
  const degradation = Number(degradationInput.value);

  if (capacity <= 0 || degradation < 0 || degradation > 100) {
    output.textContent = "Bitte Werte prüfen";
    return;
  }

  const currentCapacity = capacity * (1 - degradation / 100);
  output.textContent = currentCapacity.toLocaleString("de-DE", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1
  }) + " kWh";
}
document.addEventListener("DOMContentLoaded", () => {
  const capacityInput = document.getElementById("batteryCapacity");
  const degradationInput = document.getElementById("batteryDegradation");

  if (!capacityInput || !degradationInput) return;

  const savedCapacity = localStorage.getItem("teslaBatteryCapacity");
  const savedDegradation = localStorage.getItem("teslaBatteryDegradation");

  if (savedCapacity !== null) {
    capacityInput.value = savedCapacity;
  }

  if (savedDegradation !== null) {
    degradationInput.value = savedDegradation;
  }

  capacityInput.addEventListener("input", calculateBatteryCapacity);
  degradationInput.addEventListener("input", calculateBatteryCapacity);

  calculateBatteryCapacity();
});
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
    $("statisticsLabel").textContent =
      start.toLocaleDateString("de-DE") + " – " +
      new Date(end.getTime() - 86400000).toLocaleDateString("de-DE");
  } else if (period === "month") {
    $("statisticsLabel").textContent = monthName(statsDate);
  } else {
    $("statisticsLabel").textContent = String(statsDate.getFullYear());
  }

  // Preisvergleich anhand der selbst eingetragenen Anbieterpreise
  const priceProviders = providers
    .filter(p => Number(p.pricePerKwh) > 0)
    .sort((a, b) => Number(a.pricePerKwh) - Number(b.pricePerKwh));

  if (!priceProviders.length) {
    $("providerComparison").innerHTML =
      "Bitte hinterlege bei deinen Anbietern zuerst einen Strompreis.";
  } else {
    const cheapest = Number(priceProviders[0].pricePerKwh);

    $("providerComparison").innerHTML = priceProviders.map((p, index) => {
     const price = Number(p.pricePerKwh);
const difference = (price - cheapest) * 100;

const batteryCapacity = Number(
  document.getElementById("batteryCapacity")?.value || 60
);

const batteryDegradation = Number(
  document.getElementById("batteryDegradation")?.value || 0
);

const currentCapacity =
  batteryCapacity * (1 - batteryDegradation / 100);

const fullChargeCost = currentCapacity * price;

    return `
  <div class="list-item" style="display:flex; justify-content:space-between; align-items:center; gap:16px;">
    <strong>
      <span class="provider-color"
        style="background:${safe(p.color)}"></span>
      ${safe(p.name)}
    </strong>
    <div style="text-align:right;">
      <div>
        ${index === 0 ? "🏆 " : ""}
      <strong>${euro(price)} pro kWh</strong>
<div class="muted">
  Vollständige Akkuladung: <strong>${euro(fullChargeCost)}</strong>
</div>
      </div>
      <div class="muted">
        ${index === 0 ? "Günstigster Preis" : euro(difference) + " mehr pro 100 kWh"}
      </div>
    </div>
  </div>
`;
}).join("");
}

  // Jahresvergleich
  const year = statsDate.getFullYear();

  const yearTotals = [year - 1, year].map(y => {
    const own = includedCharges().filter(c =>
      c.date.startsWith(String(y))
    );

    return {
      year: y,
      kwh: own.reduce((s, c) => s + Number(c.kwh), 0),
      cost: own.reduce((s, c) => s + Number(c.price), 0)
    };
  });

  $("yearComparison").innerHTML = yearTotals.map(x => `
    <div class="list-item">
      <strong>${x.year}</strong>
      <div class="muted">
        ${number(x.kwh)} kWh · ${euro(x.cost)}
      </div>
    </div>
  `).join("");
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

  const dates = charges.filter(c =>
    c.date.startsWith(monthKey(selectedMonth))
  );

  let html = `
    <h3>${safe(monthName(selectedMonth))}</h3>
    <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:5px;text-align:center">
    ${["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"]
      .map(d => `<strong class="muted">${d}</strong>`).join("")}
  `;

  for (let i = 0; i < offset; i++) {
    html += "<div></div>";
  }

  for (let day = 1; day <= days; day++) {
    const date = year + "-" +
      String(month + 1).padStart(2, "0") + "-" +
      String(day).padStart(2, "0");

    const hasCharge = dates.some(c => c.date === date);

    html += `
      <div style="padding:9px 2px;border-radius:8px;background:${hasCharge ? "#285b3b" : "#24262b"}">
        ${day}
        ${hasCharge ? '<div style="font-size:10px">●</div>' : ""}
      </div>
    `;
  }

  html += `
    </div>
    <p class="muted">Grün markierte Tage enthalten Ladevorgänge.</p>
  `;

  $("chargeCalendar").innerHTML = html;
}

$("exportBackup").addEventListener("click", () => {
  downloadFile(
    "tesla-charge-sicherung.json",
    JSON.stringify({ providers, charges }, null, 2),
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
    row.map(value => '"' + String(value).replace(/"/g, '""') + '"')
      .join(";")
  ).join("\n");

  downloadFile(
    "tesla-charge-export.csv",
    "\uFEFF" + csv,
    "text/csv;charset=utf-8"
  );
});

function downloadFile(filename, content, type) {
  try {
    const oldLink = $("downloadResult");

    if (oldLink) {
      if (oldLink.dataset.url) URL.revokeObjectURL(oldLink.dataset.url);
      oldLink.remove();
    }

    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");
    link.id = "downloadResult";
    link.href = url;
    link.download = filename;
    link.dataset.url = url;
    link.textContent = "⬇ Datei jetzt herunterladen: " + filename;

    link.style.display = "block";
    link.style.marginTop = "18px";
    link.style.padding = "14px";
    link.style.background = "#285b3b";
    link.style.color = "#ffffff";
    link.style.borderRadius = "8px";
    link.style.textAlign = "center";
    link.style.fontWeight = "bold";
    link.style.textDecoration = "none";

    const backupPanel = document.querySelector("#backup .panel");

    if (!backupPanel) {
      throw new Error("Bereich für Datensicherung nicht gefunden.");
    }

    backupPanel.appendChild(link);
    link.scrollIntoView({ behavior: "smooth", block: "nearest" });
  } catch (error) {
    alert("Der Download-Link konnte leider nicht erstellt werden.");
    console.error(error);
  }
}

function renderAll() {
  renderProviderOptions();
  renderOverview();
  renderHistory();
  renderProviders();
  renderStatistics();
  renderCalendar();
}

$("chargeDate").value = new Date().toISOString().slice(0, 10);


function updateBatteryCapacity() {
  const capacity = Number(document.getElementById("batteryCapacity").value);
  const degradation = Number(document.getElementById("batteryDegradation").value);
  const output = document.getElementById("currentBatteryCapacity");

  if (!output) return;

  const current = capacity * (1 - degradation / 100);

  output.textContent = current.toLocaleString("de-DE", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1
  }) + " kWh";
}

function saveBatterySettings() {
  const capacity = Number(document.getElementById("batteryCapacity").value);
  const degradation = Number(document.getElementById("batteryDegradation").value);

  if (!Number.isFinite(capacity) || capacity <= 0 ||
      !Number.isFinite(degradation) || degradation < 0 || degradation > 100) {
    alert("Bitte gültige Werte eingeben.");
    return;
  }

  localStorage.setItem("batteryCapacity", capacity);
  localStorage.setItem("batteryDegradation", degradation);

  updateBatteryCapacity();
  alert("Akku-Einstellungen gespeichert!");
}

function loadBatterySettings() {
  document.getElementById("batteryCapacity").value =
    localStorage.getItem("batteryCapacity") || 60;

  document.getElementById("batteryDegradation").value =
    localStorage.getItem("batteryDegradation") || 8;

  updateBatteryCapacity();
}

loadBatterySettings();

renderAll();
