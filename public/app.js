import { connect, disconnect, isConnected, getLocalStorage, request } from "https://esm.sh/@stacks/connect@8.2.6";

// ==========================================================================
// Shared state + element refs
// ==========================================================================

const bootLoader = document.getElementById("boot-loader");
const searchZone = document.getElementById("search-zone");
const dashboard = document.getElementById("dashboard");
const errorZone = document.getElementById("error-zone");
const errorMessage = document.getElementById("error-message");
const errorRetry = document.getElementById("error-retry");
const searchForm = document.getElementById("search-form");
const searchInput = document.getElementById("search-input");
const searchHint = document.getElementById("search-hint");
const identityValue = document.getElementById("identity-value");
const identityClear = document.getElementById("identity-clear");
const identityFavorite = document.getElementById("identity-favorite");

const sidebarSearchForm = document.getElementById("sidebar-search-form");
const sidebarSearchInput = document.getElementById("sidebar-search-input");

const STX_FORMAT = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const SBTC_FORMAT = new Intl.NumberFormat("en-US", { maximumFractionDigits: 6 });
const DATE_FORMAT = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "short", day: "numeric" });

let currentUser = null; // { address } | null
let currentWalletShown = null; // address currently displayed on the Home dashboard
let currentWalletLabel = null; // BNS name for the current wallet, if resolved via a name

// ==========================================================================
// Boot loader
// ==========================================================================

function hideBootLoader() { bootLoader.setAttribute("data-hidden", "true"); }
function showBootLoader() { bootLoader.removeAttribute("data-hidden"); }

window.addEventListener("DOMContentLoaded", () => {
  setTimeout(hideBootLoader, 650);
});

// ==========================================================================
// Fetch helper (always sends the session cookie)
// ==========================================================================

async function fetchJSON(url, options = {}) {
  const res = await fetch(url, { credentials: "include", ...options });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

// ==========================================================================
// Router: hash-based, one section per view
// ==========================================================================

const VIEW_TITLES = {
  home: "Home",
  favorites: "Favorites",
  watchlist: "Watchlist",
  bounties: "Bounties",
  compare: "Compare",
  profile: "Profile",
  settings: "Settings",
  about: "About",
  privacy: "Privacy",
  terms: "Terms",
};

function currentRoute() {
  const hash = window.location.hash.replace(/^#\/?/, "");
  return VIEW_TITLES[hash] ? hash : "home";
}

function renderRoute() {
  const route = currentRoute();

  document.querySelectorAll(".view").forEach((section) => {
    section.hidden = section.dataset.view !== route;
  });

  document.querySelectorAll(".nav-link").forEach((link) => {
    link.classList.toggle("is-active", link.dataset.nav === route);
  });

  document.getElementById("topbar-title").textContent = VIEW_TITLES[route];
  closeSidebarDrawer();

  if (route === "watchlist") loadWatchlist();
  if (route === "favorites") loadFavorites();
  if (route === "bounties") loadBountyBrowse();
  if (route === "profile") renderProfileView();
  if (route === "settings") renderSettingsView();
}

window.addEventListener("hashchange", renderRoute);

function navigate(route) {
  window.location.hash = `/${route}`;
}

// ==========================================================================
// Sidebar mobile drawer
// ==========================================================================

const sidebar = document.getElementById("sidebar");
const sidebarBackdrop = document.getElementById("sidebar-backdrop");
const hamburgerBtn = document.getElementById("hamburger-btn");

function openSidebarDrawer() {
  sidebar.classList.add("is-open");
  sidebarBackdrop.hidden = false;
  hamburgerBtn.setAttribute("aria-expanded", "true");
}
function closeSidebarDrawer() {
  sidebar.classList.remove("is-open");
  sidebarBackdrop.hidden = true;
  hamburgerBtn.setAttribute("aria-expanded", "false");
}
hamburgerBtn.addEventListener("click", () => {
  sidebar.classList.contains("is-open") ? closeSidebarDrawer() : openSidebarDrawer();
});
sidebarBackdrop.addEventListener("click", closeSidebarDrawer);

// ==========================================================================
// Theme toggle (light/dark, persisted)
// ==========================================================================

const themeToggleBtn = document.getElementById("theme-toggle-btn");

function setTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  try {
    localStorage.setItem("stacksfolio-theme", theme);
  } catch {
    // Private browsing / storage disabled: theme just won't persist.
  }
}

themeToggleBtn.addEventListener("click", () => {
  const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  setTheme(current === "dark" ? "light" : "dark");
  homeHistory.refreshTheme();
  profileHistory.refreshTheme();
});

// ==========================================================================
// Right properties panel (optional, desktop only)
// ==========================================================================

const rightPanel = document.getElementById("right-panel");
const rightPanelBody = document.getElementById("right-panel-body");
document.getElementById("panel-toggle-btn").addEventListener("click", () => {
  rightPanel.hidden = !rightPanel.hidden;
});
document.getElementById("right-panel-close").addEventListener("click", () => {
  rightPanel.hidden = true;
});

function updateRightPanel(address, raw) {
  rightPanelBody.innerHTML = `
    <div class="stat-row" style="border-top:none;"><span class="stat-row-label">Address</span></div>
    <p class="mono-inline" style="font-size:12.5px; word-break:break-all; margin:0 0 14px;">${address}</p>
    <a href="https://explorer.hiro.so/address/${address}" target="_blank" rel="noopener noreferrer" style="font-size:13px; color:var(--purple-dark); font-weight:600;">View on Stacks Explorer &rarr;</a>
    <pre style="margin-top:16px; font-family:var(--font-mono); font-size:11px; background:var(--bg); padding:10px; border-radius:8px; overflow-x:auto; white-space:pre-wrap; word-break:break-all;">${JSON.stringify(raw, null, 2)}</pre>
  `;
}

// ==========================================================================
// Wallet connect (auth) flow
// ==========================================================================

const walletConnectZone = document.getElementById("wallet-connect-zone");

function renderConnectZone() {
  if (currentUser) {
    const short = `${currentUser.address.slice(0, 6)}...${currentUser.address.slice(-4)}`;
    walletConnectZone.innerHTML = `
      <div class="account-pill">
        <span class="account-pill-dot"></span>
        <span class="account-pill-address">${short}</span>
        <button class="account-pill-disconnect" id="disconnect-btn" type="button">Disconnect</button>
      </div>
    `;
    document.getElementById("disconnect-btn").addEventListener("click", handleDisconnect);
  } else {
    walletConnectZone.innerHTML = `<button class="connect-btn" id="connect-btn" type="button">Connect Wallet</button>`;
    document.getElementById("connect-btn").addEventListener("click", handleConnect);
  }
}

// ==========================================================================
// Bounty win notifications (in-app Notification API, not full push --
// this only fires while the tab is open, not when the browser is closed).
// ==========================================================================

const BOUNTY_CHECK_INTERVAL_MS = 3 * 60 * 1000;
let bountyCheckTimer = null;

function seenWinsKey(address) {
  return `stacksfolio-seen-wins-${address}`;
}

function getSeenWinIds(address) {
  try {
    const raw = localStorage.getItem(seenWinsKey(address));
    return raw === null ? null : JSON.parse(raw); // null = never checked before
  } catch {
    return null;
  }
}

function saveSeenWinIds(address, ids) {
  try {
    localStorage.setItem(seenWinsKey(address), JSON.stringify(ids));
  } catch {
    // Storage disabled (e.g. private browsing) -- notifications for this
    // session just won't dedupe across reloads, which is a minor tradeoff.
  }
}

async function checkForNewBountyWins(address) {
  try {
    const data = await fetchJSON(`/api/bounties/stats/${address}`);
    const wins = data.wins || [];
    const currentIds = wins.map((w) => w.id);
    const previouslySeen = getSeenWinIds(address);

    if (previouslySeen === null) {
      // First check ever for this address: just establish the baseline,
      // don't notify for wins that already existed before we started watching.
      saveSeenWinIds(address, currentIds);
      return;
    }

    const seenSet = new Set(previouslySeen);
    const newWins = wins.filter((w) => !seenSet.has(w.id));

    if (newWins.length > 0 && "Notification" in window && Notification.permission === "granted") {
      newWins.forEach((w) => {
        new Notification("Stacksfolio -- bounty won", {
          body: w.name ? `You won: ${w.name}` : "You won a bounty",
        });
      });
    }

    saveSeenWinIds(address, currentIds);
  } catch {
    // Network hiccup or bounties not configured -- just try again next interval.
  }
}

function startBountyWinPolling(address) {
  stopBountyWinPolling();
  checkForNewBountyWins(address);
  bountyCheckTimer = setInterval(() => checkForNewBountyWins(address), BOUNTY_CHECK_INTERVAL_MS);
}

function stopBountyWinPolling() {
  if (bountyCheckTimer) {
    clearInterval(bountyCheckTimer);
    bountyCheckTimer = null;
  }
}

async function restoreSession() {
  try {
    const data = await fetchJSON("/api/auth/me");
    currentUser = { address: data.address };
    startBountyWinPolling(currentUser.address);
  } catch {
    currentUser = null;
  }
  renderConnectZone();
  renderRoute();
}

async function handleConnect(evt) {
  const btn = evt?.currentTarget;
  if (btn) btn.dataset.busy = "true";
  try {
    if (!isConnected()) {
      await connect();
    }
    const stored = getLocalStorage();
    const address = stored?.addresses?.stx?.[0]?.address;
    if (!address) throw new Error("No Stacks address returned by wallet");

    const { nonce, message } = await fetchJSON("/api/auth/challenge");
    const signResponse = await request("stx_signMessage", { message });

    const data = await fetchJSON("/api/auth/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        address,
        publicKey: signResponse.publicKey,
        signature: signResponse.signature,
        nonce,
      }),
    });

    currentUser = { address: data.address };
    startBountyWinPolling(currentUser.address);
    renderConnectZone();
    renderRoute();
  } catch (err) {
    alert(err.message || "Could not connect wallet. Please try again.");
  } finally {
    if (btn) btn.dataset.busy = "false";
  }
}

