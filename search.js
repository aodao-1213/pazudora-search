// ====================================================
// 素材・ダンジョン検索
// ・ダンジョン名／ステージ名と、素材名（ドロップ・交換）から探す
// ・素材の結果はカテゴリ（ボス・確定・確率・ランダム・交換）で絞り込める
// ・素材の種類が多い時は、素材ごとに折りたたんで表示する
// ====================================================

// 素材の種類がこれより多い時は、最初は折りたたんでおく
const SEARCH_OPEN_LIMIT = 5;

// 絞り込みのカテゴリ（チップ）
const SEARCH_FILTERS = [
    { key: 'all',      label: 'すべて' },
    { key: 'boss',     label: 'ボス・部位',  test: c => c.includes('ボス') },
    { key: 'fixed',    label: '確定',        test: c => c === '確定ドロップ' },
    { key: 'chance',   label: '確率',        test: c => c === '確率ドロップ' },
    { key: 'random',   label: 'ランダム',    test: c => c.includes('ランダム') },
    { key: 'exchange', label: '交換',        test: c => c.includes('交換') || c.includes('進化') }
];

// 直近の検索結果（絞り込みを切り替えた時に描き直すために覚えておく）
const lastSearch = { input: '', dungeonHits: [], materialHits: [], filter: 'all' };

// 全ダンジョンの「素材名 → どこで手に入る／使うか」の一覧
function collectSearchEntries() {
    const entries = [];
    dungeonData.forEach(arena => {
        arena.allRewards.forEach(reward => {
            entries.push({ name: reward.name, series: arena.series, dungeon: arena.name, category: reward.category, note: reward.note, id: reward.id, isExchange: false });
        });
        (arena.exchanges || []).forEach(ex => {
            const isEvolve = ex.condition === '進化';
            entries.push({ name: ex.target, series: arena.series, dungeon: arena.name, category: isEvolve ? '進化で入手' : '交換で入手', note: ex.rate, isExchange: true });
            ex.materials.forEach(m => {
                // 同じ素材を複数の交換で使うことがあるので、何の交換（進化）に使うかも出す
                entries.push({ name: m.name, series: arena.series, dungeon: arena.name, category: isEvolve ? '進化に使う' : '交換に使う', note: m.count, forTarget: ex.target, isExchange: true });
            });
        });
    });
    return entries;
}

// キーワードに当てはまる素材の一覧（完全一致する素材名があればそれだけに絞る。「希石」で全部出てしまわないように）
function findMaterialHits(entries, input) {
    const hasExactMatch = entries.some(e => e.name === input);
    return entries.filter(e => hasExactMatch ? e.name === input : e.name.includes(input));
}

function searchMaterial() {
    const input = document.getElementById('searchInput').value.trim();
    const resultDiv = document.getElementById('searchResult');

    const historyArea = document.getElementById('searchHistoryArea');
    if (historyArea) historyArea.style.display = 'none';

    if (!input) {
        resultDiv.innerHTML = "<p class='search-message is-error'>キーワードを入力してください。</p>";
        return;
    }

    const materialHits = findMaterialHits(collectSearchEntries(), input);
    const dungeonHits = dungeonData.filter(arena => arena.name.includes(input) || arena.series.includes(input));

    // 何も見つからなかった場合はここで終了（履歴には保存しない）
    if (dungeonHits.length === 0 && materialHits.length === 0) {
        resultDiv.innerHTML = `<p class="search-message">「${input}」に一致するダンジョンや素材は見つかりませんでした。</p>`;
        return;
    }

    // 検索結果が1件以上あった場合のみ履歴に保存する
    saveSearchHistory(input);

    Object.assign(lastSearch, { input, dungeonHits, materialHits, filter: 'all' });
    renderSearchResults();
}

// 絞り込みのチップを押した時
function setSearchFilter(key) {
    lastSearch.filter = key;
    renderSearchResults();
}

