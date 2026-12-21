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


// 比べられる項目
// label：報酬リストの表示名（＝Excelの列名）、short：ボタンに出す短い名前、unit：条件の入力単位、step：＋−ボタンで増減する量
const STAT_KEYS = [
    { key: 'coin',  label: 'コイン',         short: 'コイン',   unit: '億', scale: 1e8, step: 10 },
    { key: 'exp',   label: '経験値',         short: '経験値',   unit: '億', scale: 1e8, step: 0.5 },
    { key: 'stock', label: '経験値ストック', short: 'ストック', unit: '億', scale: 1e8, step: 1 },
    { key: 'limit', label: '+限界突破',      short: '限界突破', unit: '',   scale: 1,   step: 5 },
    { key: 'point', label: '+ポイント',      short: 'ポイント', unit: '',   scale: 1,   step: 1000 }
];

// タップするだけで使える、よく使いそうな条件（どれも「○○以上」）
const FILTER_PRESETS = [
    { key: 'coin',  value: '30' },
    { key: 'coin',  value: '50' },
    { key: 'exp',   value: '1' },
    { key: 'exp',   value: '1.5' },
    { key: 'stock', value: '1',  label: 'ストックあり' },
    { key: 'limit', value: '30', label: '限界突破あり' },
    { key: 'point', value: '5000' }
];

// conditions の1件：{ key, value, op: 'gte'|'lte', custom }（custom＝「数を自分で決める」で作った条件）
const dungeonFilter = { sortKey: 'coin', order: 'desc', conditions: [] };

function statByKey(key) {
    return STAT_KEYS.find(s => s.key === key);
}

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

function presetLabel(p) {
    const stat = statByKey(p.key);
    return p.label || `${stat.short} ${Number(p.value).toLocaleString()}${stat.unit}以上`;
}

function isPresetActive(p) {
    return dungeonFilter.conditions.some(c => !c.custom && c.key === p.key && c.value === p.value && c.op === 'gte');
}

// 「数を自分で決める」の行 → dungeonFilter に読み込む（タップで選んだ条件はそのまま）
function readFilterInputs() {
    const rows = [...document.querySelectorAll('#conditionList .condition-row')].map(row => ({
        key: row.querySelector('.cond-key').value,
        value: row.querySelector('.cond-value').value,
        op: row.querySelector('.cond-op').dataset.op,
        custom: true
    }));
    dungeonFilter.conditions = dungeonFilter.conditions.filter(c => !c.custom).concat(rows);
}

function renderFilterPanel() {
    // 並べ替えの項目（アイコンのボタン）
    const tiles = document.getElementById('sortTiles');
    if (tiles) {
        tiles.innerHTML = STAT_KEYS.map(s => {
            const active = s.key === dungeonFilter.sortKey;
            return `<button type="button" class="sort-tile${active ? ' is-active' : ''}" aria-pressed="${active}" onclick="setSortKey('${s.key}')">
                        <span class="sort-tile-label">${s.short}</span>
                    </button>`;
        }).join('');
    }
    document.querySelectorAll('.filter-order-btn').forEach(btn => {
        const active = btn.dataset.order === dungeonFilter.order;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active);
        btn.disabled = !dungeonFilter.sortKey;
    });

    // タップで選べる条件
    const presets = document.getElementById('presetChips');
    if (presets) {
        presets.innerHTML = FILTER_PRESETS.map((p, i) => {
            const active = isPresetActive(p);
            return `<button type="button" class="preset-chip${active ? ' is-active' : ''}" aria-pressed="${active}" onclick="togglePreset(${i})">
                        ${presetLabel(p)}
                    </button>`;
        }).join('');
    }

    // 数を自分で決めた条件
    const list = document.getElementById('conditionList');
    if (!list) return;
    list.innerHTML = dungeonFilter.conditions.map((c, i) => {
        if (!c.custom) return '';
        const stat = statByKey(c.key);
        const options = STAT_KEYS.map(s => `<option value="${s.key}"${s.key === c.key ? ' selected' : ''}>${s.short}</option>`).join('');
        return `<div class="condition-row">
                    <select class="cond-key" aria-label="項目" onchange="onConditionKeyChange(this)">${options}</select>
                    <div class="cond-stepper">
                        <button type="button" class="cond-step" aria-label="減らす" onclick="stepCondition(this, -1)">−</button>
                        <input type="number" class="cond-value" inputmode="decimal" min="0" step="any" value="${c.value}" aria-label="数" placeholder="0">
                        <span class="cond-unit">${stat.unit}</span>
                        <button type="button" class="cond-step" aria-label="増やす" onclick="stepCondition(this, 1)">＋</button>
                    </div>
                    <button type="button" class="cond-op" data-op="${c.op}" aria-label="以上か以下か（タップで切り替え）" onclick="toggleConditionOp(this)">${c.op === 'gte' ? '以上' : '以下'}</button>
                    <button type="button" class="cond-remove" aria-label="この条件を消す" onclick="removeCondition(${i})">×</button>
                </div>`;
    }).join('');
}