async function handleDisconnect() {
  try {
    await fetchJSON("/api/auth/logout", { method: "POST" });
  } catch {
    // Clear local state regardless of network outcome.
  }
  disconnect();
  currentUser = null;
  stopBountyWinPolling();
  renderConnectZone();
  renderRoute();
}

// Wire up the extra "Connect Wallet" buttons that live inside auth-gates.
document.addEventListener("click", (e) => {
  if (["watchlist-connect-btn", "profile-connect-btn", "settings-connect-btn", "favorites-connect-btn"].includes(e.target.id)) {
    handleConnect(e);
  }
});

// ==========================================================================
// Home view: search + dashboard cards (unchanged core logic)
// ==========================================================================

function setCardState(cardId, state, html) {
  const card = document.getElementById(cardId);
  const body = card.querySelector(".card-body");
  card.dataset.state = state;
  if (html !== undefined) body.innerHTML = html;
}

function skeletonHTML() {
  return `
    <div class="skeleton-block skeleton-block--lg"></div>
    <div class="skeleton-block"></div>
    <div class="skeleton-block skeleton-block--sm"></div>
  `;
}

function showError(message) {
  searchZone.hidden = true;
  dashboard.hidden = true;
  errorZone.hidden = false;
  errorMessage.textContent = message;
}

function showDashboardShell(displayLabel, address, label) {
  errorZone.hidden = true;
  searchZone.hidden = true;
  dashboard.hidden = false;
  identityValue.textContent = displayLabel;
  currentWalletShown = address;
  currentWalletLabel = label || null;
  identityFavorite.hidden = !currentUser;
  identityFavorite.textContent = "Save to favorites";
  identityFavorite.disabled = false;

  setCardState("card-portfolio", "loading", skeletonHTML());
  setCardState("card-stacking", "loading", skeletonHTML());
  setCardState("card-bns", "loading", `<div class="skeleton-block skeleton-block--lg"></div><div class="skeleton-block"></div>`);
  setCardState("card-sbtc", "loading", `<div class="skeleton-block skeleton-block--lg"></div><div class="skeleton-block"></div>`);
}

function resetToSearch() {
  dashboard.hidden = true;
  errorZone.hidden = true;
  searchZone.hidden = false;
  searchInput.value = "";
  searchHint.textContent = "";
  currentWalletShown = null;
  history.pushState({}, "", window.location.pathname + window.location.hash.split("?")[0]);
}

