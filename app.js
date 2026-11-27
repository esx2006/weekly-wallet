// ==========================================
// 1. ????? ???????? ??????? IndexedDB
// ==========================================
const DB_NAME = 'WeeklyWalletDB';
const DB_VERSION = 1;
const STORE_NAME = 'wallet_state';

function openDatabase() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = (event) => {
            const db = event.target.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME, { keyPath: 'id' });
            }
        };
        request.onsuccess = (event) => resolve(event.target.result);
        request.onerror = (event) => reject(event.target.error);
    });
}

async function saveStateToDB(state) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
        const tx = db.transaction([STORE_NAME], 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.put({ id: 'current_user_data', ...state });
        req.onsuccess = () => resolve(true);
        req.onerror = (e) => reject(e.target.error);
    });
}

async function loadStateFromDB() {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
        const tx = db.transaction([STORE_NAME], 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get('current_user_data');
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = (e) => reject(e.target.error);
    });
}

// ==========================================
// 2. ????? Service Worker ????? ???????
// ==========================================
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(console.error);
    });
}

// ==========================================
// 3. ???????? ?????????? ????? ???????
// ==========================================
let appState = {
    currency: '?.?',
    darkMode: false,
    weeklyIncome: 0,
    weekStartDate: new Date().toISOString(),
    expenses: [],
    quickTags: [
        { name: '????', price: 15000 },
        { name: '???????', price: 10000 },
        { name: '???', price: 8000 },
        { name: '????', price: 45000 }
    ],
    totalSavings: 0,
    totalInvestment: 0,
    history: []
};

function formatMoney(num) {
    const val = Number(num) || 0;
    return `${val.toLocaleString('en-US')} ${appState.currency}`;
}

function getTodayDateStr() {
    return new Date().toISOString().split('T')[0];
}

function renderUI() {
    document.body.classList.toggle('dark', appState.darkMode);
    document.getElementById('themeToggle').textContent = appState.darkMode ? '??' : '??';
    document.getElementById('currencySelect').value = appState.currency;

    const totalSpent = appState.expenses.reduce((sum, item) => sum + Number(item.price), 0);
    const remaining = appState.weeklyIncome - totalSpent;
    const savePct = appState.weeklyIncome > 0
        ? Math.max(0, Math.round((remaining / appState.weeklyIncome) * 100))
        : 0;

    document.getElementById('remainingBalance').textContent = formatMoney(remaining);
    document.getElementById('displayIncome').textContent = formatMoney(appState.weeklyIncome);
    document.getElementById('displaySpent').textContent = formatMoney(totalSpent);
    document.getElementById('savingRateBadge').textContent = `???????: ${savePct}%`;
    document.getElementById('budgetProgressBar').style.width = `${Math.min(100, savePct)}%`;

    document.getElementById('surplusPreview').textContent = formatMoney(Math.max(0, remaining));
    document.getElementById('totalSavingsDisplay').textContent = formatMoney(appState.totalSavings);
    document.getElementById('totalInvestDisplay').textContent = formatMoney(appState.totalInvestment);

    // ????? ?????? ?????
    const todayStr = getTodayDateStr();
    const todaySpent = appState.expenses
        .filter((e) => e.date.startsWith(todayStr))
        .reduce((sum, e) => sum + Number(e.price), 0);

    const daysPassed = Math.min(6, Math.floor((Date.now() - new Date(appState.weekStartDate)) / 86400000));
    const daysLeft = Math.max(1, 7 - daysPassed);
    const dailyAllowance = Math.max(0, Math.round((remaining + todaySpent) / daysLeft));

    document.getElementById('dailyAllowance').textContent = formatMoney(dailyAllowance);
    document.getElementById('todaySpentLabel').textContent = formatMoney(todaySpent);

    const banner = document.getElementById('dailyCapBanner');
    const hint = document.getElementById('dailyCapHint');
    if (dailyAllowance > 0 && todaySpent > dailyAllowance) {
        banner.className = 'smart-banner over';
        hint.textContent = '?????: ?????? ??? ?????? ?? ????? ??? ???? ????????';
    } else if (dailyAllowance > 0 && todaySpent >= dailyAllowance * 0.8) {
        banner.className = 'smart-banner warn';
        hint.textContent = '?????? ?? ???? ?????? ???????';
    } else {
        banner.className = 'smart-banner ok';
        hint.textContent = '???? ????? ??? ????????? ???????';
    }

    // ????? ???????? ???????
    const tagsBox = document.getElementById('quickTagsContainer');
    tagsBox.innerHTML = '';
    appState.quickTags.forEach((tag, idx) => {
        const btn = document.createElement('button');
        btn.className = 'chip';
        btn.innerHTML = `? ${tag.name} • <strong>${Number(tag.price).toLocaleString('en-US')}</strong>`;
        btn.onclick = () => {
            document.getElementById('itemNameInput').value = tag.name;
            document.getElementById('itemPriceInput').value = tag.price;
        };
        btn.oncontextmenu = (e) => {
            e.preventDefault();
            appState.quickTags.splice(idx, 1);
            persistAndRender();
        };
        tagsBox.appendChild(btn);
    });

    // ????? ??????? ???????
    const listEl = document.getElementById('expensesList');
    document.getElementById('itemsCount').textContent = `${appState.expenses.length} ???`;
    if (appState.expenses.length === 0) {
        listEl.innerHTML = '<div class="empty-msg">?? ???? ??????? ????? ??? ??????? ??? ?</div>';
    } else {
        listEl.innerHTML = appState.expenses
            .slice()
            .reverse()
            .map((item) => `
        <div class="tx-item">
          <div class="tx-info">
            <div class="tx-icon">???</div>
            <div>
              <div class="tx-name">${item.name}</div>
              <div class="tx-date">${new Date(item.date).toLocaleDateString('ar-EG', { weekday: 'short', month: 'short', day: 'numeric' })}</div>
            </div>
          </div>
          <div class="tx-right">
            <span class="tx-amount">- ${formatMoney(item.price)}</span>
            <button class="del-btn" onclick="deleteExpense('${item.id}')">?</button>
          </div>
        </div>
      `)
            .join('');
    }

    // ????? ????????
    const ratingText = savePct >= 30 ? '???????: ?????? ??' : savePct >= 15 ? '???????: ????? ??' : '???????: ????? ?????? ?';
    document.getElementById('shareRating').textContent = ratingText;
    document.getElementById('shareSummaryText').textContent = `???? ??????? ???????: ${savePct}% | ??? ????????? ???????: ${appState.expenses.length}`;

    // ???????
    const histEl = document.getElementById('historyList');
    if (appState.history.length === 0) {
        histEl.innerHTML = '<div class="empty-msg">?? ??? ????? ?? ????? ???.</div>';
    } else {
        histEl.innerHTML = appState.history
            .slice()
            .reverse()
            .map((h) => `
        <div class="tx-item">
          <div>
            <div class="tx-name">????? ${new Date(h.closedAt).toLocaleDateString('ar-EG')}</div>
            <div class="tx-date">?????: ${h.income.toLocaleString()} | ???????: ${h.spent.toLocaleString()} ${h.note ? '• ' + h.note : ''}</div>
          </div>
          <strong style="color:var(--success);">+ ${h.surplus.toLocaleString()} ${h.currency}</strong>
        </div>
      `)
            .join('');
    }
}