// 操作するたびに結果を出し直す
function applyDungeonFilter() {
    renderFilterPanel();
    searchDungeonsByStats();
}

// 同じ項目をもう一度押すと並べ替えをやめる（Excelの並び順）
function setSortKey(key) {
    readFilterInputs();
    dungeonFilter.sortKey = dungeonFilter.sortKey === key ? '' : key;
    applyDungeonFilter();
}

function setSortOrder(order) {
    readFilterInputs();
    dungeonFilter.order = order;
    applyDungeonFilter();
}

// 同じ項目のタップ条件は1つだけ（「コイン30億以上」を押すと「コイン50億以上」は外れる）
function togglePreset(index) {
    readFilterInputs();
    const p = FILTER_PRESETS[index];
    const wasActive = isPresetActive(p);
    dungeonFilter.conditions = dungeonFilter.conditions.filter(c => c.custom || c.key !== p.key);
    if (!wasActive) dungeonFilter.conditions.push({ key: p.key, value: p.value, op: 'gte', custom: false });
    applyDungeonFilter();
}

function addCondition() {
    readFilterInputs();
    dungeonFilter.conditions.push({ key: 'coin', value: '', op: 'gte', custom: true });
    renderFilterPanel();
    const inputs = document.querySelectorAll('#conditionList .cond-value');
    if (inputs.length) inputs[inputs.length - 1].focus();
}

function removeCondition(index) {
    readFilterInputs();
    dungeonFilter.conditions.splice(index, 1);
    applyDungeonFilter();
}

// 項目を変えたら単位（億など）の表示も変える
function onConditionKeyChange(select) {
    select.closest('.condition-row').querySelector('.cond-unit').textContent = statByKey(select.value).unit;
    readFilterInputs();
    searchDungeonsByStats();
}

function stepCondition(button, direction) {
    const row = button.closest('.condition-row');
    const input = row.querySelector('.cond-value');
    const step = statByKey(row.querySelector('.cond-key').value).step;
    const next = Math.max(0, (Number(input.value) || 0) + step * direction);
    input.value = Math.round(next * 100) / 100;
    readFilterInputs();
    searchDungeonsByStats();
}

function toggleConditionOp(button) {
    button.dataset.op = button.dataset.op === 'gte' ? 'lte' : 'gte';
    button.textContent = button.dataset.op === 'gte' ? '以上' : '以下';
    readFilterInputs();
    searchDungeonsByStats();
}

function resetDungeonFilter() {
    Object.assign(dungeonFilter, { sortKey: 'coin', order: 'desc', conditions: [] });
    applyDungeonFilter();
}

function toggleFilterHelp(button) {
    const help = document.getElementById('filterHelp');
    if (!help) return;
    help.hidden = !help.hidden;
    button.setAttribute('aria-expanded', String(!help.hidden));
}