function renderSearchResults() {
    const resultDiv = document.getElementById('searchResult');
    const { dungeonHits, materialHits, filter } = lastSearch;
    const materialNames = [...new Set(materialHits.map(h => h.name))];

    // 件数のまとめ
    const summary = [];
    if (dungeonHits.length) summary.push(`🏰 ダンジョン ${dungeonHits.length}件`);
    if (materialHits.length) summary.push(`💎 素材 ${materialNames.length}種類（${materialHits.length}件）`);
    let html = `<h3 class="search-heading">🔍 検索結果</h3>
                <p class="search-summary">${summary.join('<span class="search-summary-sep">／</span>')}</p>`;

    // 絞り込みのチップ（結果が無いカテゴリは出さない）
    if (materialHits.length) {
        const chips = SEARCH_FILTERS.map(f => {
            const count = f.key === 'all' ? materialHits.length : materialHits.filter(h => f.test(h.category)).length;
            if (count === 0) return '';
            return `<button type="button" class="search-chip${filter === f.key ? ' is-active' : ''}" onclick="setSearchFilter('${f.key}')">${f.label}<span class="search-chip-count">${count}</span></button>`;
        }).join('');
        html += `<div class="search-chips" role="group" aria-label="カテゴリで絞り込み">${chips}</div>`;
    }

    // ダンジョン（「すべて」の時だけ）
    if (dungeonHits.length > 0 && filter === 'all') {
        html += `<div class="search-section">
                    <h4 class="search-section-title">🏰 ダンジョン</h4>
                    <ul class="search-result-list">`;
        dungeonHits.forEach(arena => {
            const safeDungeon = arena.name.replace(/'/g, "\\'");
            html += `<li>
                        <a href="javascript:void(0);" class="search-link" onclick="jumpToDungeon('${safeDungeon}')">
                            <span class="search-link-main"><span class="search-link-series">${arena.series} /</span> ${arena.name}</span>
                        </a>
                     </li>`;
        });
        html += `</ul></div>`;
    }

    // 素材（カテゴリで絞り込み → 素材名ごとにまとめる）
    const activeFilter = SEARCH_FILTERS.find(f => f.key === filter);
    const hits = filter === 'all' ? materialHits : materialHits.filter(h => activeFilter.test(h.category));
    if (hits.length > 0) {
        const grouped = {};
        hits.forEach(h => {
            if (!grouped[h.name]) {
                grouped[h.name] = { id: h.id || (globalIdMap[h.name] || ''), hits: [] };
            }
            grouped[h.name].hits.push(h);
        });
        const names = Object.keys(grouped);
        const openAll = names.length <= SEARCH_OPEN_LIMIT;

        html += `<div class="search-section">
                    <h4 class="search-section-title">💎 素材${openAll ? '' : '<span class="search-section-hint">（名前を押すと一覧が開きます）</span>'}</h4>`;

        names.forEach(matName => {
            const mat = grouped[matName];
            const idDisplay = mat.id ? `<span class="search-result-id">No.${mat.id}</span>` : '';
            const imageFileName = mat.id ? mat.id : encodeURIComponent(matName);
            html += `<details class="search-material"${openAll ? ' open' : ''}>
                        <summary class="search-result-header">
                            <div class="result-image-wrapper">
                                <img src="images/${imageFileName}.png" alt="${matName}" loading="lazy"
                                     onerror="this.onerror=null; this.src='images/question.png'; this.nextElementSibling.style.display='block';">
                                <span class="fallback-text" style="display:none;">${matName}</span>
                            </div>
                            <h5 class="search-result-name">${idDisplay}${matName}</h5>
                            <span class="search-hit-count">${mat.hits.length}件</span>
                        </summary>
                        <ul class="search-result-list">`;

            mat.hits.forEach(res => {
                const safeDungeon = res.dungeon.replace(/'/g, "\\'");
                const noteHtml = res.note ? `<span class="search-note">${res.note}</span>` : '';
                const forHtml = res.forTarget ? `<span class="search-for-target">→ ${res.forTarget}</span>` : '';
                // 交換の結果から開いた時は、そのダンジョンの「素材の交換目安」も開く
                const jumpOpts = res.isExchange ? ', { openExchange: true }' : '';
                html += `<li>
                            <a href="javascript:void(0);" class="search-link dungeon-link" onclick="jumpToDungeon('${safeDungeon}'${jumpOpts})">
                                <span class="search-link-main"><span class="search-link-series">${res.series} /</span> ${res.dungeon}</span>
                                <span class="search-category${res.isExchange ? ' is-exchange' : ''}">${res.category}</span>${noteHtml}${forHtml}
                            </a>
                         </li>`;
            });

            html += `   </ul>
                     </details>`;
        });
        html += `</div>`;
    }

    resultDiv.innerHTML = html;
}

// ====================================================
// ダンジョンの並べ替え・条件での絞り込み
// ・Excelの「経験値」「コイン」などの列の値（例：1.5億、6,500万、20億～40億）を数にして比べる
// ・幅がある値は少ない方、「(ゲリラ時：10億)」のような補足は使わない
// ====================================================

// 比べられる項目（label は報酬リストの表示名＝remarks の label。unit は条件の入力単位）
const STAT_KEYS = [
    { key: 'coin',  label: 'コイン',         unit: '億', scale: 1e8 },
    { key: 'exp',   label: '経験値',         unit: '億', scale: 1e8 },
    { key: 'stock', label: '経験値ストック', unit: '億', scale: 1e8 },
    { key: 'limit', label: '+限界突破',      unit: '',   scale: 1 },
    { key: 'point', label: '+ポイント',      unit: '',   scale: 1 }
];

const dungeonFilter = { sortKey: 'coin', order: 'desc', conditions: [] };

// 「1.5億」「6,500万」「20億～40億」「1億(ゲリラ時：10億)」「+2,970」→ 数（範囲は少ない方）。読めなければ null
function parseStatValue(text) {
    const main = String(text || '').replace(/[,，+＋\s]/g, '').replace(/[（(].*$/, '');
    const nums = main.split(/[～〜~]/).map(part => {
        const m = part.match(/([\d.]+)(億|万)?/);
        if (!m) return null;
        return Number(m[1]) * (m[2] === '億' ? 1e8 : m[2] === '万' ? 1e4 : 1);
    }).filter(n => n !== null && !isNaN(n));
    return nums.length ? Math.min(...nums) : null;
}

// ダンジョン1つ分の { coin: 数, exp: 数, ... }（値が無い項目は入れない）
function dungeonStats(arena) {
    const stats = {};
    STAT_KEYS.forEach(s => {
        const rem = (arena.remarks || []).find(r => r.label === s.label);
        const value = rem ? parseStatValue(rem.value) : null;
        if (value !== null) stats[s.key] = value;
    });
    return stats;
}

function statKeyOptions(selected, withNone) {
    const none = withNone ? `<option value="">並べ替えない</option>` : '';
    return none + STAT_KEYS.map(s => `<option value="${s.key}"${s.key === selected ? ' selected' : ''}>${s.label}</option>`).join('');
}

// 画面の入力欄 → dungeonFilter に読み込む
function readFilterInputs() {
    const sortSelect = document.getElementById('sortKey');
    dungeonFilter.sortKey = sortSelect ? sortSelect.value : '';
    dungeonFilter.conditions = [...document.querySelectorAll('#conditionList .condition-row')].map(row => ({
        key: row.querySelector('.cond-key').value,
        value: row.querySelector('.cond-value').value,
        op: row.querySelector('.cond-op').value
    }));
}

function renderFilterPanel() {
    const sortSelect = document.getElementById('sortKey');
    if (sortSelect) sortSelect.innerHTML = statKeyOptions(dungeonFilter.sortKey, true);
    document.querySelectorAll('.filter-order-btn').forEach(btn => {
        btn.classList.toggle('is-active', btn.dataset.order === dungeonFilter.order);
    });

    const list = document.getElementById('conditionList');
    if (!list) return;
    list.innerHTML = dungeonFilter.conditions.map((c, i) => {
        const unit = (STAT_KEYS.find(s => s.key === c.key) || {}).unit || '';
        return `<div class="condition-row">
                    <select class="filter-select cond-key" aria-label="項目" onchange="onConditionKeyChange(this)">${statKeyOptions(c.key, false)}</select>
                    <input type="number" class="cond-value" inputmode="decimal" min="0" step="any" value="${c.value}" aria-label="値" placeholder="数">
                    <span class="cond-unit">${unit}</span>
                    <select class="filter-select cond-op" aria-label="以上か以下か">
                        <option value="gte"${c.op === 'gte' ? ' selected' : ''}>以上</option>
                        <option value="lte"${c.op === 'lte' ? ' selected' : ''}>以下</option>
                    </select>
                    <button type="button" class="cond-remove" aria-label="この条件を消す" onclick="removeCondition(${i})">×</button>
                </div>`;
    }).join('');
}

function setSortOrder(order) {
    readFilterInputs();
    dungeonFilter.order = order;
    renderFilterPanel();
}

function addCondition() {
    readFilterInputs();
    dungeonFilter.conditions.push({ key: 'coin', value: '', op: 'gte' });
    renderFilterPanel();
    const inputs = document.querySelectorAll('#conditionList .cond-value');
    if (inputs.length) inputs[inputs.length - 1].focus();
}

function removeCondition(index) {
    readFilterInputs();
    dungeonFilter.conditions.splice(index, 1);
    renderFilterPanel();
}

// 項目を変えたら単位（億など）の表示も変える
function onConditionKeyChange(select) {
    const unit = (STAT_KEYS.find(s => s.key === select.value) || {}).unit || '';
    select.closest('.condition-row').querySelector('.cond-unit').textContent = unit;
}

function resetDungeonFilter() {
    Object.assign(dungeonFilter, { sortKey: 'coin', order: 'desc', conditions: [] });
    renderFilterPanel();
}

// 数を「30億」「6,500万」「2,970」のように表示する
function formatStatNumber(n) {
    if (n >= 1e8) return `${Math.round(n / 1e8 * 100) / 100}億`;
    if (n >= 1e4) return `${Math.round(n / 1e4).toLocaleString()}万`;
    return n.toLocaleString();
}

function searchDungeonsByStats() {
    readFilterInputs();
    const resultDiv = document.getElementById('searchResult');
    const historyArea = document.getElementById('searchHistoryArea');
    if (historyArea) historyArea.style.display = 'none';

    // 探す範囲：キーワードがあれば、名前・ステージ名に当てはまるダンジョンと、その素材が手に入る（交換に使う）ダンジョン
    const input = document.getElementById('searchInput').value.trim();
    let pool = dungeonData;
    if (input) {
        const materialDungeons = new Set(findMaterialHits(collectSearchEntries(), input).map(h => h.dungeon));
        pool = dungeonData.filter(d => d.name.includes(input) || d.series.includes(input) || materialDungeons.has(d.name));
    }

    // 値が空の条件は使わない
    const conditions = dungeonFilter.conditions
        .filter(c => c.value !== '' && !isNaN(Number(c.value)))
        .map(c => {
            const stat = STAT_KEYS.find(s => s.key === c.key);
            return { ...c, stat, threshold: Number(c.value) * stat.scale };
        });

    let rows = pool.map(arena => ({ arena, stats: dungeonStats(arena) }))
        .filter(({ stats }) => conditions.every(c => {
            const v = stats[c.key];
            if (v === undefined) return false; // その項目が無いダンジョンは条件に合わない扱い
            return c.op === 'gte' ? v >= c.threshold : v <= c.threshold;
        }));

    // 並べ替え（その項目が無いダンジョンは、どちらの順でも一番下）
    const sortKey = dungeonFilter.sortKey;
    if (sortKey) {
        const dir = dungeonFilter.order === 'asc' ? 1 : -1;
        rows = rows.map((r, i) => ({ ...r, i })).sort((a, b) => {
            const va = a.stats[sortKey], vb = b.stats[sortKey];
            if (va === undefined && vb === undefined) return a.i - b.i;
            if (va === undefined) return 1;
            if (vb === undefined) return -1;
            return (va - vb) * dir || a.i - b.i;
        });
    }

    // 見出しの説明（範囲・条件・並び順）
    const sortStat = STAT_KEYS.find(s => s.key === sortKey);
    const parts = [];
    if (input) parts.push(`「${input}」に関係するダンジョン`);
    conditions.forEach(c => parts.push(`${c.stat.label} ${c.value}${c.stat.unit}${c.op === 'gte' ? '以上' : '以下'}`));
    const sortText = sortStat ? `${sortStat.label}の${dungeonFilter.order === 'asc' ? '少ない' : '多い'}順` : 'Excelの並び順';

    let html = `<h3 class="search-heading">🎛 条件に合うダンジョン</h3>
                <p class="search-summary">${rows.length}件<span class="search-summary-sep">／</span>${sortText}</p>`;
    if (parts.length) html += `<p class="filter-applied">${parts.join('、')}</p>`;

    if (rows.length === 0) {
        html += `<p class="search-message">条件に合うダンジョンはありませんでした。条件をゆるめてみてください。</p>`;
        resultDiv.innerHTML = html;
        return;
    }

    html += `<ul class="search-result-list">`;
    rows.forEach(({ arena, stats }) => {
        const safeDungeon = arena.name.replace(/'/g, "\\'");
        const chips = STAT_KEYS.filter(s => stats[s.key] !== undefined).map(s =>
            `<span class="stat-chip${s.key === sortKey ? ' is-sort' : ''}">${s.label} <b>${formatStatNumber(stats[s.key])}</b></span>`
        ).join('');
        html += `<li>
                    <a href="javascript:void(0);" class="search-link" onclick="jumpToDungeon('${safeDungeon}')">
                        <span class="search-link-main"><span class="search-link-series">${arena.series} /</span> ${arena.name}</span>
                        <span class="stat-chips">${chips}</span>
                    </a>
                 </li>`;
    });
    html += `</ul>`;
    resultDiv.innerHTML = html;
}

window.addEventListener('DOMContentLoaded', () => {
    renderFilterPanel();
    // 条件の数を入れて Enter でも探せるようにする
    const list = document.getElementById('conditionList');
    if (list) {
        list.addEventListener('keydown', e => {
            if (e.key === 'Enter' && e.target.classList.contains('cond-value')) searchDungeonsByStats();
        });
    }
});