identityClear.addEventListener("click", resetToSearch);
errorRetry.addEventListener("click", resetToSearch);

identityFavorite.addEventListener("click", async () => {
  if (!currentUser || !currentWalletShown) return;
  identityFavorite.disabled = true;
  try {
    await fetchJSON("/api/favorites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ address: currentWalletShown, label: currentWalletLabel }),
    });
    identityFavorite.textContent = "Saved";
    if (currentRoute() === "favorites") loadFavorites();
  } catch (err) {
    alert(err.message || "Could not save favorite");
    identityFavorite.disabled = false;
  }
});

function renderPortfolio(data, opts = {}) {
  const { cardId = "card-portfolio", updateCalc = true, updatePanel = true } = opts;
  const stxBalance = STX_FORMAT.format(data.stx.balance);
  const lockedNote = data.stx.locked > 0
    ? `<div class="stat-row"><span class="stat-row-label">Locked (stacking)</span><span class="stat-row-value">${STX_FORMAT.format(data.stx.locked)} STX</span></div>`
    : "";

  setCardState(cardId, "ready", `
    <p class="stat-primary">${stxBalance} <small>STX</small></p>
    ${lockedNote}
    <div class="stat-row"><span class="stat-row-label">sBTC balance</span><span class="stat-row-value">${SBTC_FORMAT.format(data.sbtc.balance)} sBTC</span></div>
    <div class="stat-row"><span class="stat-row-label">NFTs held</span><span class="stat-row-value">${data.nftCount}</span></div>
    <div class="stat-row"><span class="stat-row-label">Other tokens</span><span class="stat-row-value">${data.otherTokens.length}</span></div>
  `);

  if (updateCalc && !calcUserEdited) {
    const amount = data.stx.locked > 0 ? data.stx.locked : data.stx.balance;
    calcAmount.value = Math.round(amount);
    calcSourceNote.hidden = false;
    calcSourceNote.textContent = data.stx.locked > 0
      ? "Using this wallet's currently locked STX. Edit the amount to try a different scenario."
      : "Using this wallet's STX balance. Edit the amount to try a different scenario.";
    updateCalculator();
  }

  if (updatePanel) updateRightPanel(currentWalletShown, data);
}

function renderStacking(data, cardId = "card-stacking") {
  if (!data.isStacking) {
    setCardState(cardId, "ready", `
      <span class="badge badge--inactive">Not currently stacking</span>
      <p class="empty-note" style="margin-top:14px;">This address has no STX locked in the current cycle. Lock STX with a pool or solo-stack to start earning BTC rewards.</p>
    `);
    return;
  }

  const cycleId = data.currentCycle.id != null ? `Cycle ${data.currentCycle.id}` : "Current cycle";
  const unlockDate = data.estimatedUnlockDate
    ? DATE_FORMAT.format(new Date(data.estimatedUnlockDate))
    : "Unknown";

  setCardState(cardId, "ready", `
    <span class="badge badge--active">Stacking active</span>
    <p class="stat-primary" style="margin-top:14px;">${STX_FORMAT.format(data.lockedStx)} <small>STX locked</small></p>
    <div class="stat-row"><span class="stat-row-label">${cycleId}</span><span class="stat-row-value">${data.rewardCycleDurationDays ? data.rewardCycleDurationDays + " day cycle" : "—"}</span></div>
    <div class="stat-row"><span class="stat-row-label">Estimated unlock</span><span class="stat-row-value">${unlockDate}</span></div>
  `);
}

function renderBns(data, cardId = "card-bns") {
  if (!data.names || data.names.length === 0) {
    setCardState(cardId, "ready", `<p class="empty-note">No BNS names are registered to this address yet.</p>`);
    return;
  }

  const items = data.names.map((n) => `
    <li class="name-item">
      <span class="name-item-name">${n.name}</span>
      <span class="name-item-status">${n.status === "name-register" ? "active" : n.status}</span>
    </li>
  `).join("");

  setCardState(cardId, "ready", `<ul class="name-list">${items}</ul>`);
}

function renderSbtc(data, cardId = "card-sbtc") {
  const supply = data.totalSupplySbtc != null
    ? SBTC_FORMAT.format(data.totalSupplySbtc)
    : "Unavailable";

  const badge = data.feedStatus === "live"
    ? `<span class="badge badge--active">Live data feed</span>`
    : `<span class="badge badge--inactive">Feed degraded</span>`;

  const vol = data.volume || {};
  const activity = (data.recentActivity || []).slice(0, 5).map((a) => `
    <li class="activity-item">
      <span class="activity-fn">${a.kind !== "other" ? a.kind : a.function}${a.amountSbtc != null ? " - " + SBTC_FORMAT.format(a.amountSbtc) + " sBTC" : ""}</span>
      <span class="activity-time">${a.timestamp ? DATE_FORMAT.format(new Date(a.timestamp)) : "-"}</span>
    </li>
  `).join("");

  setCardState(cardId, "ready", `
    ${badge}
    <p class="stat-primary" style="margin-top:14px;">${supply} <small>sBTC in circulation</small></p>
    <div class="stat-row"><span class="stat-row-label">Mint volume (24h)</span><span class="stat-row-value">${SBTC_FORMAT.format(vol.mintVolume24h || 0)} sBTC</span></div>
    <div class="stat-row"><span class="stat-row-label">Redeem volume (24h)</span><span class="stat-row-value">${SBTC_FORMAT.format(vol.redeemVolume24h || 0)} sBTC</span></div>
    <p class="empty-note" style="margin-top:10px;">Backed 1:1 by BTC held by the decentralized signer set. Volume reflects the sBTC deposit and withdrawal contracts, not a reserve audit.</p>
    ${activity ? `<ul class="activity-list">${activity}</ul>` : ""}
  `);
}

// ==========================================================================
// Historical balance chart (Chart.js, reused for Home and Profile)
// ==========================================================================

