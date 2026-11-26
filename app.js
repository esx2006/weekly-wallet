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