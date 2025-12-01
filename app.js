let priceChartInstance = null;
let volumeChartInstance = null;

// --- GLOBAL VARIABLES UNTUK FITUR SORT ---
let globalData = [];
let currentSortMode = 'volume'; // default: 'volume' atau 'frequency'

// --- 1. THEME LOGIC ---
function toggleTheme() {
    const html = document.documentElement;
    const currentTheme = html.getAttribute("data-theme");
    const newTheme = currentTheme === "dark" ? "light" : "dark";
    
    html.setAttribute("data-theme", newTheme);
    
    const icon = document.querySelector("#theme-toggle i");
    icon.className = newTheme === "dark" ? "fa-solid fa-sun" : "fa-solid fa-moon";
    
    // Redraw charts agar warna menyesuaikan tema baru
    if(priceChartInstance) {
        processCSV(); 
    }
}

function updateFileName() {
    const input = document.getElementById("csvFile");
    const label = document.getElementById("fileName");
    if(input.files.length > 0) label.innerText = input.files[0].name;
}

// --- 2. DATA PROCESSING ---
function cleanNumber(val) {
    if (!val) return 0;
    let cleaned = String(val).replace(/[^0-9.-]+/g, "");
    return parseFloat(cleaned) || 0;
}

function processCSV() {
    const fileInput = document.getElementById("csvFile").files[0];
    // Izinkan redraw jika file input kosong TAPI data chart sudah ada (untuk kasus toggle theme)
    if (!fileInput && !priceChartInstance) { 
        alert("Silakan upload file CSV terlebih dahulu.");
        return;
    }

    // Tampilkan Loading
    document.getElementById("loading").classList.remove("hidden");
    document.getElementById("dashboard").classList.add("hidden");

    // Jika user toggle theme tanpa upload file baru, gunakan file lama yg tersimpan di input
    const fileToParse = fileInput || document.getElementById("csvFile").files[0];

    Papa.parse(fileToParse, {
        header: true,
        skipEmptyLines: true,
        transformHeader: h => h.trim().toLowerCase(), 
        complete: (results) => {
            let rawData = results.data;
            const detectedHeaders = Object.keys(rawData[0] || {});

            const mappedData = rawData.map(row => {
                const timeKey = detectedHeaders.find(k => k.includes('time') || k.includes('date') || k.includes('tgl') || k.includes('created'));
                const priceKey = detectedHeaders.find(k => k.includes('price') || k.includes('close') || k.includes('harga') || k.includes('value'));
                const volKey = detectedHeaders.find(k => k.includes('volume') || k.includes('vol') || k.includes('quantity') || k.includes('amount'));
                const walletKey = detectedHeaders.find(k => k.includes('wallet') || k.includes('address') || k.includes('buyer') || k.includes('from'));

                return {
                    timestamp: timeKey ? row[timeKey] : null,
                    price: priceKey ? cleanNumber(row[priceKey]) : 0,
                    volume: volKey ? cleanNumber(row[volKey]) : 0,
                    wallet: walletKey ? row[walletKey] : "-"
                };
            }).filter(r => r.timestamp !== null && (r.price > 0 || r.volume > 0));

            // Format tanggal agar rapi
            mappedData.forEach(d => {
                if (dayjs(d.timestamp).isValid()) {
                    d.timestamp = dayjs(d.timestamp).format("YYYY-MM-DD HH:mm");
                }
            });

            // SIMPAN KE GLOBAL VAR AGAR BISA DISORTIR ULANG
            globalData = mappedData;

            // Delay sedikit untuk UX (loading animation)
            setTimeout(() => { 
                renderStats(mappedData);
                renderTopWallets(mappedData); 
                drawPriceChart(mappedData);
                drawVolumeChart(mappedData);
                renderTable(mappedData.slice(0, 100));
                
                document.getElementById("loading").classList.add("hidden");
                document.getElementById("dashboard").classList.remove("hidden");
            }, 800);
        }
    });
}

function renderStats(data) {
    const avgPrice = (data.reduce((a, b) => a + b.price, 0) / data.length);
    const totalVol = data.reduce((a, b) => a + b.volume, 0);
    const uniqueWallets = new Set(data.map(d => d.wallet)).size;

    const createCard = (title, value, icon, color) => `
        <div class="stat-card" style="border-left: 4px solid ${color}">
            <i class="stat-icon fa-solid ${icon}" style="color: ${color}"></i>
            <div class="stat-title">${title}</div>
            <div class="stat-value">${value}</div>
        </div>
    `;

    document.getElementById("stats").innerHTML = 
        createCard("Total Transaksi", data.length, "fa-list", "#1fc7d4") +
        createCard("Avg Price", "$" + avgPrice.toFixed(4), "fa-tag", "#7645d9") +
        createCard("Total Volume", totalVol.toLocaleString(undefined, {maximumFractionDigits:0}), "fa-layer-group", "#31d0aa") +
        createCard("Wallet Unik", uniqueWallets, "fa-users", "#ed4b9e");
}

// --- LOGIKA SORTIR BARU ---
function setSortMode(mode) {
    currentSortMode = mode;
    
    // Update tombol aktif UI
    document.getElementById('btn-sort-vol').classList.toggle('active', mode === 'volume');
    document.getElementById('btn-sort-freq').classList.toggle('active', mode === 'frequency');

    // Render ulang tabel dengan mode baru
    if (globalData.length > 0) {
        renderTopWallets(globalData);
    }
}