function createHistoryController(bodyElementId) {
  let chart = null;
  let lastRows = null;

  function formatLabel(iso) {
    const d = new Date(iso);
    return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(d);
  }

  function themeColors() {
    const styles = getComputedStyle(document.documentElement);
    return {
      ink: styles.getPropertyValue("--ink").trim() || "#15162B",
      muted: styles.getPropertyValue("--muted").trim() || "#6B6B85",
      border: styles.getPropertyValue("--border").trim() || "#E7E6F2",
      purple: styles.getPropertyValue("--purple").trim() || "#7C3AED",
      orange: styles.getPropertyValue("--orange").trim() || "#F97316",
    };
  }

  function renderChart(rows) {
    lastRows = rows;
    const body = document.getElementById(bodyElementId);
    const canvas = body.querySelector(".history-canvas");
    const note = body.querySelector(".history-note");

    if (!rows || rows.length < 2) {
      note.textContent = rows && rows.length === 1
        ? "Just started tracking this wallet. Check back later for a trend line as more data points come in."
        : "No history recorded yet for this wallet.";
      canvas.closest(".history-canvas-wrap").hidden = true;
      return;
    }

    note.textContent = "";
    canvas.closest(".history-canvas-wrap").hidden = false;

    const labels = rows.map((r) => formatLabel(r.capturedAt));
    const stxData = rows.map((r) => r.stxBalance);
    const sbtcData = rows.map((r) => r.sbtcBalance);
    const c = themeColors();

    if (chart) chart.destroy();
    chart = new Chart(canvas.getContext("2d"), {
      type: "line",
      data: {
        labels,
        datasets: [
          {
            label: "STX balance",
            data: stxData,
            borderColor: c.purple,
            backgroundColor: c.purple + "14",
            yAxisID: "y",
            tension: 0.25,
            pointRadius: 2,
            fill: true,
          },
          {
            label: "sBTC balance",
            data: sbtcData,
            borderColor: c.orange,
            backgroundColor: c.orange + "14",
            yAxisID: "y1",
            tension: 0.25,
            pointRadius: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { position: "bottom", labels: { boxWidth: 10, font: { size: 11 }, color: c.muted } },
        },
        scales: {
          x: { ticks: { color: c.muted }, grid: { color: c.border } },
          y: {
            type: "linear", position: "left",
            title: { display: true, text: "STX", color: c.muted },
            ticks: { color: c.muted },
            grid: { color: c.border },
          },
          y1: {
            type: "linear", position: "right",
            title: { display: true, text: "sBTC", color: c.muted },
            ticks: { color: c.muted },
            grid: { drawOnChartArea: false },
          },
        },
      },
    });
  }

  async function load(address, days = 30) {
    const body = document.getElementById(bodyElementId);
    body.innerHTML = `
      <div class="history-controls">
        <button type="button" data-days="7">7D</button>
        <button type="button" data-days="30">30D</button>
        <button type="button" data-days="90">90D</button>
      </div>
      <div class="history-canvas-wrap"><canvas class="history-canvas"></canvas></div>
      <p class="empty-note history-note"></p>
    `;

    body.querySelectorAll("[data-days]").forEach((btn) => {
      btn.classList.toggle("is-active", Number(btn.dataset.days) === days);
      btn.addEventListener("click", () => load(address, Number(btn.dataset.days)));
    });

    try {
      let { history } = await fetchJSON(`/api/history/${address}?days=${days}`);
      if (!history || history.length === 0) {
        // Seed a first data point so returning visitors start seeing a trend.
        await fetchJSON(`/api/history/${address}/snapshot`, { method: "POST" }).catch(() => {});
        ({ history } = await fetchJSON(`/api/history/${address}?days=${days}`));
      }
      renderChart(history);
    } catch (err) {
      body.querySelector(".history-note").textContent = `Could not load history: ${err.message}`;
      body.querySelector(".history-canvas-wrap").hidden = true;
    }
  }

  function refreshTheme() {
    // Redraw with the last data we already have -- no network call needed.
    if (lastRows) renderChart(lastRows);
  }

  return { load, refreshTheme };
}

const homeHistory = createHistoryController("history-body");
const profileHistory = createHistoryController("profile-history-body");

async function runLookup(query) {
  showBootLoader();
  try {
    const { address, name } = await fetchJSON(`/api/lookup/${encodeURIComponent(query)}`);
    hideBootLoader();
    navigate("home");
    showDashboardShell(name ? `${name} (${address})` : address, address, name);
    calcUserEdited = false;
    calcSourceNote.hidden = true;

    const jobs = [
      fetchJSON(`/api/portfolio/${address}`).then(renderPortfolio).catch((e) =>
        setCardState("card-portfolio", "error", `<p class="empty-note">Could not load portfolio: ${e.message}</p>`)
      ),
      fetchJSON(`/api/stacking/${address}`).then(renderStacking).catch((e) =>
        setCardState("card-stacking", "error", `<p class="empty-note">Could not load stacking status: ${e.message}</p>`)
      ),
      fetchJSON(`/api/bns/${address}`).then(renderBns).catch((e) =>
        setCardState("card-bns", "error", `<p class="empty-note">Could not load BNS names: ${e.message}</p>`)
      ),
      fetchJSON(`/api/sbtc/status`).then(renderSbtc).catch((e) =>
        setCardState("card-sbtc", "error", `<p class="empty-note">Could not load sBTC status: ${e.message}</p>`)
      ),
      homeHistory.load(address).catch(() => {}),
    ];

    await Promise.allSettled(jobs);
  } catch (err) {
    hideBootLoader();
    showError(err.message || "Could not resolve that address or name.");
  }
}

searchForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const value = searchInput.value.trim();
  if (!value) {
    searchHint.textContent = "Enter a Stacks address (SP…/ST…) or a BNS name (e.g. muneeb.btc).";
    return;
  }
  searchHint.textContent = "";
  runLookup(value);
});

sidebarSearchForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const value = sidebarSearchInput.value.trim();
  if (!value) return;
  sidebarSearchInput.value = "";
  runLookup(value);
});

const params = new URLSearchParams(window.location.search);
const initialQuery = params.get("q");

// ==========================================================================
// Rewards calculator
// ==========================================================================

const calcAmount = document.getElementById("calc-amount");
const calcApy = document.getElementById("calc-apy");
const calcApyValue = document.getElementById("calc-apy-value");
const calcPerCycle = document.getElementById("calc-per-cycle");
const calcMonthly = document.getElementById("calc-monthly");
const calcAnnual = document.getElementById("calc-annual");
const calcSourceNote = document.getElementById("calc-source-note");
let calcUserEdited = false;

