/**
 * GESTÃO DE FROTA EXECUTIVA - CLIENTE FRONTEND MOBILE FIRST
 */

// Estado Global da Aplicação
const state = {
  token: localStorage.getItem("frota_token") || null,
  user: null,
  vehicles: [],
  drivers: [],
  records: [],
  reports: null,
  activeTab: "new_trip",
  filterMonth: getCurrentYearMonth(),
};

// Utilitários de Data e Moeda
function getCurrentYearMonth() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${yyyy}-${mm}`;
}

function formatDateTimeLocal(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  const yyyy = date.getFullYear();
  const mm = pad(date.getMonth() + 1);
  const dd = pad(date.getDate());
  const hh = pad(date.getHours());
  const mi = pad(date.getMinutes());
  return `${yyyy}-${mm}-${dd}T${hh}:${mi}`;
}

function formatDateDisplay(dateStr) {
  if (!dateStr) return "-";
  try {
    const [d, t] = dateStr.split("T");
    const [yyyy, mm, dd] = d.split("-");
    return `${dd}/${mm}/${yyyy} ${t ? t.substring(0, 5) : ""}`;
  } catch (_e) {
    return dateStr;
  }
}

function formatCurrency(val) {
  const num = Number(val) || 0;
  return num.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatKm(val) {
  const num = Number(val) || 0;
  return `${num.toLocaleString("pt-BR")} km`;
}

// Cliente de Requisições HTTP com Autenticação
async function api(path, options = {}) {
  const headers = options.headers || {};
  if (state.token) {
    headers["Authorization"] = `Bearer ${state.token}`;
  }
  if (options.body && !(options.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(path, { ...options, headers });

  if (res.status === 401) {
    logout();
    throw new Error("Sessão expirada. Faça login novamente.");
  }

  if (options.isBlob) {
    return res.blob();
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || "Ocorreu um erro no servidor.");
  }

  return data;
}

// Sistema de Notificações Toast
function showToast(message, type = "success") {
  const container = document.getElementById("toastContainer");
  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `<span>${message}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateY(-10px)";
    setTimeout(() => toast.remove(), 200);
  }, 3500);
}

// Controle de Autenticação
async function initAuth() {
  if (!state.token) {
    showLoginView();
    return;
  }

  try {
    const res = await api("/api/auth/me");
    state.user = res.user;
    showMainApp();
  } catch (_e) {
    logout();
  }
}

function logout() {
  state.token = null;
  state.user = null;
  localStorage.removeItem("frota_token");
  showLoginView();
}

function showLoginView() {
  document.getElementById("loginView").classList.remove("hidden");
  document.getElementById("appView").classList.add("hidden");
}

function showMainApp() {
  document.getElementById("loginView").classList.add("hidden");
  document.getElementById("appView").classList.remove("hidden");

  // Atualizar cabeçalho do usuário
  document.getElementById("userNameDisplay").textContent = state.user.name;
  const roleBadge = document.getElementById("userRoleDisplay");
  roleBadge.textContent = state.user.role === "admin" ? "ADMINISTRADOR" : "MOTORISTA";
  roleBadge.className = `user-role-badge role-${state.user.role}`;

  // Ajustar abas de navegação conforme perfil
  const adminTabs = document.querySelectorAll(".admin-only");
  adminTabs.forEach((el) => {
    if (state.user.role === "admin") {
      el.classList.remove("hidden");
    } else {
      el.classList.add("hidden");
    }
  });

  // Carregar dados essenciais
  loadVehicles();
  switchTab(state.activeTab || "new_trip");
}

// Alternância de Abas
function switchTab(tabName) {
  state.activeTab = tabName;

  // Atualizar visual da barra inferior
  document.querySelectorAll(".nav-tab").forEach((btn) => {
    if (btn.dataset.tab === tabName) {
      btn.classList.add("active");
    } else {
      btn.classList.remove("active");
    }
  });

  // Ocultar todas as seções
  document.querySelectorAll(".tab-pane").forEach((pane) => pane.classList.add("hidden"));

  // Exibir a seção ativa e carregar dados
  const activePane = document.getElementById(`pane_${tabName}`);
  if (activePane) activePane.classList.remove("hidden");

  if (tabName === "new_trip") {
    setupNewTripForm();
  } else if (tabName === "trips") {
    loadTrips();
  } else if (tabName === "reports") {
    loadReports();
  } else if (tabName === "export_cleanup") {
    loadExportCleanup();
  } else if (tabName === "management") {
    loadManagement();
  }
}