async function persistAndRender() {
    await saveStateToDB(appState);
    renderUI();
}

window.deleteExpense = function (id) {
    appState.expenses = appState.expenses.filter((e) => e.id !== id);
    persistAndRender();
};

// ==========================================
// 4. ??? ???????
// ==========================================
document.addEventListener('DOMContentLoaded', async () => {
    const saved = await loadStateFromDB();
    if (saved) {
        delete saved.id;
        appState = { ...appState, ...saved };
    }
    renderUI();

    document.getElementById('themeToggle').onclick = () => {
        appState.darkMode = !appState.darkMode;
        persistAndRender();
    };

    document.getElementById('currencySelect').onchange = (e) => {
        appState.currency = e.target.value;
        persistAndRender();
    };

    document.getElementById('saveIncomeBtn').onclick = () => {
        const val = parseFloat(document.getElementById('incomeInput').value);
        if (!isNaN(val) && val >= 0) {
            appState.weeklyIncome = val;
            document.getElementById('incomeInput').value = '';
            persistAndRender();
        }
    };

    document.getElementById('addExpenseBtn').onclick = () => {
        const name = document.getElementById('itemNameInput').value.trim();
        const price = parseFloat(document.getElementById('itemPriceInput').value);
        if (!name || isNaN(price) || price <= 0) return;

        appState.expenses.push({
            id: Date.now().toString(),
            name,
            price,
            date: new Date().toISOString()
        });
        document.getElementById('itemNameInput').value = '';
        document.getElementById('itemPriceInput').value = '';
        persistAndRender();
    };

    document.getElementById('addQuickTagBtn').onclick = () => {
        const name = document.getElementById('itemNameInput').value.trim();
        const price = parseFloat(document.getElementById('itemPriceInput').value);
        if (!name || isNaN(price) || price <= 0) return;

        appState.quickTags.push({ name, price });
        persistAndRender();
    };

    document.getElementById('closeWeekBtn').onclick = () => {
        const totalSpent = appState.expenses.reduce((sum, item) => sum + Number(item.price), 0);
        const surplus = Math.max(0, appState.weeklyIncome - totalSpent);
        const investPct = Math.min(100, Math.max(0, parseFloat(document.getElementById('investRatioInput').value) || 0));
        const note = document.getElementById('vaultNoteInput').value.trim();

        const toInvest = Math.round(surplus * (investPct / 100));
        const toSave = surplus - toInvest;

        appState.totalInvestment += toInvest;
        appState.totalSavings += toSave;
        appState.history.push({
            closedAt: new Date().toISOString(),
            income: appState.weeklyIncome,
            spent: totalSpent,
            surplus,
            currency: appState.currency,
            note
        });

        appState.weeklyIncome = 0;
        appState.expenses = [];
        appState.weekStartDate = new Date().toISOString();
        document.getElementById('vaultNoteInput').value = '';
        persistAndRender();
    };

    document.querySelectorAll('.nav-tab').forEach((btn) => {
        btn.onclick = () => {
            document.querySelectorAll('.nav-tab').forEach((b) => b.classList.remove('active'));
            document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
            btn.classList.add('active');
            document.getElementById(btn.dataset.tab).classList.add('active');
        };
    });

    document.getElementById('copyShareBtn').onclick = async () => {
        const rating = document.getElementById('shareRating').textContent;
        const summary = document.getElementById('shareSummaryText').textContent;
        const text = `?? ?????? ?????????\n${rating}\n${summary}`;
        await navigator.clipboard.writeText(text);
        alert('?? ??? ???? ???????! ????? ???? ??????? ???????? ????.');
    };

    document.getElementById('exportJsonBtn').onclick = () => {
        const blob = new Blob([JSON.stringify(appState, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `weekly-wallet-backup-${getTodayDateStr()}.json`;
        a.click();
        URL.revokeObjectURL(url);
    };

    document.getElementById('importJsonBtn').onclick = () => {
        document.getElementById('importFileInput').click();
    };

    document.getElementById('importFileInput').onchange = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
            try {
                const imported = JSON.parse(ev.target.result);
                appState = { ...appState, ...imported };
                persistAndRender();
            } catch {
                alert('??? ?????? ?????????? ??? ????.');
            }
        };
        reader.readAsText(file);
    };
});
// ????? ???? ????????? (Service Worker)
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(console.error);
    });
}