function renderTopWallets(data) {
    const walletStats = {};

    data.forEach(row => {
        const w = row.wallet;
        if (!w || w === "-" || w.length < 5) return; 

        if (!walletStats[w]) {
            walletStats[w] = { totalVol: 0, count: 0, address: w };
        }
        walletStats[w].totalVol += row.volume;
        walletStats[w].count += 1;
    });

    // Sort berdasarkan Mode yang dipilih
    const sortedWallets = Object.values(walletStats)
        .sort((a, b) => {
            if (currentSortMode === 'volume') {
                return b.totalVol - a.totalVol; // Besar ke Kecil (Volume)
            } else {
                return b.count - a.count; // Besar ke Kecil (Frekuensi)
            }
        })
        .slice(0, 10);

    let html = "";
    sortedWallets.forEach((item, index) => {
        const rank = index + 1;
        let badgeClass = "rank-badge";
        if (rank === 1) badgeClass += " rank-1";
        else if (rank === 2) badgeClass += " rank-2";
        else if (rank === 3) badgeClass += " rank-3";

        const shortAddress = item.address.length > 12 
            ? item.address.substring(0, 6) + "..." + item.address.substring(item.address.length - 4)
            : item.address;
        
        // Highlight kolom yang sedang di sort
        const volStyle = currentSortMode === 'volume' ? 'font-weight:bold; color:var(--text-main);' : 'color:var(--text-muted);';
        const freqStyle = currentSortMode === 'frequency' ? 'font-weight:bold; color:var(--text-main);' : 'color:var(--text-muted);';

        html += `
            <tr>
                <td style="text-align:center;"><span class="${badgeClass}">${rank}</span></td>
                <td style="font-family: monospace; color: var(--primary);" title="${item.address}">${shortAddress}</td>
                <td style="text-align:center; ${freqStyle}">${item.count}x</td>
                <td style="${volStyle}">${item.totalVol.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
            </tr>
        `;
    });
    
    if (sortedWallets.length === 0) html = `<tr><td colspan="4" style="text-align:center">Data Wallet tidak ditemukan</td></tr>`;
    document.getElementById("top-wallets-body").innerHTML = html;
}

function renderTable(data) {
    let html = `
        <table>
            <thead>
                <tr>
                    <th><i class="fa-regular fa-clock"></i> Timestamp</th>
                    <th><i class="fa-solid fa-wallet"></i> Wallet</th>
                    <th><i class="fa-solid fa-dollar-sign"></i> Price</th>
                    <th><i class="fa-solid fa-cubes"></i> Volume</th>
                </tr>
            </thead>
            <tbody>
    `;

    data.forEach(row => {
        html += `
            <tr>
                <td>${row.timestamp}</td>
                <td style="font-family: monospace; opacity: 0.8;">${row.wallet.substring(0, 10)}...</td>
                <td style="color: var(--primary); font-weight:600;">$${row.price}</td>
                <td>${row.volume.toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
            </tr>
        `;
    });
    html += "</tbody></table>";
    document.getElementById("table-container").innerHTML = html;
}

// --- CHARTS CONFIG ---
function getChartColors() {
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    return {
        text: isDark ? '#94a3b8' : '#6b7280',
        grid: isDark ? '#334155' : '#e5e7eb'
    };
}

function drawPriceChart(data) {
    const ctx = document.getElementById("priceChart").getContext('2d');
    if (priceChartInstance) priceChartInstance.destroy();

    const colors = getChartColors();

    priceChartInstance = new Chart(ctx, {
        type: "line",
        data: {
            labels: data.map(r => r.timestamp),
            datasets: [{
                label: "Price USD",
                data: data.map(r => r.price),
                borderColor: "#1fc7d4", 
                backgroundColor: (context) => {
                    const ctx = context.chart.ctx;
                    const gradient = ctx.createLinearGradient(0, 0, 0, 300);
                    gradient.addColorStop(0, "rgba(31, 199, 212, 0.5)");
                    gradient.addColorStop(1, "rgba(31, 199, 212, 0)");
                    return gradient;
                },
                borderWidth: 2,
                tension: 0.4, 
                fill: true,
                pointRadius: 0,
                pointHoverRadius: 6
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
                x: { ticks: { color: colors.text }, grid: { display: false } },
                y: { ticks: { color: colors.text }, grid: { color: colors.grid, borderDash: [5, 5] } }
            },
            interaction: { mode: 'index', intersect: false }
        }
    });
}

function drawVolumeChart(data) {
    const ctx = document.getElementById("volumeChart").getContext('2d');
    if (volumeChartInstance) volumeChartInstance.destroy();

    const colors = getChartColors();

    volumeChartInstance = new Chart(ctx, {
        type: "bar",
        data: {
            labels: data.map(r => r.timestamp),
            datasets: [{
                label: "Volume",
                data: data.map(r => r.volume),
                backgroundColor: "#7645d9",
                borderRadius: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
                x: { display: false },
                y: { ticks: { color: colors.text }, grid: { color: colors.grid, borderDash: [5, 5] } }
            }
        }
    });
}