function updateCalculator() {
  const amount = Number(calcAmount.value) || 0;
  const apy = Number(calcApy.value) || 0;
  calcApyValue.textContent = `${apy}%`;

  const annual = amount * (apy / 100);
  const monthly = annual / 12;
  const perCycle = annual / (365 / 14);

  calcPerCycle.textContent = `${STX_FORMAT.format(perCycle)} STX`;
  calcMonthly.textContent = `${STX_FORMAT.format(monthly)} STX`;
  calcAnnual.textContent = `${STX_FORMAT.format(annual)} STX`;
}

calcAmount.addEventListener("input", () => {
  calcUserEdited = true;
  updateCalculator();
});
calcApy.addEventListener("input", updateCalculator);
updateCalculator();

// ==========================================================================
// Watchlist view (requires auth)
// ==========================================================================

const watchlistAuthgate = document.getElementById("watchlist-authgate");
const watchlistContent = document.getElementById("watchlist-content");
const watchlistForm = document.getElementById("watchlist-form");
const watchlistInput = document.getElementById("watchlist-input");
const watchlistHint = document.getElementById("watchlist-hint");
const watchList = document.getElementById("watch-list");

function renderWatchlist(items) {
  if (!items || items.length === 0) {
    watchList.innerHTML = `<li class="empty-note">No names watched yet. Add one above to get notified when it's available.</li>`;
    return;
  }

  watchList.innerHTML = items.map((item) => {
    const badge = item.available === true
      ? `<span class="badge badge--active">Available</span>`
      : item.available === false
        ? `<span class="badge badge--inactive">Taken</span>`
        : `<span class="badge badge--inactive">Unknown</span>`;

    return `
      <li class="watch-item">
        <span class="watch-item-name">${item.name}</span>
        <span class="watch-item-actions">
          ${badge}
          <button class="watch-item-remove" data-name="${item.name}" type="button" aria-label="Remove ${item.name} from watchlist">Remove</button>
        </span>
      </li>
    `;
  }).join("");

  items.filter((i) => i.available === true).forEach((i) => {
    const key = `stacksfolio-notified-${i.name}`;
    if (!sessionStorage.getItem(key) && "Notification" in window) {
      sessionStorage.setItem(key, "1");
      if (Notification.permission === "granted") {
        new Notification("Stacksfolio watchlist", { body: `${i.name} is now available` });
      }
    }
  });
}

async function loadWatchlist() {
  if (!currentUser) {
    watchlistAuthgate.hidden = false;
    watchlistContent.hidden = true;
    return;
  }
  watchlistAuthgate.hidden = true;
  watchlistContent.hidden = false;

  try {
    const { watchlist } = await fetchJSON("/api/watchlist");
    renderWatchlist(watchlist);
  } catch (err) {
    watchList.innerHTML = `<li class="empty-note">Could not load watchlist: ${err.message}</li>`;
  }
}

watchlistForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = watchlistInput.value.trim();
  if (!name) {
    watchlistHint.textContent = "Enter a BNS name, e.g. satoshi.btc";
    return;
  }
  watchlistHint.textContent = "";
  try {
    await fetchJSON("/api/watchlist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    watchlistInput.value = "";
    loadWatchlist();
  } catch (err) {
    watchlistHint.textContent = err.message;
  }
});

watchList.addEventListener("click", async (e) => {
  const btn = e.target.closest(".watch-item-remove");
  if (!btn) return;
  const name = btn.dataset.name;
  btn.disabled = true;
  try {
    await fetchJSON(`/api/watchlist/${encodeURIComponent(name)}`, { method: "DELETE" });
    loadWatchlist();
  } catch {
    btn.disabled = false;
  }
});

// Requested once, globally -- covers both watchlist availability alerts
// and bounty win notifications, whichever fires first.
if ("Notification" in window && Notification.permission === "default") {
  Notification.requestPermission();
}

// ==========================================================================
// Favorites view (requires auth)
// ==========================================================================

const favoritesAuthgate = document.getElementById("favorites-authgate");
const favoritesContent = document.getElementById("favorites-content");
const favoritesForm = document.getElementById("favorites-form");
const favoritesAddressInput = document.getElementById("favorites-address-input");
const favoritesLabelInput = document.getElementById("favorites-label-input");
const favoritesHint = document.getElementById("favorites-hint");
const favoritesGrid = document.getElementById("favorites-grid");

function favoriteCardHTML(fav) {
  const label = fav.label || `${fav.address.slice(0, 6)}...${fav.address.slice(-4)}`;
  return `
    <article class="favorite-card" data-address="${fav.address}">
      <div class="favorite-card-top">
        <div>
          <span class="favorite-card-label">${label}</span>
          <span class="favorite-card-address">${fav.address}</span>
        </div>
        <button class="favorite-card-remove" data-address="${fav.address}" type="button" aria-label="Remove favorite">Remove</button>
      </div>
      <div class="favorite-card-stats" data-stats-for="${fav.address}">
        <span class="favorite-card-loading">Loading balance...</span>
      </div>
    </article>
  `;
}

async function hydrateFavoriteStats(address) {
  const el = document.querySelector(`.favorite-card-stats[data-stats-for="${address}"]`);
  if (!el) return;
  try {
    const data = await fetchJSON(`/api/portfolio/${address}`);
    const stackingBadge = data.stx.locked > 0
      ? `<span class="badge badge--active" style="font-size:11px; padding:2px 8px;">Stacking</span>`
      : "";
    el.innerHTML = `
      <span>STX<strong>${STX_FORMAT.format(data.stx.balance)}</strong></span>
      <span>sBTC<strong>${SBTC_FORMAT.format(data.sbtc.balance)}</strong></span>
      ${stackingBadge}
    `;
  } catch {
    el.innerHTML = `<span class="favorite-card-loading">Could not load balance</span>`;
  }
}

function renderFavorites(favorites) {
  if (!favorites || favorites.length === 0) {
    favoritesGrid.innerHTML = `<p class="empty-note">No favorites saved yet. Add a wallet above, or use "Save to favorites" on any dashboard.</p>`;
    return;
  }
  favoritesGrid.innerHTML = favorites.map(favoriteCardHTML).join("");
  favorites.forEach((fav) => hydrateFavoriteStats(fav.address));
}