(function () {
    "use strict";

    const STORAGE_KEY = "mahfazati_weekly_offline_v3";
    const ALLOWED_CURRENCIES = ["?.?", "?", "$"];

    const CATEGORIES = {
        food: { label: "????", icon: "??" },
        transport: { label: "???????", icon: "??" },
        shopping: { label: "????", icon: "??" },
        bills: { label: "??????", icon: "??" },
        fun: { label: "?????", icon: "??" },
        other: { label: "????", icon: "??" }
    };

    const DEFAULT_QUICK_TAGS = {
        "?.?": [
            { id: "t1", name: "????", price: 15000, cat: "food" },
            { id: "t2", name: "???", price: 10000, cat: "food" },
            { id: "t3", name: "???????", price: 15000, cat: "transport" },
            { id: "t4", name: "????", price: 65000, cat: "food" }
        ],
        "?": [
            { id: "t1", name: "????", price: 60, cat: "food" },
            { id: "t2", name: "???", price: 20, cat: "food" },
            { id: "t3", name: "???????", price: 35, cat: "transport" },
            { id: "t4", name: "????", price: 180, cat: "food" }
        ],
        "$": [
            { id: "t1", name: "????", price: 3, cat: "food" },
            { id: "t2", name: "???", price: 2, cat: "food" },
            { id: "t3", name: "???????", price: 4, cat: "transport" },
            { id: "t4", name: "????", price: 12, cat: "food" }
        ]
    };

    const defaultState = {
        weeklyIncome: 1500000,
        currency: "?.?",
        weekStartDate: new Date().toISOString(),
        customRemainingDays: null,
        purchases: [],
        quickTags: DEFAULT_QUICK_TAGS["?.?"],
        savingsTotal: 0,
        investTotal: 0,
        goals: [
            { id: "g1", title: "????? ?????", target: 3000000 }
        ],
        archives: [],
        darkMode: false
    };

    let state = loadState();
    let selectedCategory = "food";
    let lastDeletedItem = null;
    let toastTimer = null;

    function loadState() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return JSON.parse(JSON.stringify(defaultState));
            const parsed = JSON.parse(raw);
            const merged = { ...JSON.parse(JSON.stringify(defaultState)), ...parsed };
            if (!ALLOWED_CURRENCIES.includes(merged.currency)) {
                merged.currency = "?.?";
            }
            if (!Array.isArray(merged.quickTags)) {
                merged.quickTags = DEFAULT_QUICK_TAGS[merged.currency];
            }
            return merged;
        } catch (e) {
            return JSON.parse(JSON.stringify(defaultState));
        }
    }

    function saveState() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        } catch (e) {
            showToast("?? ???? ????? ?? ????? ???????");
        }
    }

    function formatNum(num) {
        const val = Number(num) || 0;
        const absVal = Math.abs(val);
        if (Number.isInteger(val) || absVal >= 100) {
            return Math.round(val).toLocaleString("en-US");
        }
        return val.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 2 });
    }

    function isSameDay(isoA, isoB) {
        const a = new Date(isoA);
        const b = new Date(isoB);
        return a.getFullYear() === b.getFullYear() &&
            a.getMonth() === b.getMonth() &&
            a.getDate() === b.getDate();
    }

    function getMetrics() {
        const nowIso = new Date().toISOString();
        const totalSpent = state.purchases.reduce((sum, item) => sum + Number(item.price), 0);
        const todaySpent = state.purchases
            .filter(item => isSameDay(item.createdAt, nowIso))
            .reduce((sum, item) => sum + Number(item.price), 0);

        const remaining = state.weeklyIncome - totalSpent;
        const spentPct = state.weeklyIncome > 0
            ? Math.min(100, Math.round((totalSpent / state.weeklyIncome) * 100))
            : (totalSpent > 0 ? 100 : 0);
        const savingsRate = state.weeklyIncome > 0
            ? Math.max(0, Math.round((remaining / state.weeklyIncome) * 100))
            : 0;

        let remainingDays = 7;
        if (state.customRemainingDays && state.customRemainingDays >= 1) {
            remainingDays = Number(state.customRemainingDays);
        } else {
            const startMs = new Date(state.weekStartDate).getTime();
            const elapsedDays = Math.floor(Math.max(0, Date.now() - startMs) / 86400000);
            remainingDays = Math.max(1, 7 - (elapsedDays % 7));
        }

        const remainingBeforeToday = remaining + todaySpent;
        const allowedTodayLimit = remainingBeforeToday > 0 ? remainingBeforeToday / remainingDays : 0;
        const dailyAllowance = remaining > 0 ? remaining / remainingDays : 0;

        return {
            totalSpent,
            todaySpent,
            remaining,
            spentPct,
            savingsRate,
            remainingDays,
            allowedTodayLimit,
            dailyAllowance
        };
    }

    function showToast(message, allowUndo = false) {
        const toast = document.getElementById("toast");
        const toastText = document.getElementById("toastText");
        const undoBtn = document.getElementById("toastUndoBtn");

        toastText.textContent = message;
        undoBtn.style.display = allowUndo ? "inline-block" : "none";
        toast.classList.add("show");

        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            toast.classList.remove("show");
            lastDeletedItem = null;
        }, 3800);
    }

    function applyTheme() {
        const isDark = Boolean(state.darkMode);
        document.documentElement.classList.toggle("dark", isDark);
        document.body.classList.toggle("dark", isDark);
        document.getElementById("themeToggleBtn").textContent = isDark ? "??" : "??";
    }

    function renderAll() {
        applyTheme();
        const m = getMetrics();

        document.getElementById("headerCurrencySelect").value = state.currency;
        document.getElementById("currencyLabel").textContent = state.currency;
        document.querySelectorAll(".curr-inline").forEach(el => {
            el.textContent = state.currency;
        });

        const remDisplay = document.getElementById("remainingDisplay");
        document.getElementById("remainingValue").textContent = formatNum(m.remaining);

        remDisplay.classList.remove("status-warning", "status-danger");
        const progressFill = document.getElementById("spentProgressBar");
        progressFill.classList.remove("warn", "danger");

        if (m.remaining < 0) {
            remDisplay.classList.add("status-danger");
            progressFill.classList.add("danger");
        } else if (state.weeklyIncome > 0 && m.remaining <= state.weeklyIncome * 0.25) {
            remDisplay.classList.add("status-warning");
            progressFill.classList.add("warn");
        }

        progressFill.style.width = `${m.spentPct}%`;
        document.getElementById("spentPercentText").textContent = `????????: ${m.spentPct}%`;
        document.getElementById("savingsRateText").textContent = `???? ???????: ${m.savingsRate}%`;

        document.getElementById("weeklyIncomeStat").textContent = `${formatNum(state.weeklyIncome)} ${state.currency}`;
        document.getElementById("todaySpentStat").textContent = `${formatNum(m.todaySpent)} ${state.currency}`;
        document.getElementById("totalSpentStat").textContent = `${formatNum(m.totalSpent)} ${state.currency}`;
        document.getElementById("itemsCountBadge").textContent = state.purchases.length;

        document.getElementById("remainingDaysLabel").textContent = `(${m.remainingDays} ${m.remainingDays === 1 ? "???" : "????"})`;
        document.getElementById("dailyAllowanceValue").textContent = m.remaining > 0
            ? `${formatNum(m.dailyAllowance)} ${state.currency}`
            : `0 ${state.currency}`;

        const alertBox = document.getElementById("smartDailyAlert");
        const alertText = document.getElementById("smartAlertText");
        alertBox.classList.remove("safe", "warn", "danger");

        if (m.remaining < 0) {
            alertBox.classList.add("danger");
            alertText.textContent = `?? ?????: ?????? ???? ??? ??????? ?????? ${formatNum(Math.abs(m.remaining))} ${state.currency}!`;
        } else if (m.todaySpent > m.allowedTodayLimit && m.allowedTodayLimit > 0) {
            alertBox.classList.add("warn");
            alertText.textContent = `?? ?????? ??? ????? (${formatNum(m.allowedTodayLimit)} ${state.currency})! ?? ????? ????? ????? ?????? ??? ${formatNum(m.dailyAllowance)} ${state.currency}/???.`;
        } else {
            alertBox.classList.add("safe");
            alertText.textContent = `? ???? ????? ?????! ???? ${formatNum(m.todaySpent)} ?? ??? ${formatNum(m.allowedTodayLimit)} ${state.currency} ???????? ?????.`;
        }

        const startDate = new Date(state.weekStartDate);
        const dateStr = startDate.toLocaleDateString("ar-EG", { day: "numeric", month: "short" });
        document.getElementById("weekLabel").textContent = `?? ????? ??? ${dateStr}`;

        renderQuickChips();
        renderPurchases();
        renderVaultAndGoals();
        renderShareAndArchive();
    }

    function renderQuickChips() {
        const container = document.getElementById("quickChipsContainer");
        if (!state.quickTags || state.quickTags.length === 0) {
            container.innerHTML = `<span style="font-size:0.76rem; color:var(--text-muted);">???? "+ ????? ??????" ???? ??????? ??????? ????????.</span>`;
            return;
        }

        container.innerHTML = state.quickTags.map(tag => {
            const catInfo = CATEGORIES[tag.cat] || CATEGORIES.other;
            const priceHtml = tag.price > 0 ? `<span class="chip-price-badge">(${formatNum(tag.price)})</span>` : "";
            return `
        <div class="quick-chip-item">
          <button type="button" class="chip-trigger" data-id="${tag.id}">
            <span>${catInfo.icon}</span>
            <span>${escapeHtml(tag.name)}</span>
            ${priceHtml}
          </button>
          <button type="button" class="chip-del" data-del-id="${tag.id}" title="??? ????????">?</button>
        </div>
      `;
        }).join("");
    }

    function renderPurchases() {
        const listEl = document.getElementById("purchaseList");
        const query = document.getElementById("searchInput").value.trim().toLowerCase();
        const catFilter = document.getElementById("filterCategorySelect").value;

        const filtered = state.purchases.filter(item => {
            const matchesQuery = item.name.toLowerCase().includes(query);
            const matchesCat = catFilter === "all" || item.category === catFilter;
            return matchesQuery && matchesCat;
        });

        if (filtered.length === 0) {
            listEl.innerHTML = `
        <div class="empty-state">
          <div style="font-size:2rem; margin-bottom:4px;">???</div>
          <strong>?? ???? ??????? ?????</strong>
          <p style="font-size:0.8rem; margin-top:2px;">???? ???????? ?????? ?? ???? ??? ????? ????? ?? ??????.</p>
        </div>
      `;
            return;
        }

        listEl.innerHTML = filtered.map(item => {
            const cat = CATEGORIES[item.category] || CATEGORIES.other;
            const dt = new Date(item.createdAt);
            const timeStr = dt.toLocaleDateString("ar-EG", { weekday: "short", day: "numeric", month: "short" }) +
                " • " +
                dt.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });

            return `
        <div class="purchase-item">
          <div class="item-left">
            <div class="item-icon">${cat.icon}</div>
            <div class="item-info">
              <div class="item-name">${escapeHtml(item.name)}</div>
              <div class="item-meta">${cat.label} • ${timeStr}</div>
            </div>
          </div>
          <div class="item-right">
            <span class="item-price">-${formatNum(item.price)} ${state.currency}</span>
            <button type="button" class="delete-btn" data-id="${item.id}" title="??? ???????? ??????">???</button>
          </div>
        </div>
      `;
        }).join("");
    }

    function renderVaultAndGoals() {
        document.getElementById("totalSavingsDisplay").textContent = formatNum(state.savingsTotal);
        document.getElementById("totalInvestDisplay").textContent = formatNum(state.investTotal);

        const combined = state.savingsTotal + state.investTotal;
        document.getElementById("combinedVaultText").textContent = `${formatNum(combined)} ${state.currency}`;

        updateConverter();

        const goalsEl = document.getElementById("goalsListContainer");
        if (!state.goals || state.goals.length === 0) {
            goalsEl.innerHTML = `<p style="font-size:0.8rem; color:var(--text-muted); text-align:center;">??? ????? ?????? ?????? ???? ??? ???????.</p>`;
            return;
        }

        goalsEl.innerHTML = state.goals.map(g => {
            const pct = g.target > 0 ? Math.min(100, Math.round((combined / g.target) * 100)) : 0;
            return `
        <div class="goal-item">
          <div style="display:flex; justify-content:space-between; align-items:center; font-size:0.84rem; font-weight:800; margin-bottom:5px;">
            <span>?? ${escapeHtml(g.title)}</span>
            <div style="display:flex; align-items:center; gap:8px;">
              <span style="color:var(--primary);">${pct}% (${formatNum(g.target)} ${state.currency})</span>
              <button type="button" class="chip-del" data-goal-del="${g.id}" title="??? ?????">?</button>
            </div>
          </div>
          <div style="width:100%; height:8px; background:var(--border-color); border-radius:999px; overflow:hidden;">
            <div style="width:${pct}%; height:100%; background:var(--primary); border-radius:999px; transition:width 0.3s;"></div>
          </div>
        </div>
      `;
        }).join("");
    }

    function updateConverter() {
        const rate = parseFloat(document.getElementById("exchangeRateInput").value);
        const combined = state.savingsTotal + state.investTotal;
        const outEl = document.getElementById("convertedValueOutput");
        if (!rate || rate <= 0) {
            outEl.textContent = "???? ??? ????? ??????";
            return;
        }
        const result = combined / rate;
        outEl.textContent = `${result.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ????`;
    }

    function renderShareAndArchive() {
        const { remaining, savingsRate } = getMetrics();
        const hideAmounts = document.getElementById("privacyToggle").checked;

        document.getElementById("shareSavingsPct").textContent = `${savingsRate}%`;
        document.getElementById("shareItemsCount").textContent = `${state.purchases.length} ?????`;
        document.getElementById("shareWeeksCount").textContent = `${state.archives.length} ??????`;

        let grade = "????? ??";
        if (savingsRate < 10) grade = "????? ?????? ??";
        else if (savingsRate < 25) grade = "??? ???? ??";
        else if (savingsRate >= 40) grade = "?????? ??";
        document.getElementById("shareGrade").textContent = grade;

        if (hideAmounts) {
            document.getElementById("shareSubline").textContent = "????? ?? ??????? ?????? ???? ?????? ?????? ?????? ??????? ??????????.";
        } else {
            document.getElementById("shareSubline").textContent = `?????? ???????: ${formatNum(remaining)} ${state.currency} • ?????? ??????? ??????????: ${formatNum(state.savingsTotal + state.investTotal)} ${state.currency}`;
        }

        const archiveEl = document.getElementById("archiveList");
        if (!state.archives || state.archives.length === 0) {
            archiveEl.innerHTML = `<div class="empty-state" style="padding:14px;"><p style="font-size:0.8rem;">?? ???? ?????? ?????? ???. ??? ????? ?????? ?????? ???.</p></div>`;
            return;
        }

        archiveEl.innerHTML = state.archives.slice().reverse().map(arc => {
            const endDt = new Date(arc.closedAt).toLocaleDateString("ar-EG", { day: "numeric", month: "short", year: "numeric" });
            const noteHtml = arc.preserveNote ? `<div style="font-size:0.74rem; color:var(--accent-invest); margin-top:2px;">??? ${escapeHtml(arc.preserveNote)}</div>` : "";
            return `
        <div class="purchase-item">
          <div class="item-info">
            <div class="item-name">?? ????? ????? ?? ${endDt}</div>
            <div class="item-meta">?????: ${formatNum(arc.income)} ${arc.currency} • ????????: ${formatNum(arc.spent)} ${arc.currency}</div>
            ${noteHtml}
          </div>
          <div style="text-align:left;">
            <span style="display:block; font-weight:800; color:var(--primary); font-size:0.88rem;">+${formatNum(arc.surplus)} ${arc.currency}</span>
            <span style="font-size:0.7rem; color:var(--text-muted);">???? ???????</span>
          </div>
        </div>
      `;
        }).join("");
    }

    function escapeHtml(str) {
        const div = document.createElement("div");
        div.textContent = str;
        return div.innerHTML;
    }

    function openModal(id) {
        document.getElementById(id).classList.add("open");
    }
    function closeAllModals() {
        document.querySelectorAll(".modal-backdrop").forEach(m => m.classList.remove("open"));
    }
    document.querySelectorAll(".close-modal").forEach(btn => {
        btn.addEventListener("click", closeAllModals);
    });
    document.querySelectorAll(".modal-backdrop").forEach(backdrop => {
        backdrop.addEventListener("click", (e) => {
            if (e.target === backdrop) closeAllModals();
        });
    });

    document.getElementById("themeToggleBtn").addEventListener("click", () => {
        state.darkMode = !state.darkMode;
        saveState();
        applyTheme();
        showToast(state.darkMode ? "?? ?? ????? ????? ??????" : "?? ?? ????? ????? ???????");
    });

    document.getElementById("headerCurrencySelect").addEventListener("change", (e) => {
        state.currency = e.target.value;
        saveState();
        renderAll();
        showToast(`?? ?? ????? ?????? ??? (${state.currency})`);
    });

    document.getElementById("helpInstallBtn").addEventListener("click", () => openModal("installModal"));

    document.getElementById("openIncomeModalBtn").addEventListener("click", () => {
        document.getElementById("weeklyIncomeInput").value = state.weeklyIncome;
        document.getElementById("currencySelect").value = state.currency;
        openModal("incomeModal");
    });

    document.getElementById("incomeForm").addEventListener("submit", (e) => {
        e.preventDefault();
        const val = parseFloat(document.getElementById("weeklyIncomeInput").value);
        if (isNaN(val) || val < 0) return;
        state.weeklyIncome = val;
        state.currency = document.getElementById("currencySelect").value;
        saveState();
        renderAll();
        closeAllModals();
        showToast("? ?? ????? ??? ???????");
    });

    document.getElementById("adjustDaysBtn").addEventListener("click", () => {
        document.getElementById("customDaysInput").value = getMetrics().remainingDays;
        openModal("daysModal");
    });

    document.getElementById("daysForm").addEventListener("submit", (e) => {
        e.preventDefault();
        const days = parseInt(document.getElementById("customDaysInput").value, 10);
        if (isNaN(days) || days < 1) return;
        state.customRemainingDays = days;
        saveState();
        renderAll();
        closeAllModals();
        showToast(`?? ?? ??? ?????? ???????? ??? ${days}`);
    });

    document.getElementById("quickChipsContainer").addEventListener("click", (e) => {
        const delBtn = e.target.closest(".chip-del");
        if (delBtn) {
            const delId = delBtn.dataset.delId;
            state.quickTags = state.quickTags.filter(t => t.id !== delId);
            saveState();
            renderQuickChips();
            showToast("??? ?? ??? ????????");
            return;
        }

        const triggerBtn = e.target.closest(".chip-trigger");
        if (triggerBtn) {
            const tag = state.quickTags.find(t => t.id === triggerBtn.dataset.id);
            if (!tag) return;
            document.getElementById("itemNameInput").value = tag.name;
            document.getElementById("itemPriceInput").value = tag.price > 0 ? tag.price : "";
            selectedCategory = tag.cat || "food";
            document.querySelectorAll(".cat-btn").forEach(b => {
                b.classList.toggle("active", b.dataset.cat === selectedCategory);
            });
            document.getElementById("itemPriceInput").focus();
        }
    });

    document.getElementById("openQuickTagModalBtn").addEventListener("click", () => {
        document.getElementById("tagNameInput").value = "";
        document.getElementById("tagPriceInput").value = "";
        openModal("quickTagModal");
    });

    document.getElementById("quickTagForm").addEventListener("submit", (e) => {
        e.preventDefault();
        const name = document.getElementById("tagNameInput").value.trim();
        const price = parseFloat(document.getElementById("tagPriceInput").value) || 0;
        const cat = document.getElementById("tagCatSelect").value;
        if (!name) return;

        state.quickTags.push({
            id: "tag_" + Date.now().toString(36),
            name,
            price,
            cat
        });
        saveState();
        renderQuickChips();
        closeAllModals();
        showToast(`? ??? ????? ?????? "${name}"`);
    });

    document.getElementById("categorySelector").addEventListener("click", (e) => {
        const btn = e.target.closest(".cat-btn");
        if (!btn) return;
        document.querySelectorAll(".cat-btn").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        selectedCategory = btn.dataset.cat;
    });

    document.getElementById("purchaseForm").addEventListener("submit", (e) => {
        e.preventDefault();
        const nameInput = document.getElementById("itemNameInput");
        const priceInput = document.getElementById("itemPriceInput");

        const name = nameInput.value.trim();
        const price = parseFloat(priceInput.value);
        if (!name || isNaN(price) || price <= 0) {
            showToast("?? ???? ????? ??? ????? ???? ????");
            return;
        }

        state.purchases.unshift({
            id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
            name,
            price,
            category: selectedCategory,
            createdAt: new Date().toISOString()
        });

        saveState();
        renderAll();
        nameInput.value = "";
        priceInput.value = "";
        showToast(`? ?? ??? ${formatNum(price)} ${state.currency} (${name})`);
    });

    document.getElementById("purchaseList").addEventListener("click", (e) => {
        const btn = e.target.closest(".delete-btn");
        if (!btn) return;
        const idx = state.purchases.findIndex(item => item.id === btn.dataset.id);
        if (idx === -1) return;

        lastDeletedItem = { item: state.purchases[idx], index: idx };
        state.purchases.splice(idx, 1);
        saveState();
        renderAll();
        showToast("??? ?? ????? ???????? ??????", true);
    });

    document.getElementById("toastUndoBtn").addEventListener("click", () => {
        if (!lastDeletedItem) return;
        state.purchases.splice(lastDeletedItem.index, 0, lastDeletedItem.item);
        lastDeletedItem = null;
        saveState();
        renderAll();
        showToast("?? ?? ??????? ?? ?????");
    });

    document.getElementById("searchInput").addEventListener("input", renderPurchases);
    document.getElementById("filterCategorySelect").addEventListener("change", renderPurchases);

    function updateCloseWeekPreview() {
        const surplus = Math.max(0, getMetrics().remaining);
        const savePct = Number(document.getElementById("modalSplitSlider").value);
        const investPct = 100 - savePct;
        const saveAmt = (surplus * savePct) / 100;
        const investAmt = surplus - saveAmt;

        document.getElementById("modalSurplusDisplay").textContent = `${formatNum(surplus)} ${state.currency}`;
        document.getElementById("modalSavePct").textContent = savePct;
        document.getElementById("modalInvestPct").textContent = investPct;
        document.getElementById("modalSaveAmt").textContent = `${formatNum(saveAmt)} ${state.currency}`;
        document.getElementById("modalInvestAmt").textContent = `${formatNum(investAmt)} ${state.currency}`;
    }

    document.getElementById("openCloseWeekModalBtn").addEventListener("click", () => {
        updateCloseWeekPreview();
        openModal("closeWeekModal");
    });

    document.getElementById("modalSplitSlider").addEventListener("input", updateCloseWeekPreview);

    document.getElementById("confirmCloseWeekBtn").addEventListener("click", () => {
        const { totalSpent, remaining } = getMetrics();
        const surplus = Math.max(0, remaining);
        const savePct = Number(document.getElementById("modalSplitSlider").value);
        const saveAmt = (surplus * savePct) / 100;
        const investAmt = surplus - saveAmt;
        const preserveNote = document.getElementById("modalPreserveNote").value.trim();

        state.savingsTotal += saveAmt;
        state.investTotal += investAmt;

        state.archives.push({
            closedAt: new Date().toISOString(),
            income: state.weeklyIncome,
            spent: totalSpent,
            surplus,
            currency: state.currency,
            preserveNote
        });

        state.purchases = [];
        state.weekStartDate = new Date().toISOString();
        state.customRemainingDays = null;
        document.getElementById("modalPreserveNote").value = "";

        saveState();
        renderAll();
        closeAllModals();
        showToast(`?? ?? ????? ${formatNum(surplus)} ${state.currency} ???? ????? ????!`);
    });

    document.getElementById("vaultManualForm").addEventListener("submit", (e) => {
        e.preventDefault();
        const target = document.getElementById("vaultTargetSelect").value;
        const action = document.getElementById("vaultActionSelect").value;
        const amount = parseFloat(document.getElementById("vaultAmountInput").value);
        if (isNaN(amount) || amount <= 0) return;

        if (target === "savings") {
            state.savingsTotal = action === "add" ? state.savingsTotal + amount : Math.max(0, state.savingsTotal - amount);
        } else {
            state.investTotal = action === "add" ? state.investTotal + amount : Math.max(0, state.investTotal - amount);
        }

        document.getElementById("vaultAmountInput").value = "";
        document.getElementById("vaultNoteInput").value = "";
        saveState();
        renderAll();
        showToast("? ?? ????? ???? ??????? ?????");
    });

    document.getElementById("openGoalModalBtn").addEventListener("click", () => openModal("goalModal"));

    document.getElementById("goalForm").addEventListener("submit", (e) => {
        e.preventDefault();
        const title = document.getElementById("goalTitleInput").value.trim();
        const target = parseFloat(document.getElementById("goalTargetInput").value);
        if (!title || isNaN(target) || target <= 0) return;

        state.goals.push({
            id: "g_" + Date.now().toString(36),
            title,
            target
        });
        document.getElementById("goalTitleInput").value = "";
        document.getElementById("goalTargetInput").value = "";
        saveState();
        renderVaultAndGoals();
        closeAllModals();
        showToast("?? ??? ????? ??? ???????");
    });

    document.getElementById("goalsListContainer").addEventListener("click", (e) => {
        const delBtn = e.target.closest("[data-goal-del]");
        if (!delBtn) return;
        state.goals = state.goals.filter(g => g.id !== delBtn.dataset.goalDel);
        saveState();
        renderVaultAndGoals();
        showToast("??? ?? ??? ?????");
    });

    document.getElementById("exchangeRateInput").addEventListener("input", updateConverter);
    document.getElementById("privacyToggle").addEventListener("change", renderShareAndArchive);

    function getShareText() {
        const { remaining, savingsRate } = getMetrics();
        const hideAmounts = document.getElementById("privacyToggle").checked;
        let text = `?? ?????? ?? ?????? ?????????:\n`;
        text += `• ???? ??????? ??? ???????: ${savingsRate}%\n`;
        text += `• ??? ????????? ???????: ${state.purchases.length}\n`;
        if (!hideAmounts) {
            text += `• ?????? ???????: ${formatNum(remaining)} ${state.currency}\n`;
            text += `• ?????? ??????? ??????????: ${formatNum(state.savingsTotal + state.investTotal)} ${state.currency}\n`;
        }
        text += `\n????? ??????? ??????? ?????? ?????? ???????! ??`;
        return text;
    }

    async function copyToClipboard(text, successMsg) {
        try {
            if (navigator.clipboard && window.isSecureContext) {
                await navigator.clipboard.writeText(text);
                showToast(successMsg);
                return;
            }
        } catch (e) { }

        const ta = document.createElement("textarea");
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document["execCommand"]("copy");
        document.body.removeChild(ta);
        showToast(successMsg);
    }

    document.getElementById("copyShareBtn").addEventListener("click", () => {
        copyToClipboard(getShareText(), "?? ?? ??? ????? ??????? ????????!");
    });

    document.getElementById("nativeShareBtn").addEventListener("click", async () => {
        const text = getShareText();
        if (navigator.share) {
            try {
                await navigator.share({ title: "?????? ?? ?????? ?????????", text });
            } catch (err) { }
        } else {
            copyToClipboard(text, "?? ?? ??? ????? ??????? ????????!");
        }
    });

    document.getElementById("exportDataBtn").addEventListener("click", () => {
        const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `mahfazati-backup-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast("?? ?? ????? ??? ?????? ??????????");
    });

    document.getElementById("copyBackupTextBtn").addEventListener("click", () => {
        copyToClipboard(JSON.stringify(state), "?? ?? ??? ???? ?????????! ????? ?? ???????? ?? ??????.");
    });

    document.getElementById("importDataInput").addEventListener("change", (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
            try {
                const imported = JSON.parse(ev.target.result);
                state = { ...JSON.parse(JSON.stringify(defaultState)), ...imported };
                saveState();
                renderAll();
                showToast("? ?? ??????? ?????? ?????????? ?????");
            } catch (err) {
                showToast("?? ??? ?????? ?????????? ??? ????");
            }
        };
        reader.readAsText(file);
    });

    document.getElementById("openPasteRestoreBtn").addEventListener("click", () => {
        document.getElementById("backupTextArea").value = "";
        openModal("pasteRestoreModal");
    });

    document.getElementById("confirmPasteRestoreBtn").addEventListener("click", () => {
        try {
            const raw = document.getElementById("backupTextArea").value.trim();
            const imported = JSON.parse(raw);
            state = { ...JSON.parse(JSON.stringify(defaultState)), ...imported };
            saveState();
            renderAll();
            closeAllModals();
            showToast("? ?? ??????? ???????? ?? ???? ?????");
        } catch (err) {
            showToast("?? ???? ?????? ??? ????");
        }
    });

    document.getElementById("loadDemoBtn").addEventListener("click", () => {
        state = {
            weeklyIncome: 1500000,
            currency: "?.?",
            weekStartDate: new Date().toISOString(),
            customRemainingDays: 5,
            purchases: [
                { id: "d1", name: "???? ??????", price: 15000, category: "food", createdAt: new Date().toISOString() },
                { id: "d2", name: "??? ?????? ?????", price: 220000, category: "food", createdAt: new Date().toISOString() },
                { id: "d3", name: "???????", price: 30000, category: "transport", createdAt: new Date().toISOString() }
            ],
            quickTags: DEFAULT_QUICK_TAGS["?.?"],
            savingsTotal: 1400000,
            investTotal: 2200000,
            goals: [
                { id: "g1", title: "????? ?????", target: 3000000 },
                { id: "g2", title: "???? ???? ???", target: 8500000 }
            ],
            archives: [
                {
                    closedAt: new Date(Date.now() - 7 * 86400000).toISOString(),
                    income: 1500000,
                    spent: 950000,
                    surplus: 550000,
                    currency: "?.?",
                    preserveNote: "?? ????? ?????? ??? 36$ ???? ??????"
                }
            ],
            darkMode: state.darkMode
        };
        saveState();
        renderAll();
        switchTab("home");
        showToast("?? ?? ????? ?????? ??????? ??????? ???????");
    });

    document.getElementById("resetAllBtn").addEventListener("click", () => {
        const keepDark = state.darkMode;
        state = JSON.parse(JSON.stringify(defaultState));
        state.darkMode = keepDark;
        saveState();
        renderAll();
        switchTab("home");
        showToast("??? ?? ????? ???? ????????");
    });

    function switchTab(tabName) {
        document.querySelectorAll(".tab-section").forEach(sec => sec.classList.remove("active"));
        document.querySelectorAll(".nav-item").forEach(btn => btn.classList.remove("active"));
        document.getElementById(`tab-${tabName}`).classList.add("active");
        document.querySelector(`.nav-item[data-tab="${tabName}"]`).classList.add("active");
    }

    document.querySelectorAll(".nav-item").forEach(btn => {
        btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    renderAll();
})();