// --------------------------------------------------------------------------
// ABA 1: NOVO LANÇAMENTO (FOCO MOTORISTA / ARMAZENAMENTO RÁPIDO)
// --------------------------------------------------------------------------
async function setupNewTripForm() {
  const form = document.getElementById("formNewTrip");
  if (!form) return;

  const vehicleSelect = document.getElementById("tripVehicle");
  const startKmInput = document.getElementById("tripStartKm");
  const endKmInput = document.getElementById("tripEndKm");
  const diffKmDisplay = document.getElementById("diffKmValue");

  // Preencher veículos ativos
  vehicleSelect.innerHTML = '<option value="">Selecione o veículo...</option>';
  state.vehicles.forEach((v) => {
    const opt = document.createElement("option");
    opt.value = v._id;
    opt.dataset.km = v.currentKm || 0;
    opt.textContent = `${v.plate} — ${v.model} (${v.currentKm || 0} km)`;
    vehicleSelect.appendChild(opt);
  });

  // Pré-preencher data e hora atual
  const now = new Date();
  const startTimeInput = document.getElementById("tripStartTime");
  const endTimeInput = document.getElementById("tripEndTime");

  if (!startTimeInput.value) {
    startTimeInput.value = formatDateTimeLocal(now);
  }
  if (!endTimeInput.value) {
    endTimeInput.value = formatDateTimeLocal(now);
  }

  // Ao selecionar veículo, sugerir o Km atual dele no Km Inicial
  vehicleSelect.onchange = () => {
    const selOpt = vehicleSelect.options[vehicleSelect.selectedIndex];
    if (selOpt && selOpt.dataset.km) {
      startKmInput.value = selOpt.dataset.km;
      calculateKmDelta();
    }
  };

  // Cálculo automático e instantâneo da distância percorrida
  function calculateKmDelta() {
    const s = parseFloat(startKmInput.value) || 0;
    const e = parseFloat(endKmInput.value) || 0;
    if (e >= s && s > 0) {
      const diff = Math.round((e - s) * 10) / 10;
      diffKmDisplay.textContent = `+${diff.toLocaleString("pt-BR")} km`;
      diffKmDisplay.className = "km-preview-value text-blue";
    } else if (e > 0 && e < s) {
      diffKmDisplay.textContent = "Km final menor que inicial!";
      diffKmDisplay.className = "km-preview-value text-rose";
    } else {
      diffKmDisplay.textContent = "0 km";
      diffKmDisplay.className = "km-preview-value text-muted";
    }
  }

  startKmInput.oninput = calculateKmDelta;
  endKmInput.oninput = calculateKmDelta;
}

async function handleTripSubmit(e) {
  e.preventDefault();
  const btn = document.getElementById("btnSubmitTrip");
  btn.disabled = true;
  btn.textContent = "Salvando Lançamento...";

  try {
    const vehicleId = document.getElementById("tripVehicle").value;
    const startDateTime = document.getElementById("tripStartTime").value;
    const endDateTime = document.getElementById("tripEndTime").value;
    const startKm = document.getElementById("tripStartKm").value;
    const endKm = document.getElementById("tripEndKm").value;
    const fuelSpent = document.getElementById("tripFuelSpent").value;
    const fuelLiters = document.getElementById("tripFuelLiters").value;
    const gasStation = document.getElementById("tripGasStation").value;
    const notes = document.getElementById("tripNotes").value;

    await api("/api/records", {
      method: "POST",
      body: JSON.stringify({
        vehicleId,
        startDateTime,
        endDateTime,
        startKm,
        endKm,
        fuelSpent,
        fuelLiters,
        gasStation,
        notes,
      }),
    });

    showToast("Lançamento de serviço salvo com sucesso!", "success");

    // Resetar campos preservando veículo para velocidade
    document.getElementById("tripEndKm").value = "";
    document.getElementById("tripFuelSpent").value = "";
    document.getElementById("tripFuelLiters").value = "";
    document.getElementById("tripGasStation").value = "";
    document.getElementById("tripNotes").value = "";
    document.getElementById("diffKmValue").textContent = "0 km";

    // Recarregar veículos para atualizar o odômetro
    await loadVehicles();
    setupNewTripForm();
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.textContent = "Registrar Saída / Serviço";
  }
}