async function loadFavorites() {
  if (!currentUser) {
    favoritesAuthgate.hidden = false;
    favoritesContent.hidden = true;
    return;
  }
  favoritesAuthgate.hidden = true;
  favoritesContent.hidden = false;

  try {
    const { favorites } = await fetchJSON("/api/favorites");
    renderFavorites(favorites);
  } catch (err) {
    favoritesGrid.innerHTML = `<p class="empty-note">Could not load favorites: ${err.message}</p>`;
  }
}

favoritesForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const query = favoritesAddressInput.value.trim();
  const label = favoritesLabelInput.value.trim();
  if (!query) {
    favoritesHint.textContent = "Enter a Stacks address or a BNS name.";
    return;
  }
  favoritesHint.textContent = "";

  try {
    const { address } = await fetchJSON(`/api/lookup/${encodeURIComponent(query)}`);
    await fetchJSON("/api/favorites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ address, label: label || null }),
    });
    favoritesAddressInput.value = "";
    favoritesLabelInput.value = "";
    loadFavorites();
  } catch (err) {
    favoritesHint.textContent = err.message;
  }
});

favoritesGrid.addEventListener("click", async (e) => {
  const removeBtn = e.target.closest(".favorite-card-remove");
  if (removeBtn) {
    e.stopPropagation();
    removeBtn.disabled = true;
    try {
      await fetchJSON(`/api/favorites/${encodeURIComponent(removeBtn.dataset.address)}`, { method: "DELETE" });
      loadFavorites();
    } catch {
      removeBtn.disabled = false;
    }
    return;
  }

  const card = e.target.closest(".favorite-card");
  if (card) {
    runLookup(card.dataset.address);
  }
});

// ==========================================================================
// Bounties browse view
// ==========================================================================

const BOUNTY_REWARD_FORMAT = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

let bountyStatusFilter = "open";
let bountySelectedCategories = new Set();

function renderCategoryChips(containerEl, categories, selectedSet, onChange) {
  if (!categories || categories.length === 0) {
    containerEl.innerHTML = `<p class="empty-note" style="margin:0;">No categories synced yet.</p>`;
    return;
  }
  containerEl.innerHTML = categories.map((cat) => `
    <label class="bounty-category-chip ${selectedSet.has(cat) ? "is-checked" : ""}" data-category="${cat}">
      <input type="checkbox" value="${cat}" ${selectedSet.has(cat) ? "checked" : ""} />
      ${cat}
    </label>
  `).join("");

  containerEl.querySelectorAll(".bounty-category-chip").forEach((chip) => {
    chip.addEventListener("click", (e) => {
      // Let the native checkbox toggle happen, then sync our set + styling.
      requestAnimationFrame(() => {
        const input = chip.querySelector("input");
        const cat = chip.dataset.category;
        if (input.checked) selectedSet.add(cat); else selectedSet.delete(cat);
        chip.classList.toggle("is-checked", input.checked);
        onChange();
      });
    });
  });
}

function bountyStatusLabel(b) {
  if (b.bountyCompleted) return "Completed";
  return "Open";
}

function renderBountyBrowseList(data) {
  const container = document.getElementById("bounty-browse-list");
  const note = document.getElementById("bounties-personalize-note");
  note.hidden = data.personalized;

  if (!data.apiConfigured) {
    container.innerHTML = `<p class="empty-note">Bounties integration isn't configured on this server yet (needs a Zero Authority API key).</p>`;
    return;
  }
  if (!data.bounties || data.bounties.length === 0) {
    container.innerHTML = `<p class="empty-note">No bounties match these filters yet.</p>`;
    return;
  }

  container.innerHTML = data.bounties.map((b) => {
    const recommended = data.personalized && b.recommendedScore > 0;
    const reward = b.totalPayment != null ? BOUNTY_REWARD_FORMAT.format(b.totalPayment) : "-";
    return `
      <a class="bounty-browse-card" href="https://zeroauthoritydao.com/bounty/${encodeURIComponent(b.id)}" target="_blank" rel="noopener noreferrer">
        <div class="bounty-browse-main">
          <span class="bounty-browse-name">${b.name || b.id}</span>
          <div class="bounty-browse-meta">
            ${b.category ? `<span class="bounty-browse-category">${b.category}</span>` : ""}
            <span>${bountyStatusLabel(b)}</span>
            ${recommended ? `<span class="bounty-browse-recommended">Recommended for you</span>` : ""}
          </div>
        </div>
        <div class="bounty-browse-reward">${reward}<small>reward</small></div>
      </a>
    `;
  }).join("");
}

async function loadBountyBrowse() {
  const categoriesContainer = document.getElementById("bounty-category-filters");

  try {
    const { categories } = await fetchJSON("/api/bounties/categories");
    renderCategoryChips(categoriesContainer, categories, bountySelectedCategories, fetchBountyBrowseList);
  } catch {
    categoriesContainer.innerHTML = "";
  }

  await fetchBountyBrowseList();
}

async function fetchBountyBrowseList() {
  const container = document.getElementById("bounty-browse-list");
  container.innerHTML = `<div class="skeleton-block skeleton-block--lg"></div><div class="skeleton-block"></div>`;

  const params = new URLSearchParams({ status: bountyStatusFilter });
  if (bountySelectedCategories.size > 0) {
    params.set("categories", [...bountySelectedCategories].join(","));
  }

  try {
    const data = await fetchJSON(`/api/bounties/browse?${params.toString()}`);
    renderBountyBrowseList(data);
  } catch (err) {
    container.innerHTML = `<p class="empty-note">Could not load bounties: ${err.message}</p>`;
  }
}

document.querySelectorAll(".bounty-filter-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    bountyStatusFilter = btn.dataset.status;
    document.querySelectorAll(".bounty-filter-btn").forEach((b) => b.classList.toggle("is-active", b === btn));
    fetchBountyBrowseList();
  });
});

// --- Bounty preferences (Settings) ---------------------------------------

let settingsSelectedCategories = new Set();