// 数を「30億」「6,500万」「2,970」のように表示する
function formatStatNumber(n) {
    if (n >= 1e8) return `${Math.round(n / 1e8 * 100) / 100}億`;
    if (n >= 1e4) return `${Math.round(n / 1e4).toLocaleString()}万`;
    return n.toLocaleString();
}

function searchDungeonsByStats() {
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

    // 数が空の条件は使わない
    const conditions = dungeonFilter.conditions
        .filter(c => c.value !== '' && !isNaN(Number(c.value)))
        .map(c => {
            const stat = statByKey(c.key);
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

    // 見出し（並び順・件数・使っている条件）
    const sortStat = statByKey(sortKey);
    const title = sortStat ? `${sortStat.short}の${dungeonFilter.order === 'asc' ? '少ない' : '多い'}順` : 'ダンジョン一覧';
    const tags = [];
    if (input) tags.push(`「${input}」に関係`);
    conditions.forEach(c => tags.push(`${c.stat.short} ${Number(c.value).toLocaleString()}${c.stat.unit}${c.op === 'gte' ? '以上' : '以下'}`));

    let html = `<div class="rank-header">
                    <h3 class="rank-title">${title}</h3>
                    <span class="rank-count">${rows.length}件</span>
                </div>`;
    if (tags.length) html += `<div class="rank-tags">${tags.map(t => `<span class="rank-tag">${t}</span>`).join('')}</div>`;

    if (rows.length === 0) {
        html += `<p class="search-message">条件に合うダンジョンはありませんでした。条件をゆるめてみてください。</p>`;
        resultDiv.innerHTML = html;
        return;
    }

    html += `<div class="rank-list">`;
    rows.forEach(({ arena, stats }, index) => {
        const bg = dungeonBg(arena);
        const hasSortValue = sortStat && stats[sortKey] !== undefined;
        const rankNo = sortStat ? `<span class="rank-no${index < 3 ? ` rank-no-${index + 1}` : ''}">${index + 1}</span>` : '';
        const others = STAT_KEYS.filter(s => s.key !== sortKey && stats[s.key] !== undefined)
            .map(s => `<span class="rank-stat">${s.short} <b>${formatStatNumber(stats[s.key])}</b></span>`)
            .join('');
        const value = hasSortValue
            ? `<span class="rank-value"><span class="rank-value-label">${sortStat.short}</span>${formatStatNumber(stats[sortKey])}</span>`
            : '';
        html += `<a class="rank-card${tileBgClass(bg)}" href="#${arenaHash(arena.series, arena.name)}">
                    ${tileBgHtml(bg)}
                    ${rankNo}
                    <span class="rank-body">
                        <span class="rank-series">${arena.series}</span>
                        <span class="rank-name">${newBadgeHtml(isNewDungeon(arena))}${arena.name}</span>
                        ${others ? `<span class="rank-stats">${others}</span>` : ''}
                    </span>
                    ${value}
                 </a>`;
    });
    html += `</div>`;
    resultDiv.innerHTML = html;
}

window.addEventListener('DOMContentLoaded', () => {
    renderFilterPanel();

    // パネルを開いたら、すぐにランキングを出す
    const panel = document.getElementById('dungeonFilter');
    if (panel) {
        panel.addEventListener('toggle', () => {
            if (panel.open) searchDungeonsByStats();
        });
    }

    // 数を打ち込んだら少し待って結果を出し直す
    const list = document.getElementById('conditionList');
    if (list) {
        let timer = null;
        list.addEventListener('input', e => {
            if (!e.target.classList.contains('cond-value')) return;
            clearTimeout(timer);
            timer = setTimeout(() => { readFilterInputs(); searchDungeonsByStats(); }, 300);
        });
        list.addEventListener('keydown', e => {
            if (e.key === 'Enter' && e.target.classList.contains('cond-value')) {
                e.target.blur();
                readFilterInputs();
                searchDungeonsByStats();
            }
        });
    }
});