// --------------------------------------------------------------------------
// ABA 2: HISTÓRICO DE LANÇAMENTOS
// --------------------------------------------------------------------------
async function loadTrips() {
  const container = document.getElementById("tripsListContainer");
  container.innerHTML = '<div style="text-align: center; padding: 24px; color: var(--text-faint);">Carregando lançamentos...</div>';

  try {
    const month = document.getElementById("filterTripsMonth")?.value || "";
    const query = month ? `?month=${month}` : "";
    const records = await api(`/api/records${query}`);
    state.records = records;

    if (records.length === 0) {
      container.innerHTML = `
        <div class="card" style="text-align: center; padding: 32px; color: var(--text-muted);">
          Nenhum lançamento encontrado para o período.
        </div>`;
      return;
    }

    container.innerHTML = "";
    records.forEach((r) => {
      const item = document.createElement("div");
      item.className = "trip-item";
      item.innerHTML = `
        <div class="trip-item-header">
          <div class="trip-vehicle-info">
            <span class="plate-badge">${r.vehiclePlate}</span>
            <span class="trip-model">${r.vehicleModel || ""}</span>
          </div>
          <span class="trip-date">${formatDateDisplay(r.startDateTime)}</span>
        </div>

        <div class="trip-grid-stats">
          <div class="trip-stat-block">
            <span class="trip-stat-label">Km Rodado</span>
            <span class="trip-stat-val text-blue">+${r.distanceKm} km</span>
          </div>
          <div class="trip-stat-block">
            <span class="trip-stat-label">Odômetro</span>
            <span class="trip-stat-val">${r.startKm} ➔ ${r.endKm}</span>
          </div>
          <div class="trip-stat-block">
            <span class="trip-stat-label">Combustível</span>
            <span class="trip-stat-val ${r.fuelSpent > 0 ? "text-amber" : "text-muted"}">
              ${r.fuelSpent > 0 ? formatCurrency(r.fuelSpent) : "R$ 0,00"}
            </span>
          </div>
        </div>

        ${r.gasStation || r.fuelLiters ? `
          <div style="font-size: 0.76rem; color: var(--text-faint); display: flex; gap: 12px;">
            ${r.fuelLiters ? `<span>⛽ ${r.fuelLiters} Litros</span>` : ""}
            ${r.gasStation ? `<span>📍 ${r.gasStation}</span>` : ""}
          </div>
        ` : ""}

        ${r.notes ? `<div class="trip-notes">"${r.notes}"</div>` : ""}

        <div class="trip-footer">
          <span class="trip-driver-tag">Motorista: <strong>${r.driverName}</strong></span>
          <button class="btn-icon-subtle" onclick="deleteTrip('${r._id}')" title="Excluir Lançamento">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18m-2 0v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6m3 0V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>
          </button>
        </div>
      `;
      container.appendChild(item);
    });
  } catch (err) {
    container.innerHTML = `<div class="card" style="color: var(--accent-rose);">${err.message}</div>`;
  }
}

async function deleteTrip(id) {
  if (!confirm("Deseja realmente excluir este lançamento de serviço?")) return;
  try {
    await api(`/api/records/${id}`, { method: "DELETE" });
    showToast("Lançamento excluído com sucesso.");
    loadTrips();
  } catch (err) {
    showToast(err.message, "error");
  }
}