async function loadSettingsBountyPrefs() {
  const section = document.getElementById("settings-bounty-prefs");
  if (!currentUser) {
    section.hidden = true;
    return;
  }
  section.hidden = false;

  const container = document.getElementById("settings-category-checkboxes");
  try {
    const [{ categories: allCategories }, { categories: preferred }] = await Promise.all([
      fetchJSON("/api/bounties/categories"),
      fetchJSON("/api/bounties/preferences"),
    ]);
    settingsSelectedCategories = new Set(preferred);
    renderCategoryChips(container, allCategories, settingsSelectedCategories, () => {});
  } catch (err) {
    container.innerHTML = `<p class="empty-note">Could not load categories: ${err.message}</p>`;
  }
}

document.getElementById("save-bounty-prefs-btn").addEventListener("click", async () => {
  const hint = document.getElementById("bounty-prefs-hint");
  hint.textContent = "";
  try {
    await fetchJSON("/api/bounties/preferences", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ categories: [...settingsSelectedCategories] }),
    });
    hint.style.color = "var(--success)";
    hint.textContent = "Saved.";
  } catch (err) {
    hint.style.color = "var(--danger)";
    hint.textContent = err.message || "Could not save preferences";
  }
});

// ==========================================================================
// Compare wallets view
// ==========================================================================

const MAX_COMPARE_WALLETS = 6;
const compareForm = document.getElementById("compare-form");
const compareInputList = document.getElementById("compare-input-list");
const compareAddBtn = document.getElementById("compare-add-input");
const compareHint = document.getElementById("compare-hint");
const compareResults = document.getElementById("compare-results");

function countCompareInputs() {
  return compareInputList.querySelectorAll(".compare-input").length;
}

compareAddBtn.addEventListener("click", () => {
  if (countCompareInputs() >= MAX_COMPARE_WALLETS) {
    compareHint.textContent = `You can compare up to ${MAX_COMPARE_WALLETS} wallets at once.`;
    return;
  }
  compareHint.textContent = "";
  const row = document.createElement("div");
  row.className = "compare-input-row";
  row.innerHTML = `
    <input type="text" class="compare-input" placeholder="SP2J6ZY... or muneeb.btc" spellcheck="false" />
    <button type="button" class="compare-input-remove" aria-label="Remove this input">&times;</button>
  `;
  row.querySelector(".compare-input-remove").addEventListener("click", () => row.remove());
  compareInputList.appendChild(row);
});

async function fetchWalletCompareData(query) {
  try {
    const { address, name } = await fetchJSON(`/api/lookup/${encodeURIComponent(query)}`);
    const label = name || `${address.slice(0, 6)}...${address.slice(-4)}`;

    const [portfolio, stacking, bns, bounties] = await Promise.allSettled([
      fetchJSON(`/api/portfolio/${address}`),
      fetchJSON(`/api/stacking/${address}`),
      fetchJSON(`/api/bns/${address}`),
      fetchJSON(`/api/bounties/stats/${address}`),
    ]);

    return {
      ok: true,
      address,
      label,
      portfolio: portfolio.status === "fulfilled" ? portfolio.value : null,
      stacking: stacking.status === "fulfilled" ? stacking.value : null,
      bns: bns.status === "fulfilled" ? bns.value : null,
      bounties: bounties.status === "fulfilled" ? bounties.value : null,
    };
  } catch (err) {
    return { ok: false, query, error: err.message || "Could not resolve this wallet" };
  }
}

function compareCell(wallet, renderFn) {
  if (!wallet.ok) return `<td>-</td>`;
  try {
    return `<td>${renderFn(wallet)}</td>`;
  } catch {
    return `<td>-</td>`;
  }
}

function renderCompareTable(wallets) {
  const valid = wallets.filter((w) => w.ok);
  if (valid.length === 0) {
    compareResults.innerHTML = `<p class="empty-note">None of these addresses could be resolved.</p>`;
    return;
  }

  const headerCells = wallets.map((w) => `
    <th>
      <div class="compare-col-header">
        <span>${w.ok ? w.label : "Not found"}</span>
        ${w.ok ? `<span class="compare-col-address">${w.address}</span>` : `<span class="compare-col-address">${w.query}</span>`}
      </div>
    </th>
  `).join("");

  const rows = [
    ["STX balance", (w) => STX_FORMAT.format(w.portfolio?.stx?.balance ?? 0)],
    ["Locked (stacking)", (w) => w.portfolio?.stx?.locked ? STX_FORMAT.format(w.portfolio.stx.locked) : "-"],
    ["sBTC balance", (w) => SBTC_FORMAT.format(w.portfolio?.sbtc?.balance ?? 0)],
    ["NFTs held", (w) => w.portfolio?.nftCount ?? 0],
    ["Stacking status", (w) => (w.stacking?.isStacking ? "Active" : "Not stacking")],
    ["Estimated unlock", (w) => w.stacking?.estimatedUnlockDate ? DATE_FORMAT.format(new Date(w.stacking.estimatedUnlockDate)) : "-"],
    ["BNS names", (w) => (w.bns?.names?.length ?? 0)],
    ["Bounty wins", (w) => w.bounties?.winsCount ?? 0],
    ["Bounty submissions", (w) => w.bounties?.submissionsCount ?? 0],
  ];

  const bodyRows = rows.map(([label, fn]) => `
    <tr>
      <th>${label}</th>
      ${wallets.map((w) => compareCell(w, fn)).join("")}
    </tr>
  `).join("");

  compareResults.innerHTML = `
    <table class="compare-table">
      <thead><tr><th></th>${headerCells}</tr></thead>
      <tbody>${bodyRows}</tbody>
    </table>
  `;
}

compareForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const queries = [...compareInputList.querySelectorAll(".compare-input")]
    .map((input) => input.value.trim())
    .filter(Boolean);

  const uniqueQueries = [...new Set(queries)];

  if (uniqueQueries.length < 2) {
    compareHint.textContent = "Enter at least two wallets or BNS names to compare.";
    return;
  }
  compareHint.textContent = "";
  compareResults.innerHTML = `<div class="skeleton-block skeleton-block--lg"></div><div class="skeleton-block"></div>`;

  const wallets = await Promise.all(uniqueQueries.map(fetchWalletCompareData));
  renderCompareTable(wallets);
});

// ==========================================================================
// Profile view
// ==========================================================================

let profileLoadedFor = null;

