/**
 * Boost - 点滴・サプリ記録機能
 *
 * クリニックで受けた点滴やサプリを記録して、体内マップに反映する。
 * NMN は特別なミトコンドリア星演出が付く。
 */

const BOOST_CATEGORIES = [
    { id: 'all', name: 'すべて' },
    { id: 'iv', name: '点滴' },
    { id: 'supplement', name: 'サプリ' },
    { id: 'nmn', name: 'NMN' }
];

/** 分類ごとの線画アイコン（絵文字は使わない。薬のカプセルの絵も使わない）。ホームの入口カードと同じ描き方 */
const BOOST_CAT_ICONS = {
    iv: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 3s-5.5 6.3-5.5 10.2a5.5 5.5 0 0 0 11 0C17.5 9.3 12 3 12 3z"/><path d="M9.4 13.6a2.7 2.7 0 0 0 2.2 2.6"/></svg>',
    supplement: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M9 3h6v3.2l1.6 2.2c.6.8.9 1.7.9 2.7V19a2 2 0 0 1-2 2H8.5a2 2 0 0 1-2-2v-7.9c0-1 .3-1.9.9-2.7L9 6.2z"/><path d="M6.5 12.5h11"/></svg>',
    nmn: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 3.5v5M12 15.5v5M3.5 12h5M15.5 12h5"/><circle cx="12" cy="12" r="3.2"/></svg>'
};

function boostCatIcon(item) {
    return BOOST_CAT_ICONS[item && item.category] || BOOST_CAT_ICONS.supplement;
}

const BOOST_ITEMS = [
    // ───── 点滴系 ─────
    {
        id: 'iv_exosome',
        name: 'エクソソーム点滴',
        category: 'iv',
        regions: ['hair', 'face', 'eyes', 'circulation', 'body', 'limbs'],
        exoBonus: 5000
    },
    {
        id: 'iv_supernatant',
        name: '培養上清液点滴',
        category: 'iv',
        regions: ['hair', 'face', 'eyes', 'circulation', 'body', 'limbs'],
        exoBonus: 4500
    },
    {
        id: 'iv_nmn',
        name: 'NMN点滴',
        category: 'nmn',
        regions: ['face', 'circulation', 'body'],
        exoBonus: 3500,
        isMito: true  // ミトコンドリア星演出
    },
    {
        id: 'iv_vitamin',
        name: 'ビタミン点滴',
        category: 'iv',
        regions: ['face', 'circulation'],
        exoBonus: 1800
    },
    {
        id: 'iv_vit_c',
        name: '高濃度ビタミンC点滴',
        category: 'iv',
        regions: ['face', 'circulation', 'body'],
        exoBonus: 2400
    },
    {
        id: 'iv_white',
        name: '白玉点滴',
        category: 'iv',
        regions: ['face'],
        exoBonus: 1500
    },
    {
        id: 'iv_placenta',
        name: 'プラセンタ点滴',
        category: 'iv',
        regions: ['face', 'circulation', 'body'],
        exoBonus: 2200
    },

    // ───── サプリ系 ─────
    {
        id: 'sup_nmn',
        name: 'NMNサプリ',
        category: 'nmn',
        regions: ['face', 'body'],
        exoBonus: 600,
        isMito: true
    },
    {
        id: 'sup_exo',
        name: 'エクソソームサプリ',
        category: 'supplement',
        regions: ['hair', 'face', 'body'],
        exoBonus: 800
    },
    {
        id: 'sup_resveratrol',
        name: 'レスベラトロール',
        category: 'nmn',
        regions: ['face', 'circulation'],
        exoBonus: 400,
        isMito: true
    },
    {
        id: 'sup_collagen',
        name: 'コラーゲン',
        category: 'supplement',
        regions: ['hair', 'face'],
        exoBonus: 350
    },
    {
        id: 'sup_placenta',
        name: 'プラセンタサプリ',
        category: 'supplement',
        regions: ['face', 'body'],
        exoBonus: 400
    },
    {
        id: 'sup_multi',
        name: 'マルチビタミン',
        category: 'supplement',
        regions: ['face', 'circulation', 'body'],
        exoBonus: 250
    },
    {
        id: 'sup_iron',
        name: '鉄分・葉酸',
        category: 'supplement',
        regions: ['circulation'],
        exoBonus: 200
    },
    {
        id: 'sup_omega',
        name: 'オメガ3',
        category: 'supplement',
        regions: ['eyes', 'face'],
        exoBonus: 300
    },
    {
        id: 'sup_q10',
        name: 'CoQ10',
        category: 'supplement',
        regions: ['circulation', 'body'],
        exoBonus: 350
    }
];

/** 今日のキー */
function getBoostTodayKey() {
    return `boost_${getTodayKey()}`;
}

/** 今日の記録を取得 */
function getTodayBoosts() {
    return YEStorage.get(getBoostTodayKey(), []);
}

/** トグル（タップで記録/解除） */
function toggleBoost(itemId) {
    const today = getTodayBoosts();
    const idx = today.indexOf(itemId);
    if (idx >= 0) {
        today.splice(idx, 1);
    } else {
        today.push(itemId);
    }
    YEStorage.set(getBoostTodayKey(), today);
    return today.includes(itemId);
}

/** Boost合計の活性領域・粒数 */
function getBoostActiveData() {
    const today = getTodayBoosts();
    const activeRegions = new Set();
    let totalBonus = 0;
    let hasMito = false;
    today.forEach(id => {
        const item = BOOST_ITEMS.find(b => b.id === id);
        if (!item) return;
        item.regions.forEach(r => activeRegions.add(r));
        totalBonus += item.exoBonus;
        if (item.isMito) hasMito = true;
    });
    return { activeRegions, totalBonus, hasMito, items: today };
}

/** 大きなトーストでブースト演出 */
function showBoostToast(item) {
    let toast = document.querySelector('.boost-toast-big');
    if (!toast) {
        toast = document.createElement('div');
        toast.className = 'boost-toast-big';
        document.body.appendChild(toast);
    }
    toast.innerHTML = `
        <div class="boost-toast-big__emoji">${boostCatIcon(item)}</div>
        <div class="boost-toast-big__title">${item.name}</div>
        <div class="boost-toast-big__sub">
            体内エクソ <strong>+${item.exoBonus.toLocaleString()}</strong> 粒
        </div>
    `;
    requestAnimationFrame(() => toast.classList.add('is-show'));
    setTimeout(() => {
        toast.classList.remove('is-show');
    }, 1800);
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { boostCatIcon, BOOST_CAT_ICONS };
}