// --------------------------------------------------------------------------
// ABA 3: RELATÓRIOS, MÉDIAS E CÁLCULOS
// --------------------------------------------------------------------------
async function loadReports() {
  const monthFilter = document.getElementById("reportMonthFilter")?.value || "";
  const query = monthFilter ? `?month=${monthFilter}` : "";

  try {
    const data = await api(`/api/reports/summary${query}`);
    const sum = data.summary;

    document.getElementById("repTotalTrips").textContent = sum.totalTrips;
    document.getElementById("repTotalKm").textContent = formatKm(sum.totalKm);
    document.getElementById("repTotalFuel").textContent = formatCurrency(sum.totalFuelSpent);
    document.getElementById("repCostPerKm").textContent = `${formatCurrency(sum.costPerKm)}/km`;

    // Métricas secundárias
    document.getElementById("repAvgKmPerL").textContent = sum.avgKmPerLiter > 0 ? `${sum.avgKmPerLiter} km/L` : "N/D";
    document.getElementById("repTotalLiters").textContent = `${sum.totalFuelLiters} L`;

    // Tabela por Veículo
    const vehTable = document.getElementById("repVehicleTableBody");
    vehTable.innerHTML = "";
    if (data.byVehicle.length === 0) {
      vehTable.innerHTML = '<tr><td colspan="4" style="text-align:center;">Sem dados no período.</td></tr>';
    } else {
      data.byVehicle.forEach((v) => {
        const row = document.createElement("tr");
        row.innerHTML = `
          <td><strong>${v.plate}</strong> <span style="font-size:0.75rem; color:var(--text-faint);">${v.model}</span></td>
          <td class="text-mono">${v.km.toLocaleString("pt-BR")} km</td>
          <td class="text-mono">${formatCurrency(v.fuelSpent)}</td>
          <td class="text-mono">${v.trips}</td>
        `;
        vehTable.appendChild(row);
      });
    }

    // Tabela por Motorista
    const drvTable = document.getElementById("repDriverTableBody");
    drvTable.innerHTML = "";
    if (data.byDriver.length === 0) {
      drvTable.innerHTML = '<tr><td colspan="4" style="text-align:center;">Sem dados no período.</td></tr>';
    } else {
      data.byDriver.forEach((d) => {
        const row = document.createElement("tr");
        row.innerHTML = `
          <td><strong>${d.name}</strong></td>
          <td class="text-mono">${d.km.toLocaleString("pt-BR")} km</td>
          <td class="text-mono">${formatCurrency(d.fuelSpent)}</td>
          <td class="text-mono">${d.trips}</td>
        `;
        drvTable.appendChild(row);
      });
    }
  } catch (err) {
    showToast(err.message, "error");
  }
}

// --------------------------------------------------------------------------
// ABA 4: EXPORTAÇÃO E EXPURGO DO MÊS RETRASADO
// --------------------------------------------------------------------------
async function loadExportCleanup() {
  const previewBox = document.getElementById("cleanupPreviewBox");
  previewBox.innerHTML = '<span style="color: var(--text-faint);">Consultando dados elegíveis para expurgo...</span>';

  // Preencher seletor de meses de exportação com os últimos 12 meses
  const exportSelect = document.getElementById("exportMonthSelect");
  if (exportSelect && exportSelect.options.length <= 1) {
    const monthsNames = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
    const d = new Date();
    for (let i = 0; i < 12; i++) {
      const targetDate = new Date(d.getFullYear(), d.getMonth() - i, 1);
      const yyyy = targetDate.getFullYear();
      const mm = String(targetDate.getMonth() + 1).padStart(2, "0");
      const val = `${yyyy}-${mm}`;
      const opt = document.createElement("option");
      opt.value = val;
      opt.textContent = `${monthsNames[targetDate.getMonth()]} / ${yyyy}`;
      exportSelect.appendChild(opt);
    }
  }

  try {
    const preview = await api("/api/cleanup/preview");
    document.getElementById("cleanupCountBadge").textContent = `${preview.eligibleCount} registros elegíveis`;
    document.getElementById("cleanupCutoffDesc").textContent = preview.label;

    if (preview.eligibleCount > 0) {
      document.getElementById("btnExecutePurge").disabled = false;
      previewBox.innerHTML = `
        <div style="font-size: 0.85rem; color: var(--text-muted); line-height: 1.6;">
          Existem <strong>${preview.eligibleCount} registros</strong> anteriores a este período prontos para expurgo.<br>
          ${preview.oldestRecordDate ? `<span style="font-size:0.75rem; color:var(--text-faint);">Registro mais antigo detectado: ${formatDateDisplay(preview.oldestRecordDate)}</span>` : ""}
        </div>
      `;
    } else {
      document.getElementById("btnExecutePurge").disabled = true;
      previewBox.innerHTML = `
        <div style="font-size: 0.85rem; color: var(--accent-emerald);">
          ✓ Nenhum registro antigo pendente de exclusão. A base está limpa e otimizada.
        </div>
      `;
    }
  } catch (err) {
    previewBox.innerHTML = `<span style="color: var(--accent-rose);">${err.message}</span>`;
  }
}