function renderProfileView() {
  const gate = document.getElementById("profile-authgate");
  const content = document.getElementById("profile-content");
  if (currentUser) {
    gate.hidden = true;
    content.hidden = false;
    document.getElementById("profile-address").textContent = currentUser.address;
    if (profileLoadedFor !== currentUser.address) {
      profileLoadedFor = currentUser.address;
      loadProfileDashboard(currentUser.address);
    }
  } else {
    gate.hidden = false;
    content.hidden = true;
    profileLoadedFor = null;
  }
}

async function loadProfileDashboard(address) {
  setCardState("profile-card-portfolio", "loading", skeletonHTML());
  setCardState("profile-card-stacking", "loading", skeletonHTML());
  setCardState("profile-card-bns", "loading", `<div class="skeleton-block skeleton-block--lg"></div>`);
  setCardState("profile-card-sbtc", "loading", `<div class="skeleton-block skeleton-block--lg"></div>`);
  setCardState("profile-card-bounties", "loading", `<div class="skeleton-block skeleton-block--lg"></div><div class="skeleton-block"></div>`);

  const jobs = [
    fetchJSON(`/api/portfolio/${address}`)
      .then((data) => renderPortfolio(data, { cardId: "profile-card-portfolio", updateCalc: false, updatePanel: false }))
      .catch((e) => setCardState("profile-card-portfolio", "error", `<p class="empty-note">Could not load portfolio: ${e.message}</p>`)),
    fetchJSON(`/api/stacking/${address}`)
      .then((data) => renderStacking(data, "profile-card-stacking"))
      .catch((e) => setCardState("profile-card-stacking", "error", `<p class="empty-note">Could not load stacking status: ${e.message}</p>`)),
    fetchJSON(`/api/bns/${address}`)
      .then((data) => renderBns(data, "profile-card-bns"))
      .catch((e) => setCardState("profile-card-bns", "error", `<p class="empty-note">Could not load BNS names: ${e.message}</p>`)),
    fetchJSON(`/api/sbtc/status`)
      .then((data) => renderSbtc(data, "profile-card-sbtc"))
      .catch((e) => setCardState("profile-card-sbtc", "error", `<p class="empty-note">Could not load sBTC status: ${e.message}</p>`)),
    profileHistory.load(address).catch(() => {}),
    fetchJSON(`/api/bounties/stats/${address}`)
      .then(renderBounties)
      .catch((e) => setCardState("profile-card-bounties", "error", `<p class="empty-note">Could not load bounties: ${e.message}</p>`)),
  ];

  await Promise.allSettled(jobs);
}

function renderBounties(data) {
  const hasData = (data.wins?.length || 0) > 0 || (data.submissions?.length || 0) > 0;

  if (!hasData && !data.apiConfigured) {
    setCardState("profile-card-bounties", "ready", `
      <p class="empty-note">Bounties integration isn't configured on this server yet (needs a Zero Authority API key). Once it is, your wins and completed bounties will show up here automatically.</p>
    `);
    return;
  }

  if (!hasData && !data.lastSyncAt) {
    setCardState("profile-card-bounties", "ready", `
      <p class="empty-note">Bounty data hasn't synced yet. Check back in a few minutes, or ask an admin to trigger a sync.</p>
    `);
    return;
  }

  const winsList = data.wins.slice(0, 5).map((w) => `
    <li>
      <a class="bounty-item" href="https://zeroauthoritydao.com/bounty/${encodeURIComponent(w.id)}" target="_blank" rel="noopener noreferrer">
        <span class="bounty-item-name">${w.name || w.id}</span>
        <span class="bounty-item-meta">
          <span class="badge badge--active" style="font-size:11px; padding:2px 8px;">Won</span>
          ${w.totalPayment ? `<span class="bounty-item-reward">${w.totalPayment}</span>` : ""}
        </span>
      </a>
    </li>
  `).join("");

  const otherSubmissions = data.submissions.filter((s) => !s.won).slice(0, 5).map((s) => `
    <li>
      <a class="bounty-item" href="https://zeroauthoritydao.com/bounty/${encodeURIComponent(s.id)}" target="_blank" rel="noopener noreferrer">
        <span class="bounty-item-name">${s.name || s.id}</span>
        <span class="bounty-item-meta">
          <span class="badge ${s.bountyCompleted ? "badge--inactive" : "badge--active"}" style="font-size:11px; padding:2px 8px;">${s.bountyCompleted ? "Completed" : "Open"}</span>
        </span>
      </a>
    </li>
  `).join("");

  setCardState("profile-card-bounties", "ready", `
    <div class="bounty-stats-grid">
      <div class="bounty-stat"><span class="bounty-stat-value">${data.winsCount}</span><span class="bounty-stat-label">Wins</span></div>
      <div class="bounty-stat"><span class="bounty-stat-value">${data.completedCount}</span><span class="bounty-stat-label">Completed</span></div>
      <div class="bounty-stat"><span class="bounty-stat-value">${data.submissionsCount}</span><span class="bounty-stat-label">Submissions</span></div>
    </div>
    ${winsList ? `<p class="bounty-section-label">Wins</p><ul class="bounty-list">${winsList}</ul>` : ""}
    ${otherSubmissions ? `<p class="bounty-section-label">Other submissions</p><ul class="bounty-list">${otherSubmissions}</ul>` : ""}
    ${!winsList && !otherSubmissions ? `<p class="empty-note">No bounty activity found yet for this address.</p>` : ""}
  `);
}

// ==========================================================================
// Settings view
// ==========================================================================

function renderSettingsView() {
  const signedOut = document.getElementById("settings-signed-out");
  const signedIn = document.getElementById("settings-signed-in");
  if (currentUser) {
    signedOut.hidden = true;
    signedIn.hidden = false;
    document.getElementById("settings-address").textContent = currentUser.address;
  } else {
    signedOut.hidden = false;
    signedIn.hidden = true;
  }
  loadSettingsBountyPrefs();
}

document.getElementById("settings-disconnect-btn").addEventListener("click", handleDisconnect);

// ==========================================================================
// Boot
// ==========================================================================

renderRoute();
renderConnectZone();
restoreSession();

if (initialQuery) {
  searchInput.value = initialQuery;
  runLookup(initialQuery);
}
