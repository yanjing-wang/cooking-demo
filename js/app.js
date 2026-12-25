/* 咕嘟小厨房 · 做菜复盘 —— 交互与页面逻辑 */
(function () {
  'use strict';

  var CFG = window.APP_CONFIG || {};
  var ROOM_KEY = 'cooking-room';
  var AUTHOR_KEY = 'cooking-author-name';
  var RATING = {
    good: { label: '成功', cls: 'b-ok', tone: 'ok', order: 0 },
    mid: { label: '一般', cls: 'b-mid', tone: 'mid', order: 1 },
    bad: { label: '翻车', cls: 'b-bad', tone: 'bad', order: 2 }
  };
  /* 预设分类：没有分类的历史记录归入「其他」 */
  var CATEGORIES = ['炒菜', '肉类', '鱼虾', '烘焙', '早餐', '零食', '其他'];
  /* 分类改名后的旧值映射：老记录存的是旧名，读出时按新名展示，不迁移云端数据 */
  var CATEGORY_ALIAS = { '中餐': '炒菜' };
  /* 用时：新建表单可选，筛选面板四档；老记录没有该字段时按「未填」处理 */
  var TIME_OPTIONS = [
    { key: 'u15', label: '≤15 分钟' },
    { key: 'u30', label: '15–30 分钟' },
    { key: 'u60', label: '30–60 分钟' },
    { key: 'u90', label: '1 小时以上' }
  ];
  /* 想看：复用 cooking_records，用 type 区分；没有 type 的老数据都按正式记录处理 */
  var TYPE_RECORD = 'record';
  var TYPE_WISH = 'wish';
  /* 想吃口令：只在当前设备上记住，按房间隔离；用于给每条想吃打 owner 标记 */
  var WISH_CODE_PREFIX = 'cooking-wish-code-';

  var state = {
    view: 'boot',
    room: '',
    records: [],
    recordsSig: '',
    query: '',
    filters: { category: '', rating: '', time: '' },
    editingId: null,
    detailId: null,
    scoreId: null,
    formCategory: '',
    formTime: '',
    wishSourceId: null,
    wishEditingId: null,
    wishFormCategory: '',
    wishOwner: '',
    pendingWish: null,
    codeMode: 'set',
    photoBlob: null,
    photoPreview: null,
    photoRemoved: false,
    existingPhotoData: null,
    existingPhotoFileId: null,
    existingPhotoUrl: null,
    photoBusy: false,
    saving: false,
    joining: false,
    importing: false,
    unsub: null,
    formSnapshot: '',
    formReturn: null,
    wishSnapshot: '',
    toastTimer: null,
    modalResolve: null
  };

  /* ================= 工具 ================= */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function parseDate(str) {
    if (!str) return null;
    var p = String(str).split('-');
    if (p.length !== 3) return null;
    var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    return isNaN(d.getTime()) ? null : d;
  }
  function startOfToday() {
    var n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), n.getDate());
  }
  function formatCN(dateStr) {
    var d = parseDate(dateStr);
    if (!d) return dateStr || '';
    return (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }
  function uid() {
    return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }
  function toast(msg) {
    var el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2400);
  }
  function roomUrl() {
    return location.pathname + (state.room ? '?room=' + state.room : '');
  }
  function getRoomFromUrl() {
    try {
      var code = new URLSearchParams(location.search).get('room') || '';
      return /^\d{6}$/.test(code) ? code : '';
    } catch (err) { return ''; }
  }

  /* ================= 图标（线性图标，替代原像素图标） ================= */
  var ICON = {
    search: { s: 17, d: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.2 4.2"/>' },
    close: { s: 15, d: '<path d="M6.6 6.6l10.8 10.8M17.4 6.6L6.6 17.4"/>' },
    home: { s: 19, d: '<path d="M4 10.6 12 4.2l8 6.4V19.5a.5.5 0 01-.5.5H4.5a.5.5 0 01-.5-.5z"/><path d="M9.7 20v-5.1h4.6V20"/>' },
    user: { s: 19, d: '<circle cx="12" cy="8.2" r="3.5"/><path d="M4.9 20c.7-3.5 3.6-5.3 7.1-5.3s6.4 1.8 7.1 5.3"/>' },
    wish: { s: 19, d: '<path d="M7 4.4h10a.6.6 0 01.6.6v14.7L12 16.2l-5.6 3.5V5a.6.6 0 01.6-.6z"/>' },
    filter: { s: 15, d: '<path d="M4 8h7M15 8h5M4 16h3M11 16h9"/><circle cx="13" cy="8" r="2"/><circle cx="9" cy="16" r="2"/>' },
    chart: { s: 17, d: '<path d="M5 19V11M12 19V5M19 19v-6"/>' },
    chev: { s: 16, d: '<path d="M9.5 6.5l5.5 5.5-5.5 5.5"/>' },
    clock: { s: 16, d: '<circle cx="12" cy="12" r="7.6"/><path d="M12 8.2v4.4l2.8 1.7"/>' },
    plus: { s: 19, d: '<path d="M12 5.5v13M5.5 12h13"/>' },
    back: { s: 20, d: '<path d="M14.4 6l-6 6 6 6"/>' },
    trash: { s: 15, d: '<path d="M5.4 7.4h13.2M9.6 7.4V5.8h4.8v1.6"/><path d="M7.4 7.4l.8 11.1a1.6 1.6 0 001.6 1.5h4.4a1.6 1.6 0 001.6-1.5l.8-11.1"/>' },
    edit: { s: 15, d: '<path d="M15.5 5.5l3 3-9.2 9.2-4 1 1-4z"/>' },
    camera: { s: 16, d: '<rect x="3.4" y="7" width="17.2" height="12" rx="2.6"/><circle cx="12" cy="13" r="3.1"/><path d="M8.4 7l1.2-2h4.8L15.6 7"/>' },
    gallery: { s: 16, d: '<rect x="3.6" y="4.6" width="16.8" height="14.8" rx="2.6"/><circle cx="8.7" cy="9.4" r="1.4"/><path d="M4.4 16.8l4.6-4.3 3.4 3 2.8-2.4 4.4 4"/>' },
    copy: { s: 16, d: '<rect x="9" y="9" width="10.5" height="10.5" rx="2.4"/><path d="M15 6.5V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7a2 2 0 002 2h.5"/>' },
    download: { s: 16, d: '<path d="M12 4.6v9.4M8.4 10.4L12 14l3.6-3.6"/><path d="M5.4 17.4v1.2a2 2 0 002 2h9.2a2 2 0 002-2v-1.2"/>' },
    upload: { s: 16, d: '<path d="M12 15V5.6M8.4 9.2L12 5.6l3.6 3.6"/><path d="M5.4 17.4v1.2a2 2 0 002 2h9.2a2 2 0 002-2v-1.2"/>' },
    link: { s: 15, d: '<path d="M9.6 14.4l4.8-4.8"/><path d="M13.2 7.2l1.1-1.1a3.4 3.4 0 014.8 4.8l-1.1 1.1"/><path d="M10.8 16.8l-1.1 1.1a3.4 3.4 0 01-4.8-4.8l1.1-1.1"/>' },
    alert: { s: 16, d: '<circle cx="12" cy="12" r="8.2"/><path d="M12 7.8v5.1M12 16.3v.1"/>' },
    check: { s: 18, d: '<path d="M5.4 12.6l4.4 4.4 8.8-9.4"/>' },
    dish: { s: 38, d: '<circle cx="12" cy="12" r="7.8"/><circle cx="12" cy="12" r="3.4"/><path d="M12 3.4v1.8M12 18.8v1.8M3.4 12h1.8M18.8 12h1.8"/>' },
    bowl: { s: 42, d: '<path d="M3.8 11h16.4"/><path d="M4.8 11a7.2 7.2 0 0014.4 0"/><path d="M9.4 19.4h5.2"/><path d="M9.8 8.4c0-1.3 1.1-1.8 1.1-3.1"/><path d="M13.7 8.4c0-1.3 1.1-1.8 1.1-3.1"/>' }
  };

  function icon(name, color) {
    var it = ICON[name];
    if (!it) return '';
    return '<svg width="' + it.s + '" height="' + it.s + '" viewBox="0 0 24 24" fill="none" stroke="' +
      color + '" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      it.d + '</svg>';
  }

  /* 来源识别：只做展示用的短标签，不改动记录字段 */
  function sourceLabel(link) {
    if (!link) return '';
    if (/douyin\.com|iesdouyin/i.test(link)) return '抖音';
    if (/weixin|channels|mp\.qq\.com/i.test(link)) return '视频号';
    if (/bilibili|b23\.tv/i.test(link)) return 'B 站';
    if (/xiaohongshu|xhslink/i.test(link)) return '小红书';
    return '链接';
  }

  /* 分类：未填或不在预设里的都归入「其他」 */
  function categoryOf(r) {
    return normalizeCategory(r && r.category);
  }

  /* 分类名归一：旧名映射到新名，未知分类归入「其他」 */
  function normalizeCategory(name) {
    var c = CATEGORY_ALIAS[name] || name;
    return CATEGORIES.indexOf(c) >= 0 ? c : '其他';
  }

  /* 用时：只认四档，其它值当作未填 */
  function timeKeyOf(r) {
    var raw = r && r.timeSpent;
    for (var i = 0; i < TIME_OPTIONS.length; i += 1) {
      if (TIME_OPTIONS[i].key === raw) return raw;
    }
    return '';
  }
  function timeLabelOf(r) {
    var key = timeKeyOf(r);
    if (!key) return '';
    return TIME_OPTIONS.filter(function (t) { return t.key === key; })[0].label;
  }

  /* 想吃与正式记录：没有 type 字段的老数据一律当作正式记录 */
  function isWish(r) { return !!r && r.type === TYPE_WISH && !r.wishDone; }
  function isRecord(r) { return !!r && r.type !== TYPE_WISH; }
  function recordList() { return state.records.filter(isRecord); }
  function wishList() {
    var owner = state.wishOwner;
    if (!owner) return [];
    return state.records.filter(function (r) {
      return isWish(r) && r.owner === owner;
    }).sort(function (a, b) {
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
  }

  /* ---------- 想吃口令：localStorage + 稳定哈希（不存明文） ---------- */
  function wishCodeKey(room) { return WISH_CODE_PREFIX + room; }
  function getStoredWishCode(room) {
    try { return localStorage.getItem(wishCodeKey(room)) || ''; } catch (err) { return ''; }
  }
  function setStoredWishCode(room, code) {
    try { localStorage.setItem(wishCodeKey(room), code); } catch (err) { /* ignore */ }
  }
  function removeStoredWishCode(room) {
    try { localStorage.removeItem(wishCodeKey(room)); } catch (err) { /* ignore */ }
  }

  /* 兜底哈希：non-secure context 或 crypto.subtle 不可用时使用，保证同一口令每次都得到同一值 */
  function simpleHash(str) {
    var h1 = 0x811c9dc5;
    var h2 = 0x1000193;
    for (var i = 0; i < str.length; i += 1) {
      var c = str.charCodeAt(i);
      h1 = ((h1 ^ c) * 16777619) >>> 0;
      h2 = (h2 + c * (i + 7)) >>> 0;
    }
    function hex(n) { return ('0000000' + n.toString(16)).slice(-8); }
    return 'f' + hex(h1) + hex(h2);
  }

  function ownerHash(room, code) {
    var raw = room + '|' + code;
    var subtle = window.crypto && window.crypto.subtle;
    if (subtle && window.TextEncoder) {
      return subtle.digest('SHA-256', new TextEncoder().encode(raw)).then(function (buf) {
        return Array.prototype.map.call(new Uint8Array(buf), function (b) {
          return ('0' + b.toString(16)).slice(-2);
        }).join('').slice(0, 32);
      }).catch(function () { return simpleHash(raw); });
    }
    return Promise.resolve(simpleHash(raw));
  }

  /* 读取本机已有的口令并换算 owner；没有口令时返回空字符串 */
  function ensureWishOwner() {
    if (state.wishOwner) return Promise.resolve(state.wishOwner);
    var room = state.room;
    var code = getStoredWishCode(room);
    if (!code) return Promise.resolve('');
    return ownerHash(room, code).then(function (hash) {
      if (state.room === room) state.wishOwner = hash;
      return state.room === room ? state.wishOwner : '';
    });
  }

  /* 做法：按行拆成步骤，空行忽略 */
  function stepsOf(points) {
    return String(points || '').split(/\r?\n/)
      .map(function (s) { return s.trim(); })
      .filter(function (s) { return !!s; });
  }

  function stepsHTML(points, max, cls) {
    var steps = stepsOf(points);
    if (!steps.length) return '';
    var shown = max ? steps.slice(0, max) : steps;
    return '<div class="steps ' + (cls || '') + '">' + shown.map(function (s, i) {
      return '<div class="step"><span class="no">' + (i + 1) + '</span><span class="txt">' + esc(s) + '</span></div>';
    }).join('') + '</div>';
  }

  function initIcons() {
    $('#ic-search').innerHTML = icon('search', '#9aa0a6');
    $('#search-clear').innerHTML = icon('close', '#9aa0a6');
    $('#ic-filter').innerHTML = icon('filter', 'currentColor');
    $('#ic-home').innerHTML = icon('home', 'currentColor');
    $('#ic-wish').innerHTML = icon('wish', 'currentColor');
    $('#ic-user').innerHTML = icon('user', 'currentColor');
    $('#ic-wish-plus').innerHTML = icon('plus', '#ffffff');
    if ($('#ic-wish-id')) $('#ic-wish-id').innerHTML = icon('user', 'currentColor');
    $('#ic-wish-empty').innerHTML = icon('wish', '#c3c8ce');
    $('#ic-plus').innerHTML = icon('plus', '#ffffff');
    $('#ic-offline').innerHTML = icon('alert', '#8a7444');
    $('#ic-expire').innerHTML = icon('alert', '#8a7444');
    if ($('#boot-yarn')) $('#boot-yarn').innerHTML = '<span class="boot-mark">食</span>';
    if ($('#empty-art')) $('#empty-art').innerHTML = icon('bowl', '#d8dce0');
    ['form-back', 'detail-back', 'stats-back', 'wish-form-back'].forEach(function (id) {
      var el = $('#' + id);
      if (el) el.innerHTML = icon('back', '#3f464e');
    });
  }

  /* ================= 屏幕切换 ================= */
  var TAB_VIEWS = { list: 'home', wish: 'wish', settings: 'me' };

  function setScreen(view) {
    state.view = view;
    $$('.screen').forEach(function (s) {
      s.classList.toggle('active', s.id === 'screen-' + view);
    });
    var tab = TAB_VIEWS[view] || '';
    var nav = $('#nav');
    if (nav) {
      nav.hidden = !tab;
      $$('.nav-it', nav).forEach(function (b) {
        b.classList.toggle('on', b.id === 'nav-' + tab);
      });
    }
    window.scrollTo(0, 0);
  }

  function renderView() {
    if (state.view === 'list') renderList();
    else if (state.view === 'wish') renderWishList();
    else if (state.view === 'settings') renderSettings();
    else if (state.view === 'stats') renderStats();
    else if (state.view === 'detail') renderDetail();
  }

  function go(view, opts) {
    opts = opts || {};
    setScreen(view);
    if (opts.replace) history.replaceState({ view: view }, '', roomUrl());
    else if (opts.push !== false) history.pushState({ view: view }, '', roomUrl());
  }

  function goBack() {
    if (!state.room) { showGate(); return; }
    if (history.state && history.state.view && history.state.view !== 'list') {
      history.back();
    } else {
      showList();
    }
  }

  /* ================= 云服务到期提醒 ================= */
  function expireRemainDays() {
    var raw = CFG.expireDate;
    if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(String(raw))) return null;
    var d = parseDate(raw);
    if (!d) return null;
    return Math.round((d.getTime() - startOfToday().getTime()) / 86400000);
  }

  function renderExpireBanner() {
    var el = $('#expire-banner');
    if (!el) return;
    var days = expireRemainDays();
    if (days === null || days > 20) {
      el.hidden = true;
      return;
    }
    var text;
    if (days > 0) text = '云服务还有 ' + days + ' 天到期，请导出备份';
    else if (days === 0) text = '云服务今天到期，请导出备份';
    else text = '云服务已到期 ' + Math.abs(days) + ' 天，请导出备份';
    $('#expire-text').textContent = text;
    el.hidden = false;
  }

  function goExportFromBanner() {
    if (!state.room) {
      toast('进入房间后可在设置页导出备份');
      return;
    }
    renderSettings();
    go('settings');
    setTimeout(function () {
      var btn = $('[data-act="export"]');
      if (!btn) return;
      btn.scrollIntoView({ block: 'center', behavior: 'smooth' });
      btn.classList.remove('flash');
      void btn.offsetWidth;
      btn.classList.add('flash');
      setTimeout(function () { btn.classList.remove('flash'); }, 2000);
    }, 80);
  }

  function showGate() {
    if (state.unsub) { state.unsub(); state.unsub = null; }
    state.room = '';
    state.records = [];
    state.recordsSig = '';
    state.query = '';
    state.filters = { category: '', rating: '', time: '' };
    state.wishOwner = '';
    state.wishEditingId = null;
    state.pendingWish = null;
    try { localStorage.removeItem(ROOM_KEY); } catch (err) { /* ignore */ }
    $('#search-input').value = '';
    $('#search-clear').hidden = true;
    $('#join-code').value = '';
    var note = $('#gate-mode-note');
    if (Store.mode === 'cloud') {
      note.textContent = '云端共享模式：' + Store.modeReason;
    } else {
      var prefix = Store.modeReason.indexOf('本地演示模式') >= 0 ? '' : '本地演示模式：';
      note.textContent = prefix + Store.modeReason + '。同一浏览器的多个标签页可用同一房间码模拟共享，不同手机之间不会同步。';
    }
    setScreen('gate');
    history.replaceState({ view: 'gate' }, '', location.pathname);
  }

  function showList(opts) {
    opts = opts || {};
    setScreen('list');
    renderList();
    if (opts.replace) history.replaceState({ view: 'list' }, '', roomUrl());
    else if (opts.push) history.pushState({ view: 'list' }, '', roomUrl());
  }

  /* ================= 房间 ================= */
  function enterRoom(code, opts) {
    opts = opts || {};
    if (!/^\d{6}$/.test(code)) { toast('房间码是 6 位数字'); return; }
    if (state.unsub) { state.unsub(); state.unsub = null; }
    state.room = code;
    try { localStorage.setItem(ROOM_KEY, code); } catch (err) { /* ignore */ }
    state.records = [];
    state.recordsSig = '';
    state.query = '';
    state.filters = { category: '', rating: '', time: '' };
    state.wishOwner = '';
    state.wishEditingId = null;
    state.pendingWish = null;
    $('#search-input').value = '';
    $('#search-clear').hidden = true;
    history.replaceState({ view: 'list' }, '', roomUrl());
    setScreen('list');
    renderList();
    ensureWishOwner();
    state.unsub = Store.subscribe(code, function () { loadRecords(true); });
    loadRecords();
    if (opts.welcome) toast(opts.welcome);
  }

  function createRoom() {
    confirmDialog({
      title: '创建一个新房间？',
      text: '创建后当前设备会进入新房间，要回原来的房间需要房间码或邀请链接；云端数据不会删除。',
      ok: '创建新房间'
    }).then(function (ok) {
      if (!ok) return;
      var code = String(Math.floor(100000 + Math.random() * 900000));
      enterRoom(code, { welcome: '房间已创建，房间码 ' + code });
    });
  }

  /* 菜品作者标记：本机自填，只用于区分谁做的，不做身份验证 */
  function getAuthor() {
    try { return String(localStorage.getItem(AUTHOR_KEY) || '').slice(0, 6); } catch (err) { return ''; }
  }

  function setAuthor(name) {
    try {
      if (name) localStorage.setItem(AUTHOR_KEY, name);
      else localStorage.removeItem(AUTHOR_KEY);
    } catch (err) { /* ignore */ }
  }

  /* 能否删除：本地模式都行；云端模式库权限是「改本人数据」，
     只能按自填的作者标记判断，标了别人名字的记录不给删除入口（老记录没标记就照旧给出，失败时有提示） */
  function canDelete(r) {
    if (Store.mode !== 'cloud') return true;
    if (!r.author) return true;
    var mine = getAuthor();
    return !!mine && r.author === mine;
  }

  function joinRoom() {
    var input = $('#join-code');
    var code = input.value.replace(/\D/g, '');
    if (code.length !== 6) {
      toast('请输入 6 位数字房间码');
      input.focus();
      return;
    }
    /* 本地演示模式：房间就在本机，不用查云端 */
    if (Store.mode !== 'cloud') {
      enterRoom(code, { welcome: '已进入房间 ' + code });
      return;
    }
    if (state.joining) return;
    state.joining = true;
    var btn = $('#btn-join-room');
    if (btn) { btn.disabled = true; btn.textContent = '检查中…'; }
    var reset = function () {
      state.joining = false;
      if (btn) { btn.disabled = false; btn.textContent = '加入'; }
    };
    Promise.resolve(Store.list(code)).then(function (list) {
      reset();
      if (list && list.length) {
        enterRoom(code, { welcome: '已进入房间 ' + code });
        return;
      }
      confirmDialog({
        title: '这个房间还没有记录',
        text: '这个房间还没有记录，确认房间码没输错？',
        ok: '继续进入',
        cancel: '再检查一下'
      }).then(function (ok) {
        if (ok) {
          enterRoom(code, { welcome: '已进入房间 ' + code });
        } else if (input) {
          input.focus();
        }
      });
    }).catch(function () {
      /* 查询失败不拦人：提示一句后照常进入 */
      reset();
      enterRoom(code, { welcome: '网络不稳，没能核对房间码，已先让你进来' });
    });
  }

  function loadRecords(silent) {
    var room = state.room;
    if (!room) return Promise.resolve();
    return Store.list(room).then(function (list) {
      if (state.room !== room) return;
      var sig = list.map(function (r) { return r.id + ':' + (r.updatedAt || 0); }).join('|');
      var changed = sig !== state.recordsSig;
      state.recordsSig = sig;
      state.records = list;
      if (changed && state.view === 'list') renderList();
      else if (changed && state.view === 'wish') renderWishList();
      else if (changed && state.view === 'settings') renderSettings();
      else if (changed && state.view === 'stats') renderStats();
      if (state.view === 'detail') {
        var rec = list.filter(function (r) { return r.id === state.detailId; })[0];
        if (!rec) {
          toast('这条记录已被删除了');
          state.detailId = null;
          showList({ replace: true });
        } else if (changed) {
          renderDetail();
        }
      }
    }).catch(function (err) {
      if (silent) return;
      console.error(err);
      toast('加载失败，请检查网络后重试');
    });
  }

  /* ================= 筛选 ================= */
  function filterCount() {
    var f = state.filters;
    return (f.category ? 1 : 0) + (f.rating ? 1 : 0) + (f.time ? 1 : 0);
  }

  function filterItems() {
    var f = state.filters;
    var out = [];
    if (f.category) out.push({ key: 'category', text: f.category });
    if (f.rating) {
      out.push({ key: 'rating', text: f.rating === 'none' ? '未打分' : RATING[f.rating].label });
    }
    if (f.time) {
      var t = TIME_OPTIONS.filter(function (x) { return x.key === f.time; })[0];
      if (t) out.push({ key: 'time', text: t.label });
    }
    return out;
  }

  function matchesQuery(r) {
    var q = state.query.trim().toLowerCase();
    if (!q) return true;
    var hay = String(r.name || '') + '\n' + String(r.points || '');
    return hay.toLowerCase().indexOf(q) >= 0;
  }

  function matchesFilters(r) {
    var f = state.filters;
    if (f.category && categoryOf(r) !== f.category) return false;
    if (f.rating === 'none') {
      if (RATING[r.rating]) return false;
    } else if (f.rating && r.rating !== f.rating) {
      return false;
    }
    if (f.time && timeKeyOf(r) !== f.time) return false;
    return true;
  }

  function visibleRecords() {
    return recordList().filter(function (r) {
      return matchesQuery(r) && matchesFilters(r);
    }).sort(byDateDesc);
  }

  function renderFilterButton() {
    var n = filterCount();
    var btn = $('#filter-btn');
    if (!btn) return;
    btn.classList.toggle('on', n > 0);
    var badge = $('#filter-badge');
    badge.hidden = n === 0;
    badge.textContent = n;
  }

  function renderFilterChips() {
    var row = $('#filter-chips');
    if (!row) return;
    var items = filterItems();
    if (!items.length) {
      row.hidden = true;
      row.innerHTML = '';
      return;
    }
    row.hidden = false;
    row.innerHTML = items.map(function (it) {
      return '<button class="cchip" data-clear="' + it.key + '" type="button">' + esc(it.text) +
        '<i class="x">×</i></button>';
    }).join('') + '<button class="clear-all" data-clear="all" type="button">清除</button>';
  }

  function renderFilterSheet() {
    var f = state.filters;
    $('#flt-cat').innerHTML = CATEGORIES.map(function (c) {
      return '<button class="pill' + (f.category === c ? ' on' : '') + '" data-fcat="' + esc(c) +
        '" type="button">' + esc(c) + '</button>';
    }).join('');
    var ratings = [['good', '成功'], ['mid', '一般'], ['bad', '翻车'], ['none', '未打分']];
    $('#flt-rating').innerHTML = ratings.map(function (d) {
      return '<button class="cell' + (f.rating === d[0] ? ' on' : '') + '" data-frating="' + d[0] +
        '" type="button">' + d[1] + '</button>';
    }).join('');
    $('#flt-time').innerHTML = TIME_OPTIONS.map(function (t) {
      return '<button class="cell' + (f.time === t.key ? ' on' : '') + '" data-ftime="' + t.key +
        '" type="button">' + t.label + '</button>';
    }).join('');
    updateFilterCount();
  }

  function updateFilterCount() {
    var btn = $('#flt-apply');
    if (btn) btn.textContent = '查看 ' + visibleRecords().length + ' 条';
  }

  /* 组内单选：再点一次取消该组 */
  function toggleFilter(key, value) {
    state.filters[key] = state.filters[key] === value ? '' : value;
    renderList();
  }

  function clearFilter(key) {
    if (key === 'all') state.filters = { category: '', rating: '', time: '' };
    else state.filters[key] = '';
    renderList();
  }

  function openFilterSheet() {
    renderFilterSheet();
    $('#filter-sheet').hidden = false;
  }

  function closeFilterSheet() {
    $('#filter-sheet').hidden = true;
  }

  /* ================= 列表 ================= */
  function byDateDesc(a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return (b.createdAt || 0) - (a.createdAt || 0);
  }

  function cardHTML(r) {
    var meta = RATING[r.rating];
    var photo = r.photoData || r.photoUrl;
    var timeText = timeLabelOf(r);
    var thumbHTML = photo
      ? '<img src="' + esc(photo) + '" alt="" loading="lazy">'
      : '<img class="ph-img" src="assets/placeholder-food.svg" alt="" aria-hidden="true">';
    var metaHTML = '<div class="meta"><span>' + esc(categoryOf(r)) + '</span>' +
      (timeText ? '<span class="dot"></span><span>' + esc(timeText) + '</span>' : '') +
      (r.author ? '<span class="dot"></span><span class="who">' + esc(r.author) + '</span>' : '') +
      '</div>';
    var scoreHTML = meta
      ? '<span class="score ' + meta.tone + '">' + meta.label + '</span>'
      : '<button class="score todo" data-score-id="' + esc(r.id) + '" type="button">去打分</button>';
    return '<article class="card" data-id="' + esc(r.id) + '">' +
      '<div class="info">' +
        '<div class="name-row">' +
          '<div class="name">' + esc(r.name) + '</div>' +
          scoreHTML +
        '</div>' +
        metaHTML + stepsHTML(r.points, 2, 'mini') +
      '</div>' +
      '<div class="thumb">' + thumbHTML + '</div>' +
      '</article>';
  }

  function renderList() {
    var chip = $('#mode-chip');
    if (chip) {
      chip.textContent = Store.mode === 'cloud' ? '云端共享' : '本地演示';
      chip.classList.toggle('cloud', Store.mode === 'cloud');
      chip.setAttribute('title', Store.modeReason || '');
    }

    var all = recordList();
    var counts = { good: 0, mid: 0, bad: 0, none: 0 };
    all.forEach(function (r) {
      if (counts[r.rating] != null) counts[r.rating] += 1;
      else counts.none += 1;
    });
    $('#list-count').textContent = all.length + ' 道菜 · 成功 ' + counts.good + ' 次' +
      (counts.none ? ' · 待打分 ' + counts.none : '');

    renderFilterButton();
    renderFilterChips();
    if (!$('#filter-sheet').hidden) renderFilterSheet();

    $('#sort-note').textContent = '按日期';

    var list = visibleRecords();
    var listEl = $('#record-list');
    var emptyEl = $('#empty-state');

    if (!list.length) {
      listEl.innerHTML = '';
      emptyEl.hidden = false;
      if (!all.length) {
        $('#empty-title').textContent = '还没有记录';
        $('#empty-sub').innerHTML = '点右上角 <b>+</b> 开始记第一道菜';
      } else if (state.query.trim() && filterCount()) {
        $('#empty-title').textContent = '没有符合条件的记录';
        $('#empty-sub').textContent = '搜索和筛选叠在一起了，去掉一个条件看看';
      } else if (state.query.trim()) {
        $('#empty-title').textContent = '没找到这道菜';
        $('#empty-sub').textContent = '换个菜名试试，或清空搜索看看全部记录';
      } else {
        $('#empty-title').textContent = '没有符合条件的记录';
        $('#empty-sub').textContent = '换个筛选条件，或点「清除」看全部';
      }
      $('#section-title').textContent = listTitle();
      $('#sec-count').textContent = '';
      return;
    }

    emptyEl.hidden = true;
    listEl.innerHTML = list.map(function (r) { return cardHTML(r); }).join('');
    $('#section-title').textContent = listTitle();
    $('#sec-count').textContent = list.length + ' 条';
  }

  /* 列表小标题：没有条件时是「我的菜谱」，搜索或筛选生效时是「筛选结果」 */
  function listTitle() {
    return (state.query.trim() || filterCount()) ? '筛选结果' : '我的菜谱';
  }

  function shortLink(url) {
    var s = String(url || '').replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    return s.length > 34 ? s.slice(0, 34) + '…' : s;
  }

  /* ================= 想吃 ================= */
  function wishCardHTML(w) {
    var linkHTML = '';
    if (w.link && /^https?:\/\//i.test(w.link)) {
      linkHTML = '<div class="src">' + icon('link', '#c3c8ce') +
        '<span class="ellipsis">' + esc(shortLink(w.link)) + '</span></div>';
    }
    var noteHTML = w.note ? '<p class="wish-note">' + esc(w.note) + '</p>' : '';
    return '<article class="wish" data-wish="' + esc(w.id) + '">' +
      '<div class="title-row">' +
        '<h2>' + esc(w.name) + '</h2>' +
        '<span class="wish-cat">' + esc(categoryOf(w)) + '</span>' +
      '</div>' +
      linkHTML + noteHTML +
      '<div class="foot">' +
        '<span class="when">' + esc(formatCN(w.date)) + '存 · 还没做过</span>' +
        '<button class="btn-go" data-convert="' + esc(w.id) + '" type="button">去做' +
          icon('chev', 'currentColor') + '</button>' +
      '</div>' +
      '</article>';
  }

  function renderWishList() {
    var list = wishList();
    var hasOwner = !!state.wishOwner;
    var cnt = $('#wish-count');
    if (cnt) cnt.textContent = hasOwner ? list.length + ' 道待做' : '还没设置口令';
    var idText = $('#wish-id-text');
    if (idText) idText.textContent = hasOwner ? '我的想吃' : '设置口令';
    var idChip = $('#wish-id');
    if (idChip) idChip.classList.toggle('on', !hasOwner);
    var note = $('#wish-owner-note');
    if (note) {
      note.textContent = hasOwner
        ? '只显示这个口令的想吃，菜品记录仍和家人共享'
        : '想吃按口令分开存，和房间码不是一回事；先设一个口令再看自己的清单';
    }

    var listEl = $('#wish-list');
    var emptyEl = $('#wish-empty');
    $('#wish-sec').hidden = !list.length;
    if (!list.length) {
      listEl.innerHTML = '';
      emptyEl.hidden = false;
      var title = emptyEl.querySelector('h3');
      var sub = emptyEl.querySelector('p');
      var addBtn = $('#wish-empty-add');
      if (!hasOwner) {
        title.textContent = '先给想吃设个口令';
        sub.textContent = '4–6 位数字，只记在当前设备上；设好之后只看到自己的想吃。';
        addBtn.textContent = '设置口令';
      } else {
        title.textContent = '刷到想做的，先存这里';
        sub.textContent = '只记菜名、分类和链接，不用现在写做法。';
        addBtn.textContent = '存一道想吃';
      }
      return;
    }
    emptyEl.hidden = true;
    listEl.innerHTML = list.map(wishCardHTML).join('');
  }

  function showWish(opts) {
    var replace = !!(opts && opts.replace);
    ensureWishOwner().then(function (owner) {
      renderWishList();
      go('wish', { replace: replace });
      if (!owner) openCodeDialog('set');
    });
  }

  function renderWishCategory() {
    $('#w-category').innerHTML = CATEGORIES.map(function (c) {
      return '<button class="cat' + (state.wishFormCategory === c ? ' on' : '') + '" data-wcat="' + esc(c) +
        '" type="button">' + esc(c) + '</button>';
    }).join('');
  }

  /* ---------- 想吃口令小窗 ---------- */
  function openCodeDialog(mode) {
    state.codeMode = mode === 'switch' ? 'switch' : 'set';
    var has = !!getStoredWishCode(state.room);
    var isSwitch = state.codeMode === 'switch';
    $('#code-title').textContent = isSwitch ? '切换想吃口令' : (has ? '想吃口令' : '设置想吃口令');
    $('#code-text').textContent = isSwitch
      ? '输入另一个 4–6 位数字口令，会切换到那个口令的想吃清单；旧清单不会消失，换回原口令还能看到。'
      : '给「想吃」设一个 4–6 位数字口令，只影响当前设备上看到的想吃清单。它和房间码不是一回事：房间码用于和家人共享菜品记录，口令只用于区分谁存的想吃。';
    $('#code-note').textContent = isSwitch
      ? '口令忘记后只能换新的，旧口令的清单看不到；想吃是界面级分开，不是安全隔离。'
      : '口令只记在当前设备上，忘记只能换新口令，旧清单看不到。';
    $('#code-ok').textContent = isSwitch ? '切换口令' : '保存口令';
    $('#code-input').value = '';
    $('#code-err').textContent = '';
    $('#code-modal').hidden = false;
    setTimeout(function () { $('#code-input').focus(); }, 120);
  }

  function closeCodeDialog() {
    $('#code-modal').hidden = true;
    state.pendingWish = null;
  }

  function submitCode() {
    var code = $('#code-input').value.replace(/\D/g, '');
    if (code.length < 4 || code.length > 6) {
      $('#code-err').textContent = '口令是 4–6 位数字';
      $('#code-input').focus();
      return;
    }
    var room = state.room;
    setStoredWishCode(room, code);
    $('#code-err').textContent = '';
    ownerHash(room, code).then(function (hash) {
      if (state.room !== room) return;
      state.wishOwner = hash;
      $('#code-modal').hidden = true;
      toast('口令已' + (state.codeMode === 'switch' ? '切换' : '设置'));
      if (state.view === 'wish') renderWishList();
      var pending = state.pendingWish;
      state.pendingWish = null;
      if (pending) pending();
    });
  }

  function openWishForm(id) {
    if (!state.wishOwner) {
      state.pendingWish = function () { openWishForm(id); };
      openCodeDialog('set');
      return;
    }
    var w = id ? state.records.filter(function (r) { return r.id === id; })[0] : null;
    state.wishEditingId = w ? w.id : null;
    state.wishFormCategory = w && CATEGORIES.indexOf(w.category) >= 0 ? w.category : '';
    $('#w-name').value = w ? w.name : '';
    $('#w-link').value = w ? (w.link || '') : '';
    $('#w-note').value = w ? (w.note || '') : '';
    $('#w-name-err').textContent = '';
    $('#w-link-err').textContent = '';
    $('#w-name-count').textContent = String(($('#w-name').value || '').length) + '/30';
    $('#btn-delete-wish').hidden = !w;
    renderWishCategory();
    $('#btn-save-wish').textContent = '加入想吃';
    state.wishSnapshot = wishSignature();
    go('wish-form');
    if (!w) setTimeout(function () { $('#w-name').focus(); }, 150);
  }

  /* 想吃表单的未保存判断 + 离开：回想吃页（tab 停在想吃） */
  function wishSignature() {
    return [$('#w-name').value, $('#w-link').value, $('#w-note').value, state.wishFormCategory].join('|');
  }

  /* 离开想吃表单：同样不把表单层留在历史栈里 */
  function leaveWishForm() {
    if (history.state && history.state.view === 'wish-form') { history.back(); return; }
    showWish({ replace: true });
  }

  function cancelWishForm() {
    if (wishSignature() === state.wishSnapshot) { leaveWishForm(); return; }
    confirmDialog({
      title: '改动还没保存',
      text: '确定离开？刚才改的内容会丢掉。',
      ok: '离开',
      cancel: '继续编辑',
      danger: true
    }).then(function (ok) { if (ok) leaveWishForm(); });
  }

  function saveWish() {
    if (state.saving) return;

    var name = $('#w-name').value.trim();
    $('#w-name-err').textContent = '';
    if (!name) {
      $('#w-name-err').textContent = '菜名不能为空';
      toast('先给想吃的菜起个名字');
      $('#w-name').focus();
      return;
    }
    if (name.length > 30) {
      $('#w-name-err').textContent = '菜名最多 30 字';
      return;
    }

    var linkRaw = $('#w-link').value.trim();
    var link = linkRaw;
    var linkInvalid = false;
    if (linkRaw && !/^https?:\/\/\S+$/i.test(linkRaw)) {
      linkInvalid = true;
      link = '';
      $('#w-link-err').textContent = '链接格式不对，可留空';
    } else {
      $('#w-link-err').textContent = '';
    }

    var base = state.wishEditingId
      ? state.records.filter(function (r) { return r.id === state.wishEditingId; })[0]
      : null;
    var record = {
      id: state.wishEditingId || uid(),
      type: TYPE_WISH,
      wishDone: false,
      owner: state.wishOwner,
      name: name,
      link: link,
      note: $('#w-note').value.trim().slice(0, 50),
      points: '',
      category: state.wishFormCategory || '',
      rating: null,
      timeSpent: '',
      date: base ? base.date : todayStr(),
      createdAt: base ? (base.createdAt || Date.now()) : Date.now(),
      updatedAt: Date.now(),
      photoData: null,
      photoFileId: null
    };

    var btn = $('#btn-save-wish');
    state.saving = true;
    btn.disabled = true;
    btn.textContent = '保存中…';
    Store.save(state.room, record).then(function () {
      state.saving = false;
      btn.disabled = false;
      btn.textContent = '加入想吃';
      state.wishEditingId = null;
      toast(linkInvalid ? '链接格式不对，已按留空保存' : '已加入想吃');
      showWish({ replace: true });
      loadRecords();
    }).catch(function (err) {
      console.error(err);
      state.saving = false;
      btn.disabled = false;
      btn.textContent = '加入想吃';
      toast('保存失败，请重试');
    });
  }

  function deleteWish() {
    var id = state.wishEditingId;
    var rec = id ? state.records.filter(function (r) { return r.id === id; })[0] : null;
    if (!rec) return;
    confirmDialog({
      title: '删除这条想吃？',
      text: '删除后不可恢复，之后可以重新存。',
      ok: '确认删除',
      danger: true
    }).then(function (ok) {
      if (!ok) return;
      Store.remove(state.room, id).then(function () {
        state.wishEditingId = null;
        toast('已删除');
        showWish({ replace: true });
        loadRecords();
      }).catch(function (err) {
        console.error(err);
        toast('删除失败，请重试');
      });
    });
  }

  /* 想做 → 记录：只带菜名、分类、链接，做法/评分/用时留空 */
  function convertWish(id) {
    var w = state.records.filter(function (r) { return r.id === id; })[0];
    if (!w) return;
    openForm(null, { fromWish: w });
  }

  /* ================= 详情 ================= */
  function renderDetail() {
    var r = state.records.filter(function (x) { return x.id === state.detailId; })[0];
    if (!r) { showList({ replace: true }); return; }
    var meta = RATING[r.rating];
    var photo = r.photoData || r.photoUrl;
    var steps = stepsOf(r.points);
    var timeText = timeLabelOf(r);
    var html = '';

    /* 封面：有照片用照片，没照片用默认美食占位图 */
    if (photo) {
      html += '<div class="detail-hero img-hero"><img src="' + esc(photo) + '" alt="成品照片"></div>';
    } else {
      html += '<div class="detail-hero img-hero"><img src="assets/placeholder-food-wide.svg" alt=""></div>';
    }

    html += '<div class="detail-head">' +
      '<div class="detail-cat">' + esc(categoryOf(r)) + '</div>' +
      '<h1 class="detail-title">' + esc(r.name) + '</h1>' +
      '<div class="detail-sub">' +
        '<span>' + esc(formatCN(r.date)) + '</span>' +
        (timeText ? '<span class="dot"></span><span>' + esc(timeText) + '</span>' : '') +
        '<span class="dot"></span>' +
        (meta
          ? '<span class="badge ' + meta.cls + '">' + meta.label + '</span>'
          : '<button class="score todo" data-score-id="' + esc(r.id) + '" type="button">饭后打分</button>') +
        (r.author ? '<span class="dot"></span><span class="who-line">分享者：' + esc(r.author) + '</span>' : '') +
      '</div>' +
      '</div>';

    html += '<div class="detail-block"><div class="detail-lbl">做法</div>' +
      (steps.length
        ? '<ol class="steps big">' + steps.map(function (s, i) {
            return '<li class="step"><span class="no">' + (i + 1) + '</span><span class="txt">' + esc(s) + '</span></li>';
          }).join('') + '</ol>'
        : '<div class="points-box muted">还没写做法，点下面的编辑补上。</div>') +
      '</div>';

    /* 来源只保留一行弱化小字 */
    var srcHTML = '';
    if (r.link && /^https?:\/\//i.test(r.link)) {
      srcHTML += '<a class="src-link" href="' + esc(r.link) + '" target="_blank" rel="noopener noreferrer">' +
        icon('link', '#aeb3b9') + '<span>' + esc(sourceLabel(r.link)) + ' · ' + esc(shortLink(r.link)) + '</span></a>';
    }
    if (r.note) {
      srcHTML += '<span class="src-note">' + esc(r.note) + '</span>';
    }
    if (srcHTML) html += '<div class="detail-src">' + srcHTML + '</div>';

    html += '<div class="detail-actions">' +
      '<button class="btn btn-primary" id="detail-score" type="button">' +
        (meta ? '修改评分' : '饭后打分') + '</button>' +
      '<button class="btn btn-ghost" id="detail-edit" type="button">' + icon('edit', '#3f464e') + ' 编辑</button>' +
      '</div>';
    /* 删除只放在详情页；云端模式不用本人的记录不给入口（库权限是「改本人数据」，点了必失败） */
    if (canDelete(r)) {
      html += '<button class="detail-del" id="detail-delete" type="button">删除这道菜</button>';
    } else if (r.author) {
      html += '<p class="detail-del-note">这条是「' + esc(r.author) + '」记的，只有本人能删</p>';
    }

    $('#detail-body').innerHTML = html;
    $('#detail-edit').addEventListener('click', function () { openForm(r.id); });
    var delBtn = $('#detail-delete');
    if (delBtn) delBtn.addEventListener('click', function () { confirmDelete(r); });
    $('#detail-score').addEventListener('click', function () { openScoreSheet(r.id); });
    var inlineScore = $('#detail-body .score.todo');
    if (inlineScore) inlineScore.addEventListener('click', function () { openScoreSheet(r.id); });
  }

  function openDetail(id, opts) {
    state.detailId = id;
    var rec = state.records.filter(function (r) { return r.id === id; })[0];
    if (!rec) return;
    renderDetail();
    go('detail', { replace: !!(opts && opts.replace) });
  }

  /* ================= 饭后打分 ================= */
  function openScoreSheet(id) {
    var rec = state.records.filter(function (r) { return r.id === id; })[0];
    if (!rec) return;
    state.scoreId = id;
    $('#score-title').textContent = '「' + rec.name + '」这次做得怎么样？';
    $('#score-sub').textContent = RATING[rec.rating]
      ? '改一下也行，随时都能调整。'
      : '吃完再打分，也可以先关掉，之后在列表里补。';
    $$('#score-pick .rp').forEach(function (b) {
      b.classList.toggle('on', b.dataset.score === rec.rating);
    });
    $('#score-sheet').hidden = false;
  }

  function closeScoreSheet() {
    $('#score-sheet').hidden = true;
    state.scoreId = null;
  }

  function applyScore(rating) {
    var id = state.scoreId;
    var rec = state.records.filter(function (r) { return r.id === id; })[0];
    if (!rec) { closeScoreSheet(); return; }
    var next = Object.assign({}, rec, { rating: rating, updatedAt: Date.now() });
    closeScoreSheet();
    Store.save(state.room, next).then(function () {
      toast('已记下：' + RATING[rating].label);
      return loadRecords();
    }).catch(function (err) {
      console.error(err);
      toast('打分失败，请重试');
    });
  }

  /* ================= 语音入口：交给输入法自带的语音键（iOS / Android 都走这条） ================= */
  var VOICE_TIP_KEY = 'cooking-voice-tip';

  function voiceTipSeen() {
    try { return localStorage.getItem(VOICE_TIP_KEY) === '1'; } catch (err) { return true; }
  }

  function closeVoiceTip() {
    var tip = $('#voice-tip');
    if (tip) tip.hidden = true;
    try { localStorage.setItem(VOICE_TIP_KEY, '1'); } catch (err) { /* ignore */ }
  }

  /* 点麦克风：聚焦对应输入框（键盘随之弹出、光标落在末尾），第一次顺带说明怎么用 */
  function focusVoiceField(btn) {
    var target = document.getElementById(btn.dataset.voice);
    if (!target) return;
    target.focus();
    if (target.setSelectionRange) {
      try { target.setSelectionRange(target.value.length, target.value.length); } catch (err) { /* ignore */ }
    }
    if (target.scrollIntoView) target.scrollIntoView({ block: 'center' });

    var tip = $('#voice-tip');
    var field = btn.closest('.field');
    if (!tip || !field || voiceTipSeen()) return;
    if (tip.parentNode !== field) field.appendChild(tip);
    tip.hidden = false;
  }

  /* ================= 表单 ================= */
  function openForm(id, opts) {
    opts = opts || {};
    var r = id ? state.records.filter(function (x) { return x.id === id; })[0] : null;
    var wish = opts.fromWish || null;
    state.editingId = r ? r.id : null;
    state.detailId = r ? r.id : state.detailId;
    state.wishSourceId = wish ? wish.id : null;
    /* 记录来源，取消/返回时按「从哪来回哪去」 */
    state.formReturn = wish ? { view: 'wish' }
      : (r ? { view: 'detail', id: r.id } : { view: 'list' });
    state.photoBlob = null;
    state.photoRemoved = false;
    state.photoBusy = false;
    var cat = r ? r.category : (wish ? wish.category : '');
    state.formCategory = cat ? normalizeCategory(cat) : '';
    state.formTime = r ? timeKeyOf(r) : '';
    state.existingPhotoData = r && r.photoData ? r.photoData : null;
    state.existingPhotoFileId = r && r.photoFileId ? r.photoFileId : null;
    state.existingPhotoUrl = r && r.photoUrl ? r.photoUrl : null;
    if (state.photoPreview) { URL.revokeObjectURL(state.photoPreview); }
    state.photoPreview = null;

    $('#form-title').textContent = r ? '编辑这道菜' : '记一道菜';
    $('#f-name').value = r ? r.name : (wish ? wish.name : '');
    $('#f-link').value = r ? (r.link || '') : (wish ? (wish.link || '') : '');
    $('#f-points').value = r ? (r.points || '') : '';
    $('#f-date').value = r ? r.date : todayStr();
    $('#f-date').max = todayStr();
    $('#f-name-err').textContent = '';
    $('#f-link-err').textContent = '';

    updateCounters();
    renderCategoryPick();
    renderTimePick();
    renderPhotoBox();
    state.formSnapshot = formSignature();
    go('form');
  }

  /* 编辑页「取消」：有未保存改动先确认，没改动直接走；回详情页（新建时按原返回逻辑回列表） */
  function formSignature() {
    return [
      $('#f-name').value,
      $('#f-link').value,
      state.formCategory,
      state.formTime,
      $('#f-points').value,
      $('#f-date').value,
      state.photoBlob ? 'photo-new'
        : (state.photoRemoved ? 'photo-none'
          : (state.existingPhotoFileId || state.existingPhotoData ? 'photo-old' : 'photo-empty'))
    ].join('|');
  }

  /* 离开表单：回到来源页，并且不把表单这一层留在历史栈里
     （否则从详情返回时会退回表单，取消→详情→返回→表单 来回出不去） */
  function leaveForm() {
    if (history.state && history.state.view === 'form') { history.back(); return; }
    var back = state.formReturn || { view: 'list' };
    if (back.view === 'detail' && back.id) { openDetail(back.id, { replace: true }); return; }
    if (back.view === 'wish') { showWish({ replace: true }); return; }
    showList({ replace: true });
  }

  function cancelForm() {
    if (formSignature() === state.formSnapshot) { leaveForm(); return; }
    confirmDialog({
      title: '改动还没保存',
      text: '确定离开？刚才改的内容会丢掉。',
      ok: '离开',
      cancel: '继续编辑',
      danger: true
    }).then(function (ok) { if (ok) leaveForm(); });
  }

  function updateCounters() {
    var name = $('#f-name').value;
    var points = $('#f-points').value;
    $('#f-name-count').textContent = name.length + '/30';
    $('#f-points-count').textContent = points.length + '/1000';
    $('#f-name-count').classList.toggle('over', name.length >= 30);
    $('#f-points-count').classList.toggle('over', points.length >= 1000);
  }

  function renderCategoryPick() {
    $('#f-category').innerHTML = CATEGORIES.map(function (c) {
      return '<button class="cat' + (state.formCategory === c ? ' on' : '') + '" data-cat="' + esc(c) +
        '" type="button">' + esc(c) + '</button>';
    }).join('');
  }

  function renderTimePick() {
    $('#f-time').innerHTML = TIME_OPTIONS.map(function (t) {
      return '<button class="cell' + (state.formTime === t.key ? ' on' : '') + '" data-ftime="' + t.key +
        '" type="button">' + t.label + '</button>';
    }).join('');
  }

  function renderPhotoBox() {
    var box = $('#photo-box');
    if (state.photoBusy) {
      box.innerHTML = '<div class="photo-busy">照片压缩中，稍等一下…</div>';
      return;
    }
    var src = state.photoPreview || (state.photoRemoved ? '' : (state.existingPhotoData || state.existingPhotoUrl || ''));
    if (src) {
      box.innerHTML = '<div class="photo-preview">' +
        '<img src="' + esc(src) + '" alt="成品照片预览">' +
        '<div class="row">' +
          '<button class="btn btn-ghost" data-act="change" type="button">重新选择</button>' +
          '<button class="btn btn-danger-ghost" data-act="remove" type="button">删除照片</button>' +
        '</div>' +
        '<p class="hint-sm" style="margin-top:8px;text-align:center">每条最多 1 张，重新选择会替换当前照片</p>' +
        '</div>';
    } else {
      box.innerHTML = '<div class="photo-empty">' +
        '<p>拍一张成品照，下次照着摆盘（选填）</p>' +
        '<div class="row">' +
          '<button class="btn btn-ghost" data-act="camera" type="button">' + icon('camera', '#3f464e') + ' 拍照</button>' +
          '<button class="btn btn-ghost" data-act="album" type="button">' + icon('gallery', '#3f464e') + ' 相册</button>' +
        '</div></div>';
    }
  }

  function loadImage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('图片解码失败'));
      };
      img.src = url;
    });
  }

  function compressImage(file) {
    var maxSide = CFG.photo.maxLongSide;
    var maxBytes = CFG.photo.maxBytes;
    return loadImage(file).then(function (img) {
      var ratio = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
      var w = Math.max(1, Math.round(img.naturalWidth * ratio));
      var h = Math.max(1, Math.round(img.naturalHeight * ratio));
      var canvas = document.createElement('canvas');
      var ctx = canvas.getContext('2d');

      function draw(width, height) {
        canvas.width = width;
        canvas.height = height;
        ctx.fillStyle = '#FFFCF4';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
      }
      function toBlob(quality) {
        return new Promise(function (resolve, reject) {
          canvas.toBlob(function (blob) {
            blob ? resolve(blob) : reject(new Error('压缩失败'));
          }, 'image/jpeg', quality);
        });
      }
      draw(w, h);
      var quality = 0.82;
      var loops = 0;
      function attempt() {
        loops += 1;
        if (loops > 12) return toBlob(quality);
        return toBlob(quality).then(function (blob) {
          if (blob.size <= maxBytes) return blob;
          if (quality > 0.42) {
            quality -= 0.1;
            return attempt();
          }
          var nw = Math.round(canvas.width * 0.85);
          var nh = Math.round(canvas.height * 0.85);
          if (nw < 320 || nh < 320) return blob;
          draw(nw, nh);
          quality = 0.7;
          return attempt();
        });
      }
      return attempt();
    });
  }

  function onPhotoPicked(input) {
    var file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    if (!/^image\//.test(file.type)) {
      toast('请选择图片文件');
      return;
    }
    if (state.photoBusy) return;
    state.photoBusy = true;
    renderPhotoBox();
    compressImage(file).then(function (blob) {
      if (state.photoPreview) URL.revokeObjectURL(state.photoPreview);
      state.photoBlob = blob;
      state.photoPreview = URL.createObjectURL(blob);
      state.photoRemoved = false;
      state.photoBusy = false;
      renderPhotoBox();
      toast('照片已压缩到 ' + Math.max(1, Math.round(blob.size / 1024)) + 'KB');
    }).catch(function (err) {
      console.error(err);
      state.photoBusy = false;
      renderPhotoBox();
      toast('照片处理失败，请换一张试试');
    });
  }

  function saveRecord() {
    if (state.saving) return;

    var name = $('#f-name').value.trim();
    $('#f-name-err').textContent = '';
    if (!name) {
      $('#f-name-err').textContent = '菜名不能为空';
      toast('给这道菜起个名字吧');
      $('#f-name').focus();
      return;
    }
    if (name.length > 30) {
      $('#f-name-err').textContent = '菜名最多 30 字';
      return;
    }

    var linkRaw = $('#f-link').value.trim();
    var link = linkRaw;
    var linkInvalid = false;
    if (linkRaw && !/^https?:\/\/\S+$/i.test(linkRaw)) {
      linkInvalid = true;
      link = '';
      $('#f-link-err').textContent = '链接格式不对，可留空';
    } else {
      $('#f-link-err').textContent = '';
    }

    var points = $('#f-points').value;
    if (points.length > 1000) points = points.slice(0, 1000);

    var date = $('#f-date').value || todayStr();
    var today = todayStr();
    if (date > today) {
      date = today;
      $('#f-date').value = today;
      toast('不能选未来日期，已改成今天');
    }

    if (state.photoBusy) {
      toast('照片还在压缩，稍等一下');
      return;
    }

    var base = state.editingId ? state.records.filter(function (r) { return r.id === state.editingId; })[0] : null;
    var isEdit = !!state.editingId;
    var wishId = state.wishSourceId;
    var record = {
      id: state.editingId || uid(),
      type: TYPE_RECORD,
      wishDone: false,
      name: name,
      link: link,
      note: base && base.note ? base.note : '',
      points: points,
      category: state.formCategory || '',
      timeSpent: state.formTime || '',
      rating: base && RATING[base.rating] ? base.rating : null,
      date: date,
      // 编辑老记录不改作者；新建时写入本机当前名字，没填就不写
      author: isEdit ? (base && base.author ? base.author : '') : getAuthor(),
      createdAt: base ? (base.createdAt || Date.now()) : Date.now(),
      updatedAt: Date.now(),
      photoData: state.photoRemoved ? null : (base && base.photoData ? base.photoData : null),
      photoFileId: state.photoRemoved ? null : (base && base.photoFileId ? base.photoFileId : null)
    };

    var btn = $('#btn-save');
    state.saving = true;
    btn.disabled = true;
    btn.textContent = '保存中…';

    var chain = Promise.resolve();
    if (state.photoBlob) {
      chain = Store.uploadPhoto(state.photoBlob, state.room).then(function (res) {
        record.photoData = res.photoData || null;
        record.photoFileId = res.photoFileId || null;
      });
    }

    chain.then(function () { return Store.save(state.room, record); })
      .then(function () {
        if (!wishId) return null;
        var wish = state.records.filter(function (x) { return x.id === wishId; })[0];
        if (!wish) return null;
        /* 想吃转记录成功后标为「已做」，从待做列表移出 */
        return Store.save(state.room, Object.assign({}, wish, { wishDone: true, updatedAt: Date.now() }));
      })
      .then(function () {
        state.saving = false;
        btn.disabled = false;
        btn.textContent = '保存';
        state.editingId = null;
        state.photoBlob = null;
        state.wishSourceId = null;
        if (state.photoPreview) {
          URL.revokeObjectURL(state.photoPreview);
          state.photoPreview = null;
        }
        toast(linkInvalid ? '链接格式不对，已按留空保存'
          : (wishId ? '已转成记录，想吃里已移出'
            : (isEdit ? '修改已保存' : '记好了，已加入清单')));
        showList({ replace: true });
        loadRecords();
      })
      .catch(function (err) {
        console.error(err);
        state.saving = false;
        btn.disabled = false;
        btn.textContent = '保存';
        toast('保存失败，请重试');
      });
  }

  function confirmDelete(record) {
    confirmDialog({
      title: '删除这道菜？',
      text: '删除后不可恢复，这条记录的菜名、做法和照片会一起删掉。',
      ok: '确认删除',
      danger: true
    }).then(function (ok) {
      if (!ok) return;
      Store.remove(state.room, record.id).then(function () {
        toast('已删除');
        state.detailId = null;
        state.editingId = null;
        showList({ replace: true });
        loadRecords();
      }).catch(function (err) {
        console.error(err);
        toast('删除失败，请重试');
      });
    });
  }

  /* ================= 统计 ================= */
  function statsSummary() {
    var recs = recordList();
    var month = todayStr().slice(0, 7);
    var thisMonth = recs.filter(function (r) { return String(r.date || '').slice(0, 7) === month; });
    var counts = { good: 0, mid: 0, bad: 0 };
    thisMonth.forEach(function (r) {
      if (counts[r.rating] != null) counts[r.rating] += 1;
    });
    var unrated = recs.filter(function (r) { return !RATING[r.rating]; })
      .sort(byDateDesc);
    var cats = {};
    thisMonth.forEach(function (r) {
      var c = categoryOf(r);
      cats[c] = (cats[c] || 0) + 1;
    });
    var catArr = Object.keys(cats).map(function (c) {
      return { name: c, n: cats[c] };
    }).sort(function (a, b) { return b.n - a.n; });
    return {
      total: thisMonth.length,
      counts: counts,
      unrated: unrated,
      cats: catArr
    };
  }

  function openStats() {
    renderStats();
    go('stats');
  }

  function renderStats() {
    var s = statsSummary();
    var c = s.counts;
    var rated = c.good + c.mid + c.bad;
    var pct = function (n) { return rated ? Math.round(n / rated * 100) : 0; };
    var BAR = { ok: '#8fa98f', mid: '#d9c69c', bad: '#c79079' };

    var stack = '';
    if (rated) {
      stack = '<div class="stack">' +
        (c.good ? '<span style="flex:' + c.good + ';background:' + BAR.ok + '"></span>' : '') +
        (c.mid ? '<span style="flex:' + c.mid + ';background:' + BAR.mid + '"></span>' : '') +
        (c.bad ? '<span style="flex:' + c.bad + ';background:' + BAR.bad + '"></span>' : '') +
        '</div>' +
        '<div class="legend">' +
          '<span class="li"><i style="background:' + BAR.ok + '"></i>成功 <b>' + c.good + '</b><em>' + pct(c.good) + '%</em></span>' +
          '<span class="li"><i style="background:' + BAR.mid + '"></i>一般 <b>' + c.mid + '</b><em>' + pct(c.mid) + '%</em></span>' +
          '<span class="li"><i style="background:' + BAR.bad + '"></i>翻车 <b>' + c.bad + '</b><em>' + pct(c.bad) + '%</em></span>' +
        '</div>';
    } else {
      stack = '<p class="stat-empty">本月还没有打过分，先在美食页给做过的菜打个分。</p>';
    }

    var catRows = s.cats.slice(0, 3).map(function (it) {
      var w = s.total ? Math.max(4, Math.round(it.n / s.total * 100)) : 0;
      return '<div class="cat-row">' +
        '<span class="nm">' + esc(it.name) + '</span>' +
        '<div class="track"><span style="width:' + w + '%"></span></div>' +
        '<span class="vv">' + it.n + ' 次</span>' +
        '</div>';
    }).join('') || '<p class="stat-empty">本月还没有正式记录，先去做一道菜。</p>';

    var todoHTML;
    if (s.unrated.length) {
      var dates = s.unrated.slice(0, 2).map(function (r) { return formatCN(r.date); }).join(' · ');
      todoHTML = '<div class="todo-row">' +
        '<span class="row-ico">' + icon('clock', 'currentColor') + '</span>' +
        '<span class="row-main">' +
          '<span class="row-t">' + s.unrated.length + ' 道还没打分</span>' +
          '<span class="row-s">' + esc(dates) + (s.unrated.length > 2 ? ' 等' : '') + '</span>' +
        '</span>' +
        '<button class="go" id="stats-todo" type="button">去打分</button>' +
      '</div>';
    } else {
      todoHTML = '<p class="stat-empty">都打过分了，没有待处理。</p>';
    }

    $('#stats-body').innerHTML = [
      '<div class="stat-label">本月做了</div>',
      '<div class="stat-big"><span class="n">' + s.total + '</span><span class="u">道菜</span></div>',
      stack,
      '<div class="sec" style="padding:24px 0 4px"><div class="l">最常做</div></div>',
      catRows,
      '<div class="sec" style="padding:24px 0 10px"><div class="l">待处理</div>' +
        '<div class="r"><span>不限本月</span></div></div>',
      todoHTML,
      '<p class="stat-note">只统计正式记录；「想吃」里还没做的菜不计入。</p>'
    ].join('');
  }

  /* ================= 我的 / 备份 ================= */
  function renderSettings() {
    var local = Store.mode === 'local';
    var modeBadge = local
      ? '<span class="badge b-mid"><i></i>本地演示模式</span>'
      : '<span class="badge b-ok"><i></i>云端共享模式</span>';
    var hasEnv = !!(CFG.cloudbase && CFG.cloudbase.appEnvId);
    var help = local
      ? '<p class="mode-help">' + esc(Store.modeReason || '') +
        (hasEnv ? '。请检查 Web 安全域名与网络，恢复后重新打开页面会自动连接；' : '。') +
        '同一浏览器的多个标签页可以用同一房间码模拟共享，<b>不同手机之间不会同步</b>。</p>'
      : '<p class="mode-help">' + esc(Store.modeReason || '') + '。房间内家人的新增、修改、删除会在 3 秒内自动刷新。</p>';
    var envText = Store.mode === 'cloud' ? '已连接' : (hasEnv ? '连接失败' : '未开启');
    var s = statsSummary();
    var mineDate = $('#mine-date');
    if (mineDate) mineDate.textContent = formatCN(todayStr());

    $('#settings-body').innerHTML = [
      '<button class="stat-entry" id="stat-entry" type="button">',
        '<span class="row-ico">' + icon('chart', 'currentColor') + '</span>',
        '<span class="row-main">',
          '<span class="num">统计 · 本月 <b>' + s.total + '</b> 道</span>',
          '<span class="sub">成功 ' + s.counts.good + ' · 一般 ' + s.counts.mid +
            ' · 翻车 ' + s.counts.bad + ' · 待打分 ' + s.unrated.length + '</span>',
        '</span>',
        '<span class="chev">' + icon('chev', 'currentColor') + '</span>',
      '</button>',
      '<div class="set-card">',
        '<div class="set-title">当前房间</div>',
        '<div class="room-code">' + esc(state.room) + '</div>',
        '<div class="room-actions">',
          '<button class="btn btn-ghost" data-act="copy" type="button">' + icon('copy', '#3f464e') + ' 复制邀请链接</button>',
          '<button class="btn btn-ghost" data-act="exit" type="button">退出房间</button>',
        '</div>',
        '<p class="hint">房间码是家人的共享凭证，按家庭规模设计（建议不超过 10 人）。退出后当前设备不再记住房间码，要回来需重新输入或点邀请链接，云端数据不删。</p>',
      '</div>',
      '<div class="set-card">',
        '<div class="set-title">我的名字</div>',
        '<div class="author-row">',
          '<input id="author-input" class="input" maxlength="6" autocomplete="off" placeholder="比如 妈妈" value="' + esc(getAuthor()) + '">',
          '<button class="btn btn-ghost" data-act="save-author" type="button">保存</button>',
        '</div>',
        '<p class="hint">当前：' + (getAuthor() ? esc(getAuthor()) : '未设置') +
          '。新建记录会自动带上，最多 6 个字，可留空；只影响之后新建的记录，是自填标记，不做身份验证。</p>',
      '</div>',
      '<div class="set-card">',
        '<div class="set-title">数据模式</div>',
        '<div class="mode-row">' + modeBadge + '<span class="hint-sm">云同步：' + esc(envText) + '</span></div>',
        help,
      '</div>',
      '<div class="set-card">',
        '<div class="set-title">备份</div>',
        '<div class="backup-actions">',
          '<button class="btn btn-ghost" data-act="export" type="button">' + icon('download', '#3f464e') + ' 导出 JSON 备份</button>',
          '<button class="btn btn-ghost" data-act="import" type="button"' + (state.importing ? ' disabled' : '') + '>' +
            icon('upload', '#3f464e') + ' ' + (state.importing ? '导入中…' : '导入 JSON 备份') + '</button>',
        '</div>',
        '<p class="hint">导出的文件只含文字字段，<b>照片不随备份导出</b>。导入按记录 id 去重，已存在的会跳过。</p>',
      '</div>',
      '<div class="set-card">',
        '<div class="set-title">装到手机桌面</div>',
        '<div class="install-steps">iPhone：用 Safari 打开，点「分享」→「添加到主屏幕」。<br>Android：用 Chrome 打开，点右上角菜单 →「添加到主屏幕」。<br>微信里打开时，请先点右上角「在浏览器中打开」。<br>装好后桌面图标显示为「咕嘟小厨房」。</div>',
      '</div>',
      '<p class="foot-note">咕嘟小厨房 v1.0 · 数据保存在' + (local ? '本机浏览器' : '腾讯云开发') + '</p>'
    ].join('');
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        ok ? resolve() : reject(new Error('copy failed'));
      } catch (err) { reject(err); }
    });
  }

  function copyInvite() {
    var url = location.origin + location.pathname + '?room=' + state.room;
    copyText(url).then(function () {
      toast('房间链接已复制，发给家人吧');
    }).catch(function () {
      toast('复制失败，可手动复制地址栏链接');
    });
  }

  function saveAuthorFromInput() {
    var input = $('#author-input');
    var name = (input ? input.value : '').replace(/\s+/g, '').slice(0, 6);
    setAuthor(name);
    renderSettings();
    toast(name ? '已保存名字：' + name : '已清空名字，新建记录不再带作者');
  }

  function exitRoom() {
    confirmDialog({
      title: '退出这个房间？',
      text: '退出后当前设备不再记住房间码，要回来需要重新输入房间码或点邀请链接；云端记录不会删除。',
      ok: '退出房间',
      danger: true
    }).then(function (ok) {
      if (ok) showGate();
    });
  }

  function exportBackup() {
    if (!state.records.length) {
      toast('这个房间还没有记录');
      return;
    }
    var payload = {
      app: 'cooking-review',
      version: 1,
      room: state.room,
      exportedAt: new Date().toISOString(),
      photoIncluded: false,
      records: state.records.map(function (r) {
        return {
          id: r.id,
          type: r.type === TYPE_WISH ? TYPE_WISH : TYPE_RECORD,
          wishDone: !!r.wishDone,
          owner: r.owner || '',
          name: r.name,
          link: r.link || '',
          note: r.note || '',
          points: r.points || '',
          category: categoryOf(r),
          timeSpent: timeKeyOf(r),
          author: r.author || '',
          rating: r.rating || null,
          date: r.date,
          hasPhoto: !!(r.photoData || r.photoFileId || r.photoUrl),
          createdAt: r.createdAt || 0,
          updatedAt: r.updatedAt || 0
        };
      })
    };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'cooking-backup-' + todayStr().replace(/-/g, '') + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1200);
    toast('已导出备份，照片不随备份导出');
  }

  function normalizeImported(raw) {
    var rating = ['good', 'mid', 'bad'].indexOf(raw.rating) >= 0 ? raw.rating : null;
    var date = typeof raw.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : todayStr();
    var category = normalizeCategory(raw.category);
    return {
      id: String(raw.id),
      type: raw.type === TYPE_WISH ? TYPE_WISH : TYPE_RECORD,
      wishDone: !!raw.wishDone,
      owner: typeof raw.owner === 'string' ? raw.owner.slice(0, 64) : '',
      author: typeof raw.author === 'string' ? raw.author.slice(0, 6) : '',
      name: String(raw.name).trim().slice(0, 30),
      link: typeof raw.link === 'string' && /^https?:\/\//i.test(raw.link) ? raw.link : '',
      note: typeof raw.note === 'string' ? raw.note.slice(0, 50) : '',
      points: typeof raw.points === 'string' ? raw.points.slice(0, 1000) : '',
      category: category,
      timeSpent: timeKeyOf(raw),
      rating: rating,
      date: date,
      photoData: null,
      photoFileId: null,
      createdAt: Number(raw.createdAt) || Date.now(),
      updatedAt: Date.now()
    };
  }

  function readText(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(String(fr.result)); };
      fr.onerror = function () { reject(fr.error || new Error('读取失败')); };
      fr.readAsText(file);
    });
  }

  function importBackup(file) {
    if (!file || state.importing) return;
    state.importing = true;
    renderSettings();

    readText(file).then(function (text) {
      var data;
      try { data = JSON.parse(text); } catch (err) { throw new Error('format'); }
      if (!data || !Array.isArray(data.records)) throw new Error('format');
      var valid = data.records.every(function (r) {
        return r && typeof r === 'object' && typeof r.id === 'string' && r.id && typeof r.name === 'string' && r.name.trim();
      });
      if (!valid) throw new Error('format');

      var existing = {};
      state.records.forEach(function (r) { existing[r.id] = true; });
      var seen = {};
      var jobs = [];
      var skipped = 0;
      data.records.forEach(function (raw) {
        if (existing[raw.id] || seen[raw.id]) { skipped += 1; return; }
        seen[raw.id] = true;
        jobs.push(normalizeImported(raw));
      });
      var added = 0;
      return jobs.reduce(function (p, rec) {
        return p.then(function () {
          return Store.save(state.room, rec).then(function () { added += 1; });
        });
      }, Promise.resolve()).then(function () {
        return { added: added, skipped: skipped };
      });
    }).then(function (res) {
      return loadRecords().then(function () {
        state.importing = false;
        if (state.view === 'settings') renderSettings();
        toast('新增 ' + res.added + ' 条，跳过 ' + res.skipped + ' 条');
      });
    }).catch(function (err) {
      var isFormat = err && err.message === 'format';
      if (!isFormat) console.error(err);
      state.importing = false;
      if (state.view === 'settings') renderSettings();
      toast(isFormat ? '文件格式不正确' : '导入失败，请重试');
    });
  }

  /* ================= 弹窗 ================= */
  function confirmDialog(opts) {
    $('#modal-title').textContent = opts.title || '确认';
    $('#modal-text').textContent = opts.text || '';
    var okBtn = $('#modal-ok');
    okBtn.textContent = opts.ok || '确认';
    okBtn.className = 'btn ' + (opts.danger ? 'btn-danger' : 'btn-primary');
    $('#modal-cancel').textContent = opts.cancel || '取消';
    $('#modal').hidden = false;
    return new Promise(function (resolve) { state.modalResolve = resolve; });
  }

  function closeModal(result) {
    if ($('#modal').hidden) return;
    $('#modal').hidden = true;
    var resolve = state.modalResolve;
    state.modalResolve = null;
    if (resolve) resolve(result);
  }

  /* ================= 事件绑定 ================= */
  function bindEvents() {
    $('#btn-create-room').addEventListener('click', createRoom);
    $('#btn-join-room').addEventListener('click', joinRoom);
    $('#join-code').addEventListener('input', function () {
      this.value = this.value.replace(/\D/g, '').slice(0, 6);
    });
    $('#join-code').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') joinRoom();
    });

    $('#search-input').addEventListener('input', function () {
      state.query = this.value;
      $('#search-clear').hidden = !this.value;
      renderList();
    });
    $('#search-clear').addEventListener('click', function () {
      state.query = '';
      $('#search-input').value = '';
      this.hidden = true;
      renderList();
      $('#search-input').focus();
    });

    /* 单入口筛选：按钮 / 条件胶囊 / 弹层 */
    $('#filter-btn').addEventListener('click', openFilterSheet);
    $('#filter-close').addEventListener('click', closeFilterSheet);
    $('#filter-mask').addEventListener('click', closeFilterSheet);
    $('#flt-apply').addEventListener('click', closeFilterSheet);
    $('#filter-chips').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-clear]');
      if (b) clearFilter(b.dataset.clear);
    });
    $('#flt-cat').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-fcat]');
      if (b) toggleFilter('category', b.dataset.fcat);
    });
    $('#flt-rating').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-frating]');
      if (b) toggleFilter('rating', b.dataset.frating);
    });
    $('#flt-time').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-ftime]');
      if (b) toggleFilter('time', b.dataset.ftime);
    });

    $('#record-list').addEventListener('click', function (ev) {
      var scoreBtn = ev.target.closest('[data-score-id]');
      if (scoreBtn) {
        openScoreSheet(scoreBtn.dataset.scoreId);
        return;
      }
      var card = ev.target.closest('.card');
      if (card && card.dataset.id) openDetail(card.dataset.id);
    });

    $('#fab').addEventListener('click', function () { openForm(null); });
    $('#nav-home').addEventListener('click', function () { showList(); });
    $('#nav-wish').addEventListener('click', function () { showWish(); });
    $('#nav-me').addEventListener('click', function () { renderSettings(); go('settings'); });
    $('#mode-chip').addEventListener('click', function () { renderSettings(); go('settings'); });

    /* 想吃 */
    $('#wish-add').addEventListener('click', function () { openWishForm(null); });
    $('#wish-empty-add').addEventListener('click', function () { openWishForm(null); });
    $('#wish-list').addEventListener('click', function (ev) {
      var goBtn = ev.target.closest('[data-convert]');
      if (goBtn) {
        convertWish(goBtn.dataset.convert);
        return;
      }
      var card = ev.target.closest('[data-wish]');
      if (card) openWishForm(card.dataset.wish);
    });
    $('#w-category').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-wcat]');
      if (!b) return;
      state.wishFormCategory = b.dataset.wcat;
      renderWishCategory();
    });
    $('#w-name').addEventListener('input', function () {
      $('#w-name-count').textContent = this.value.length + '/30';
    });
    $('#w-link').addEventListener('input', function () {
      $('#w-link-err').textContent = '';
    });
    $('#btn-save-wish').addEventListener('click', saveWish);
    $('#btn-cancel-wish').addEventListener('click', cancelWishForm);
    $('#btn-delete-wish').addEventListener('click', deleteWish);
    $('#wish-form-back').addEventListener('click', cancelWishForm);
    $('#wish-id').addEventListener('click', function () {
      openCodeDialog(getStoredWishCode(state.room) ? 'switch' : 'set');
    });
    $('#code-ok').addEventListener('click', submitCode);
    $('#code-cancel').addEventListener('click', closeCodeDialog);
    $('#code-mask').addEventListener('click', closeCodeDialog);
    $('#code-input').addEventListener('input', function () {
      this.value = this.value.replace(/\D/g, '').slice(0, 6);
      $('#code-err').textContent = '';
    });
    $('#code-input').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') submitCode();
    });

    $('#form-back').addEventListener('click', cancelForm);
    $('#detail-back').addEventListener('click', function () { showList({ replace: true }); });
    $('#stats-back').addEventListener('click', goBack);

    ['f-name', 'f-points'].forEach(function (id) {
      $('#' + id).addEventListener('input', updateCounters);
    });
    $('#f-link').addEventListener('input', function () {
      $('#f-link-err').textContent = '';
    });
    $('#f-category').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-cat]');
      if (!b) return;
      state.formCategory = b.dataset.cat;
      renderCategoryPick();
    });
    $('#f-time').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-ftime]');
      if (!b) return;
      state.formTime = state.formTime === b.dataset.ftime ? '' : b.dataset.ftime;
      renderTimePick();
    });
    /* 语音入口：记一道菜与想吃两个表单共用同一套「聚焦输入框 + 一次性引导」 */
    document.addEventListener('click', function (ev) {
      var mic = ev.target.closest('.mic');
      if (mic) { focusVoiceField(mic); return; }
      if (ev.target.closest('#voice-tip-ok')) closeVoiceTip();
    });

    $('#score-pick').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-score]');
      if (b) applyScore(b.dataset.score);
    });
    $('#score-cancel').addEventListener('click', closeScoreSheet);
    $('#score-mask').addEventListener('click', closeScoreSheet);

    $('#btn-save').addEventListener('click', saveRecord);
    $('#btn-cancel-form').addEventListener('click', cancelForm);

    $('#photo-box').addEventListener('click', function (ev) {
      var b = ev.target.closest('button[data-act]');
      if (!b) return;
      var act = b.dataset.act;
      if (act === 'camera') $('#file-camera').click();
      if (act === 'album') $('#file-album').click();
      if (act === 'change') $('#file-album').click();
      if (act === 'remove') {
        state.photoBlob = null;
        state.photoRemoved = true;
        if (state.photoPreview) { URL.revokeObjectURL(state.photoPreview); state.photoPreview = null; }
        renderPhotoBox();
        toast('照片已移除');
      }
    });
    $('#file-camera').addEventListener('change', function () { onPhotoPicked(this); });
    $('#file-album').addEventListener('change', function () { onPhotoPicked(this); });

    $('#settings-body').addEventListener('click', function (ev) {
      if (ev.target.closest('#stat-entry')) { openStats(); return; }
      var b = ev.target.closest('[data-act]');
      if (!b) return;
      var act = b.dataset.act;
      if (act === 'copy') copyInvite();
      if (act === 'save-author') saveAuthorFromInput();
      if (act === 'exit') exitRoom();
      if (act === 'export') exportBackup();
      if (act === 'import' && !state.importing) $('#file-import').click();
    });
    $('#settings-body').addEventListener('input', function (ev) {
      if (ev.target.id !== 'author-input') return;
      var v = ev.target.value.replace(/\s+/g, '');
      if (v.length > 6) v = v.slice(0, 6);
      if (v !== ev.target.value) ev.target.value = v;
    });
    $('#settings-body').addEventListener('keydown', function (ev) {
      if (ev.target.id !== 'author-input') return;
      if (ev.key !== 'Enter') return;
      ev.preventDefault();
      saveAuthorFromInput();
    });
    $('#stats-body').addEventListener('click', function (ev) {
      if (!ev.target.closest('#stats-todo')) return;
      state.filters = { category: '', rating: 'none', time: '' };
      showList();
    });
    $('#file-import').addEventListener('change', function () {
      var file = this.files && this.files[0];
      this.value = '';
      if (file) importBackup(file);
    });

    $('#modal-cancel').addEventListener('click', function () { closeModal(false); });
    $('#modal-ok').addEventListener('click', function () { closeModal(true); });
    $('#modal-mask').addEventListener('click', function () { closeModal(false); });
    document.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Escape') return;
      if (!$('#code-modal').hidden) { closeCodeDialog(); return; }
      if (!$('#filter-sheet').hidden) { closeFilterSheet(); return; }
      if (!$('#score-sheet').hidden) { closeScoreSheet(); return; }
      if (!$('#modal').hidden) closeModal(false);
    });

    $('#offline-retry').addEventListener('click', function () {
      if (state.view === 'boot') { location.reload(); return; }
      if (!navigator.onLine) {
        toast('还没连上网，检查一下 Wi-Fi 或流量');
        return;
      }
      location.reload();
    });
    $('#expire-banner').addEventListener('click', goExportFromBanner);
    window.addEventListener('online', updateOnline);
    window.addEventListener('offline', updateOnline);

    window.addEventListener('popstate', function (ev) {
      var v = (ev.state && ev.state.view) || 'list';
      if (v === 'gate' || !state.room) {
        if (state.room) { showGate(); } else { setScreen('gate'); }
        return;
      }
      if (['list', 'wish', 'settings', 'stats', 'detail', 'form', 'wish-form'].indexOf(v) === -1) v = 'list';
      setScreen(v);
      renderView();
    });
  }

  var everOffline = false;
  function updateOnline() {
    var offline = !navigator.onLine;
    var banner = $('#offline-banner');
    if (offline) {
      everOffline = true;
      banner.hidden = false;
      $('.offline-text').textContent = '网络有点慢，请重试';
      return;
    }
    if (everOffline) {
      banner.hidden = false;
      $('.offline-text').textContent = '网络回来了，点重试刷新';
      return;
    }
    banner.hidden = true;
  }

  /* ================= 启动 ================= */
  function boot() {
    initIcons();
    bindEvents();
    updateOnline();
    renderExpireBanner();
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) renderExpireBanner();
    });

    Store.init().then(function (mode) {
      if (mode === 'local' && CFG.cloudbase && CFG.cloudbase.appEnvId) {
        toast('云端连接失败，已切换到本地演示模式');
      }
      var urlRoom = getRoomFromUrl();
      var saved = '';
      try { saved = localStorage.getItem(ROOM_KEY) || ''; } catch (err) { saved = ''; }
      if (urlRoom) { enterRoom(urlRoom); return; }
      if (/^\d{6}$/.test(saved)) { enterRoom(saved); return; }
      showGate();
    }).catch(function (err) {
      console.error(err);
      $('#gate-mode-note').textContent = '本地数据不可用，请退出无痕模式后重试。';
      setScreen('gate');
    });

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js', { scope: './' }).catch(function (err) {
          console.warn('Service Worker 注册失败', err);
        });
      });
    }
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