function downloadCsvExport() {
  const month = document.getElementById("exportMonthSelect")?.value || "all";
  const url = `/api/export/csv?month=${month}`;
  
  // Cria link temporário com token de autorização via fetch blob para preservar segurança JWT
  api(url, { isBlob: true })
    .then((blob) => {
      const downloadUrl = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = downloadUrl;
      a.download = `frota_export_${month}_${Date.now()}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(downloadUrl);
      showToast("Download do arquivo CSV concluído com sucesso!");
    })
    .catch((err) => showToast(err.message, "error"));
}

function downloadJsonExport() {
  const month = document.getElementById("exportMonthSelect")?.value || "all";
  const url = `/api/export/json?month=${month}`;

  api(url)
    .then((data) => {
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const downloadUrl = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = downloadUrl;
      a.download = `frota_dados_${month}_${Date.now()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(downloadUrl);
      showToast("Arquivo JSON baixado com sucesso!");
    })
    .catch((err) => showToast(err.message, "error"));
}

function openPurgeConfirmModal() {
  document.getElementById("modalPurge").classList.add("open");
}

function closePurgeModal() {
  document.getElementById("modalPurge").classList.remove("open");
}

async function confirmExecutePurge() {
  const btn = document.getElementById("btnConfirmPurgeAction");
  btn.disabled = true;
  btn.textContent = "Apagando registros...";

  try {
    const res = await api("/api/cleanup/purge", { method: "POST" });
    closePurgeModal();
    showToast(res.message, "success");
    loadExportCleanup();
    loadReports();
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.textContent = "Sim, Apagar Definitivamente";
  }
}

// --------------------------------------------------------------------------
// ABA 5: CADASTROS (VEÍCULOS E MOTORISTAS)
// --------------------------------------------------------------------------
async function loadManagement() {
  loadVehiclesList();
  loadDriversList();
}

async function loadVehicles() {
  try {
    const list = await api("/api/vehicles");
    state.vehicles = list;
  } catch (_e) {
    state.vehicles = [];
  }
}

async function loadVehiclesList() {
  const container = document.getElementById("manageVehiclesList");
  container.innerHTML = "Carregando veículos...";

  try {
    await loadVehicles();
    container.innerHTML = "";
    if (state.vehicles.length === 0) {
      container.innerHTML = '<div style="color:var(--text-faint); padding:10px;">Nenhum veículo cadastrado.</div>';
      return;
    }

    state.vehicles.forEach((v) => {
      const item = document.createElement("div");
      item.className = "trip-item";
      item.innerHTML = `
        <div class="trip-item-header">
          <div style="display:flex; align-items:center; gap:8px;">
            <span class="plate-badge">${v.plate}</span>
            <strong>${v.model}</strong>
          </div>
          <span class="text-mono text-blue">${(v.currentKm || 0).toLocaleString("pt-BR")} km</span>
        </div>
        <div style="font-size:0.75rem; color:var(--text-muted); display:flex; justify-content:space-between; align-items:center;">
          <span>${v.brand || ""} ${v.year ? `(${v.year})` : ""}</span>
          <button class="btn-icon-subtle" onclick="deleteVehicle('${v._id}')" title="Excluir Veículo">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18m-2 0v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6m3 0V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>
          </button>
        </div>
      `;
      container.appendChild(item);
    });
  } catch (err) {
    container.innerHTML = `<span style="color:var(--accent-rose);">${err.message}</span>`;
  }
}

async function handleNewVehicleSubmit(e) {
  e.preventDefault();
  const plate = document.getElementById("newVehPlate").value;
  const model = document.getElementById("newVehModel").value;
  const brand = document.getElementById("newVehBrand").value;
  const currentKm = document.getElementById("newVehKm").value;

  try {
    await api("/api/vehicles", {
      method: "POST",
      body: JSON.stringify({ plate, model, brand, currentKm }),
    });

    showToast("Veículo cadastrado com sucesso!");
    document.getElementById("formNewVehicle").reset();
    loadVehiclesList();
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function deleteVehicle(id) {
  if (!confirm("Deseja realmente remover este veículo?")) return;
  try {
    await api(`/api/vehicles/${id}`, { method: "DELETE" });
    showToast("Veículo removido com sucesso.");
    loadVehiclesList();
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function loadDriversList() {
  const container = document.getElementById("manageDriversList");
  container.innerHTML = "Carregando usuários...";

  try {
    const list = await api("/api/users");
    state.drivers = list;
    container.innerHTML = "";

    list.forEach((u) => {
      const item = document.createElement("div");
      item.className = "trip-item";
      item.innerHTML = `
        <div class="trip-item-header">
          <div>
            <strong>${u.name}</strong>
            <div style="font-size:0.75rem; color:var(--text-faint);">${u.email}</div>
          </div>
          <span class="user-role-badge role-${u.role}">${u.role.toUpperCase()}</span>
        </div>
        <div style="font-size:0.75rem; color:var(--text-muted); display:flex; justify-content:space-between; align-items:center;">
          <span>${u.phone || "Sem telefone"}</span>
          ${u._id !== state.user.id ? `
            <button class="btn-icon-subtle" onclick="deleteUser('${u._id}')" title="Excluir Usuário">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18m-2 0v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6m3 0V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>
            </button>
          ` : '<span style="font-size:0.7rem; color:var(--text-faint);">(Você)</span>'}
        </div>
      `;
      container.appendChild(item);
    });
  } catch (err) {
    container.innerHTML = `<span style="color:var(--accent-rose);">${err.message}</span>`;
  }
}

async function handleNewUserSubmit(e) {
  e.preventDefault();
  const name = document.getElementById("newUserName").value;
  const email = document.getElementById("newUserEmail").value;
  const password = document.getElementById("newUserPassword").value;
  const role = document.getElementById("newUserRole").value;
  const phone = document.getElementById("newUserPhone").value;

  try {
    await api("/api/users", {
      method: "POST",
      body: JSON.stringify({ name, email, password, role, phone }),
    });

    showToast("Usuário cadastrado com sucesso!");
    document.getElementById("formNewUser").reset();
    loadDriversList();
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function deleteUser(id) {
  if (!confirm("Deseja realmente remover este usuário/motorista?")) return;
  try {
    await api(`/api/users/${id}`, { method: "DELETE" });
    showToast("Usuário removido com sucesso.");
    loadDriversList();
  } catch (err) {
    showToast(err.message, "error");
  }
}

// --------------------------------------------------------------------------
// INICIALIZAÇÃO E EVENT LISTENERS
// --------------------------------------------------------------------------
document.addEventListener("DOMContentLoaded", () => {
  initAuth();

  // Formulário de Login
  const loginForm = document.getElementById("loginForm");
  if (loginForm) {
    loginForm.onsubmit = async (e) => {
      e.preventDefault();
      const email = document.getElementById("loginEmail").value;
      const password = document.getElementById("loginPassword").value;
      const btn = document.getElementById("btnLoginSubmit");
      btn.disabled = true;
      btn.textContent = "Acessando...";

      try {
        const res = await api("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ email, password }),
        });
        state.token = res.token;
        state.user = res.user;
        localStorage.setItem("frota_token", res.token);
        showToast(`Bem-vindo, ${res.user.name}!`);
        showMainApp();
      } catch (err) {
        showToast(err.message, "error");
      } finally {
        btn.disabled = false;
        btn.textContent = "Entrar no Sistema";
      }
    };
  }

  // Atalhos de Login Rápido no formulário de login
  document.getElementById("btnFastLoginAdmin")?.addEventListener("click", () => {
    document.getElementById("loginEmail").value = "admin@frota.com";
    document.getElementById("loginPassword").value = "admin123";
  });

  document.getElementById("btnFastLoginDriver")?.addEventListener("click", () => {
    document.getElementById("loginEmail").value = "carlos@frota.com";
    document.getElementById("loginPassword").value = "motorista123";
  });

  // Logout
  document.getElementById("btnLogout")?.addEventListener("click", logout);

  // Navegação das Abas
  document.querySelectorAll(".nav-tab").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  // Formulários
  document.getElementById("formNewTrip")?.addEventListener("submit", handleTripSubmit);
  document.getElementById("formNewVehicle")?.addEventListener("submit", handleNewVehicleSubmit);
  document.getElementById("formNewUser")?.addEventListener("submit", handleNewUserSubmit);

  // Botões de Exportação e Limpeza
  document.getElementById("btnExportCsv")?.addEventListener("click", downloadCsvExport);
  document.getElementById("btnExportJson")?.addEventListener("click", downloadJsonExport);
  document.getElementById("btnExecutePurge")?.addEventListener("click", openPurgeConfirmModal);
  document.getElementById("btnCancelPurge")?.addEventListener("click", closePurgeModal);
  document.getElementById("btnConfirmPurgeAction")?.addEventListener("click", confirmExecutePurge);
  document.getElementById("btnBackupBeforePurge")?.addEventListener("click", () => {
    downloadCsvExport();
  });

  // Filtros de Relatórios e Histórico
  document.getElementById("reportMonthFilter")?.addEventListener("change", loadReports);
  document.getElementById("filterTripsMonth")?.addEventListener("change", loadTrips);
});
