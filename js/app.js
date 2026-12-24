/* 做菜复盘 · 奶油毛线小厨房 —— 交互与页面逻辑 */
(function () {
  'use strict';

  var CFG = window.APP_CONFIG || {};
  var ROOM_KEY = 'cooking-room';
  var RATING = {
    good: { label: '成功', cls: 'b-ok', order: 0 },
    mid: { label: '一般', cls: 'b-mid', order: 1 },
    bad: { label: '翻车', cls: 'b-bad', order: 2 }
  };

  var state = {
    view: 'boot',
    room: '',
    records: [],
    recordsSig: '',
    query: '',
    rating: 'all',
    days: 'all',
    editingId: null,
    detailId: null,
    formRating: 'mid',
    photoBlob: null,
    photoPreview: null,
    photoRemoved: false,
    existingPhotoData: null,
    existingPhotoFileId: null,
    existingPhotoUrl: null,
    photoBusy: false,
    saving: false,
    importing: false,
    unsub: null,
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

  /* ================= 像素画 ================= */
  var ART = {
    tomatoEgg: { colors: { r: '#E2604C', R: '#BE4332', y: '#F8C95F', Y: '#DFA93F' }, rows: [
      '................', '................', '................', '.....rr...yy....',
      '....rrrr.yyyy...', '...rrrRrryyy....', '....rrryyyy.....', '...yyyyrrrr.....',
      '..yyyyyrrrry....', '...yyyyyyy......', '....yyyyy.......', '................',
      '................', '................', '................', '................'
    ] },
    colaWing: { colors: { b: '#8B5A3C', B: '#6A4029', h: '#C68A5C' }, rows: [
      '................', '................', '................', '......bbbb......',
      '.....bbbbbb.....', '....bbhhbbbb....', '...bbhhbbbbbb...', '..bbbbbbbbbbbb..',
      '..bbbbbBbbbbbb..', '...bbbbbbbbbb...', '....bbbbbbbb....', '.....bbbbbb.....',
      '......bbbb......', '................', '................', '................'
    ] },
    broccoli: { colors: { g: '#7FA968', G: '#5C854B', l: '#AECE94', s: '#D9C69B' }, rows: [
      '................', '................', '....ggg..ggg....', '...gggggggggg...',
      '..gGggglggggGg..', '..gggggggggggg..', '...gggggggggg...', '....gggggggg....',
      '.....gggggg.....', '......ssss......', '......ssss......', '......ssss......',
      '.......ss.......', '................', '................', '................'
    ] },
    ribs: { colors: { b: '#A95340', B: '#7C382A', w: '#F7EADC', h: '#C7795C' }, rows: [
      '................', '................', '................', '..ww.......ww...',
      '.wbbw.....wbbw..', '..bbbbbbbbbbb...', '.bbhbbbBBbbbbb..', '.bbbbbbbbbbbb...',
      '..bbbbbbbbbbb...', '...bbbbbbbbb....', '....bbbbbbb.....', '.....bbbbb......',
      '................', '................', '................', '................'
    ] },
    pot: { colors: { k: '#6B4B36', K: '#8E6647', s: '#E7C7A3' }, rows: [
      '................', '......s..s......', '.....s....s.....', '......s..s......',
      '.....s....s.....', '................', '......kkkk......', '....kkKKKKkk....',
      '....kKKKKKKk....', '....kKKKKKKk....', '....kKKKKKKk....', '...kkKkkkkKkk...',
      '....kkkkkkkk....', '................', '................', '................'
    ] },
    yarn: { colors: { y: '#F0B07E', Y: '#D98F60' }, rows: [
      '................', '.....YYYYYY.....', '...YYyyyyyyYY...', '..YyyYYyyYYyyY..',
      '..YyyYYyyYYyyY..', '.YyyyYYyyYYyyyyY', '.YyyyyyyyyyyyyyY', '.YyYYyyyyyyYYyyY',
      '.YyYYyyyyyyYYyyY', '.YyyyyyyyyyyyyyY', '..YyyYYyyYYyyY..', '..YyyYYyyYYyyY..',
      '...YYyyyyyyYY...', '.....YYYYYY.....', '................', '................'
    ] },
    note: { colors: { m: '#E4826A', w: '#FFFDF6', p: '#C9AE92' }, rows: [
      '................', '....mmmm........', '...mmmmmm.......', '....mmmm........',
      '................', '...wwwwwwwwww...', '...wwwwwwwwww...', '...wwppppwwww...',
      '...wwwwwwwwww...', '...wwppppppww...', '...wwwwwwwwww...', '...wwpppwwwww...',
      '...wwwwwwwwww...', '...wwwwwwwwww...', '................', '................'
    ] }
  };

  function artSVG(name, px) {
    var d = ART[name];
    if (!d) return '';
    var w = d.rows[0].length;
    var h = d.rows.length;
    var rects = '';
    d.rows.forEach(function (row, y) {
      row.split('').forEach(function (ch, x) {
        if (ch === '.') return;
        var c = d.colors[ch];
        if (c) rects += '<rect x="' + x + '" y="' + y + '" width="1" height="1" fill="' + c + '"/>';
      });
    });
    return '<svg width="' + (w * px) + '" height="' + (h * px) + '" viewBox="0 0 ' + w + ' ' + h +
      '" shape-rendering="crispEdges" aria-hidden="true">' + rects + '</svg>';
  }

  var ICON = {
    search: [
      '............', '...####.....', '..#....#....', '..#....#....', '..#....#....', '...####.....',
      '......##....', '.......##...', '........##..', '.........##.', '............', '............'
    ],
    close: [
      '............', '..##....##..', '...##..##...', '....####....', '.....##.....', '....####....',
      '...##..##...', '..##....##..', '............', '............', '............', '............'
    ],
    home: [
      '............', '......#.....', '....#####...', '...#######..', '..#########.', '.#########..',
      '....#...#...', '....#...#...', '....#...#...', '............', '............', '............'
    ],
    user: [
      '............', '....####....', '...######...', '...######...', '....####....', '............',
      '...######...', '..########..', '.###....###.', '............', '............', '............'
    ],
    plus: [
      '............', '....###.....', '....###.....', '....###.....', '.##########.', '.##########.',
      '....###.....', '....###.....', '....###.....', '............', '............', '............'
    ],
    back: [
      '............', '.....##.....', '....##......', '...##.......', '..##........', '..##........',
      '...##.......', '....##......', '.....##.....', '............', '............', '............'
    ],
    trash: [
      '............', '....####....', '..########..', '............', '..##.##.##..', '..##.##.##..',
      '..##.##.##..', '..##.##.##..', '...######...', '............', '............', '............'
    ],
    edit: [
      '............', '........###.', '.......####.', '......####..', '.....####...', '....####....',
      '...####.....', '..####......', '.####.......', '.###........', '............', '............'
    ],
    camera: [
      '............', '.....##.....', '..########..', '.##########.', '.##......##.', '.##..##..##.',
      '.##..##..##.', '.##......##.', '.##########.', '............', '............', '............'
    ],
    gallery: [
      '............', '..########..', '..#......#..', '..#..#...#..', '..#.###..#..', '..#....#.#..',
      '..#......#..', '..########..', '............', '............', '............', '............'
    ],
    copy: [
      '............', '...######...', '...#....#...', '...#....#...', '.######..#..', '.#....#..#..',
      '.#....####..', '.#....#.....', '.#....#.....', '.######.....', '............', '............'
    ],
    download: [
      '............', '.....##.....', '.....##.....', '.....##.....', '...####.....', '..######....',
      '.########...', '.....##.....', '............', '..########..', '............', '............'
    ],
    upload: [
      '............', '..########..', '............', '.....##.....', '.########...', '..######....',
      '...####.....', '.....##.....', '.....##.....', '.....##.....', '............', '............'
    ],
    link: [
      '............', '..........#.', '.........##.', '........#.#.', '.......#..#.', '......#...#.',
      '.....#......', '....#.......', '...#........', '............', '............', '............'
    ],
    alert: [
      '............', '...######...', '..#......#..', '..#..##..#..', '..#..##..#..', '..#..##..#..',
      '..#......#..', '..#..##..#..', '...######...', '............', '............', '............'
    ],
    check: [
      '............', '.........##.', '........###.', '.......###..', '..##..###...', '..###.###...',
      '...#####....', '....###.....', '.....#......', '............', '............', '............'
    ]
  };

  function icon(name, color, px) {
    var rows = ICON[name];
    if (!rows) return '';
    var w = 0;
    rows.forEach(function (r) { if (r.length > w) w = r.length; });
    var rects = '';
    rows.forEach(function (row, y) {
      row.split('').forEach(function (ch, x) {
        if (ch === '#') rects += '<rect x="' + x + '" y="' + y + '" width="1" height="1"/>';
      });
    });
    return '<svg width="' + (w * px) + '" height="' + (rows.length * px) + '" viewBox="0 0 ' + w + ' ' +
      rows.length + '" shape-rendering="crispEdges" fill="' + color + '" aria-hidden="true">' + rects + '</svg>';
  }

  function avatarSVG() {
    return '<svg width="32" height="32" viewBox="0 0 34 34" fill="none" aria-hidden="true">' +
      '<circle cx="17" cy="17" r="14" fill="#F4C495"/>' +
      '<circle cx="17" cy="17" r="14" stroke="#E4A876" stroke-width="2"/>' +
      '<path d="M6 12c8 3 14 10 16 17M10 5c5 5 12 12 16 17M5 20c7-1 15-6 21-12" stroke="#FFF6E6" stroke-width="2.4" stroke-linecap="round"/>' +
      '<path d="M28 28l6 6" stroke="#C9654F" stroke-width="3" stroke-linecap="round"/>' +
      '</svg>';
  }

  var PLACEHOLDER = [
    { art: 'tomatoEgg', bg: '#FBE3D4' },
    { art: 'colaWing', bg: '#EFE1CE' },
    { art: 'broccoli', bg: '#E3EBD6' },
    { art: 'ribs', bg: '#F6DCCF' },
    { art: 'pot', bg: '#F4EEDD' }
  ];
  function placeholderFor(name) {
    var hash = 0;
    String(name || '').split('').forEach(function (ch) { hash += ch.charCodeAt(0); });
    return PLACEHOLDER[Math.abs(hash) % PLACEHOLDER.length];
  }

  function initIcons() {
    $('#ic-search').innerHTML = icon('search', '#A98E76', 1.45);
    $('#search-clear').innerHTML = icon('close', '#A98E76', 1.15);
    $('#ic-home').innerHTML = icon('home', '#C9654F', 1.7);
    $('#ic-user').innerHTML = icon('user', '#AE9781', 1.7);
    $('#ic-plus').innerHTML = icon('plus', '#FFF6E8', 2.1);
    $('#ic-offline').innerHTML = icon('alert', '#8E6C2C', 1.2);
    $('#ic-expire').innerHTML = icon('alert', '#8E6C2C', 1.2);
    $('#avatar').innerHTML = avatarSVG();
    $('#boot-yarn').innerHTML = artSVG('yarn', 6);
    $('#gate-art').innerHTML = artSVG('pot', 7);
    $('#empty-art').innerHTML = artSVG('yarn', 5);
    ['form-back', 'detail-back', 'settings-back'].forEach(function (id) {
      var el = $('#' + id);
      if (el) el.innerHTML = icon('back', '#8B7360', 1.55);
    });
  }

  /* ================= 屏幕切换 ================= */
  function setScreen(view) {
    state.view = view;
    $$('.screen').forEach(function (s) {
      s.classList.toggle('active', s.id === 'screen-' + view);
    });
    window.scrollTo(0, 0);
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
    state.rating = 'all';
    state.days = 'all';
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
    state.rating = 'all';
    state.days = 'all';
    $('#search-input').value = '';
    $('#search-clear').hidden = true;
    history.replaceState({ view: 'list' }, '', roomUrl());
    setScreen('list');
    renderList();
    state.unsub = Store.subscribe(code, function () { loadRecords(true); });
    loadRecords();
    if (opts.welcome) toast(opts.welcome);
  }

  function createRoom() {
    var code = String(Math.floor(100000 + Math.random() * 900000));
    enterRoom(code, { welcome: '房间已创建，房间码 ' + code });
  }

  function joinRoom() {
    var input = $('#join-code');
    var code = input.value.replace(/\D/g, '');
    if (code.length !== 6) {
      toast('请输入 6 位数字房间码');
      input.focus();
      return;
    }
    enterRoom(code, { welcome: '已进入房间 ' + code });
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
      if (state.view === 'list' && changed) renderList();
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

  /* ================= 列表 ================= */
  function isFiltering() {
    return !!state.query.trim() || state.rating !== 'all' || state.days !== 'all';
  }

  function byDateDesc(a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return (b.createdAt || 0) - (a.createdAt || 0);
  }

  function visibleRecords() {
    var q = state.query.trim().toLowerCase();
    var maxAge = state.days === '7' ? 7 : (state.days === '30' ? 30 : null);
    var today = startOfToday();
    var list = state.records.filter(function (r) {
      if (q && String(r.name || '').toLowerCase().indexOf(q) === -1) return false;
      if (state.rating !== 'all' && r.rating !== state.rating) return false;
      if (maxAge !== null) {
        var d = parseDate(r.date);
        if (!d) return false;
        var diff = Math.floor((today.getTime() - d.getTime()) / 86400000);
        if (diff < 0 || diff >= maxAge) return false;
      }
      return true;
    });
    if (isFiltering()) {
      return list.sort(function (a, b) {
        var ra = RATING[a.rating] ? RATING[a.rating].order : 9;
        var rb = RATING[b.rating] ? RATING[b.rating].order : 9;
        if (ra !== rb) return ra - rb;
        return byDateDesc(a, b);
      });
    }
    return list.sort(byDateDesc);
  }

  function cardHTML(r) {
    var meta = RATING[r.rating] || RATING.mid;
    var photo = r.photoData || r.photoUrl;
    var ph = placeholderFor(r.name);
    var photoHTML = photo
      ? '<img src="' + esc(photo) + '" alt="" loading="lazy">'
      : artSVG(ph.art, 3);
    var noteHTML = r.note ? '<div class="note">' + esc(r.note) + '</div>' : '';
    var pointsHTML = r.points ? '<div class="points">' + esc(r.points) + '</div>' : '';
    return '<article class="card" data-id="' + esc(r.id) + '">' +
      '<div class="photo" style="background:' + ph.bg + '">' + photoHTML + '</div>' +
      '<div class="info">' +
        '<div class="name">' + esc(r.name) + '</div>' +
        '<div class="meta">' + esc(formatCN(r.date)) + '</div>' +
        noteHTML + pointsHTML +
      '</div>' +
      '<span class="badge ' + meta.cls + '"><i></i>' + meta.label + '</span>' +
      '</article>';
  }

  function renderList() {
    var chip = $('#mode-chip');
    chip.textContent = Store.mode === 'cloud' ? '云端共享' : '本地演示';
    chip.classList.toggle('cloud', Store.mode === 'cloud');
    chip.setAttribute('title', Store.modeReason || '');

    var all = state.records;
    var goodCount = all.filter(function (r) { return r.rating === 'good'; }).length;
    $('#list-count').textContent = all.length + ' 道菜 · 成功 ' + goodCount + ' 次';

    var counts = { all: all.length, good: 0, mid: 0, bad: 0 };
    all.forEach(function (r) { if (counts[r.rating] != null) counts[r.rating] += 1; });
    var defs = [['all', '全部'], ['good', '成功'], ['mid', '一般'], ['bad', '翻车']];
    $('#rating-chips').innerHTML = defs.map(function (d) {
      return '<button class="chip' + (state.rating === d[0] ? ' on' : '') + '" data-rating="' + d[0] +
        '" type="button">' + d[1] + ' <b>' + counts[d[0]] + '</b></button>';
    }).join('');

    $$('.chips-time [data-time]').forEach(function (b) {
      b.classList.toggle('on', b.dataset.time === state.days);
    });
    $('#sort-note').textContent = isFiltering() ? '成功优先' : '按日期';

    var list = visibleRecords();
    var listEl = $('#record-list');
    var emptyEl = $('#empty-state');

    if (!list.length) {
      listEl.innerHTML = '';
      emptyEl.hidden = false;
      if (!all.length) {
        $('#empty-title').textContent = '还没有记录';
        $('#empty-sub').innerHTML = '点右下角 <b>+</b> 开始记第一道菜';
      } else if (state.query.trim()) {
        $('#empty-title').textContent = '没找到这道菜';
        $('#empty-sub').textContent = '换个菜名试试，或清空搜索看看全部记录';
      } else {
        $('#empty-title').textContent = '没有符合条件的记录';
        $('#empty-sub').textContent = '换个筛选条件试试';
      }
      $('#section-title').textContent = '最近的菜';
      $('#sec-count').textContent = '';
      return;
    }

    emptyEl.hidden = true;
    listEl.innerHTML = list.map(cardHTML).join('');
    $('#section-title').textContent = state.query.trim() ? '搜「' + state.query.trim() + '」' : '最近的菜';
    $('#sec-count').textContent = list.length + ' 条';
  }

  /* ================= 详情 ================= */
  function renderDetail() {
    var r = state.records.filter(function (x) { return x.id === state.detailId; })[0];
    if (!r) { showList({ replace: true }); return; }
    var meta = RATING[r.rating] || RATING.mid;
    var photo = r.photoData || r.photoUrl;
    var ph = placeholderFor(r.name);
    var html = '';

    if (photo) {
      html += '<div class="detail-hero"><img src="' + esc(photo) + '" alt="成品照片"></div>';
    } else {
      html += '<div class="detail-hero" style="background:' + ph.bg + '">' + artSVG(ph.art, 6) + '</div>';
    }

    html += '<div class="detail-title-row">' +
      '<div><div class="detail-title">' + esc(r.name) + '</div>' +
      '<div class="detail-meta">' + esc(formatCN(r.date)) + '</div></div>' +
      '<span class="badge ' + meta.cls + '"><i></i>' + meta.label + '</span>' +
      '</div>';

    if (r.note) {
      html += '<div class="detail-block"><div class="detail-lbl">来源备注</div>' +
        '<div class="note-box">' + esc(r.note) + '</div></div>';
    }
    if (r.link && /^https?:\/\//i.test(r.link)) {
      html += '<div class="detail-block"><div class="detail-lbl">来源链接</div>' +
        '<a class="link-box" href="' + esc(r.link) + '" target="_blank" rel="noopener noreferrer">' +
        icon('link', '#C9654F', 1.3) + '<span>' + esc(r.link) + '</span></a></div>';
    }

    html += '<div class="detail-block"><div class="detail-lbl">关键点</div>' +
      (r.points
        ? '<div class="points-box">' + esc(r.points) + '</div>'
        : '<div class="points-box muted">还没记关键点，下次做完补上。</div>') +
      '</div>';

    html += '<div class="detail-actions">' +
      '<button class="btn btn-primary" id="detail-edit" type="button">' + icon('edit', '#FFF8EC', 1.35) + ' 编辑</button>' +
      '<button class="btn btn-danger-ghost" id="detail-delete" type="button">删除</button>' +
      '</div>';

    $('#detail-body').innerHTML = html;
    $('#detail-edit').addEventListener('click', function () { openForm(r.id); });
    $('#detail-delete').addEventListener('click', function () { confirmDelete(r); });
  }

  function openDetail(id) {
    state.detailId = id;
    var rec = state.records.filter(function (r) { return r.id === id; })[0];
    if (!rec) return;
    renderDetail();
    go('detail');
  }

  /* ================= 表单 ================= */
  function openForm(id) {
    var r = id ? state.records.filter(function (x) { return x.id === id; })[0] : null;
    state.editingId = r ? r.id : null;
    state.detailId = r ? r.id : state.detailId;
    state.formRating = r ? r.rating : 'mid';
    state.photoBlob = null;
    state.photoRemoved = false;
    state.photoBusy = false;
    state.existingPhotoData = r && r.photoData ? r.photoData : null;
    state.existingPhotoFileId = r && r.photoFileId ? r.photoFileId : null;
    state.existingPhotoUrl = r && r.photoUrl ? r.photoUrl : null;
    if (state.photoPreview) { URL.revokeObjectURL(state.photoPreview); }
    state.photoPreview = null;

    $('#form-title').textContent = r ? '编辑记录' : '记一道菜';
    $('#f-name').value = r ? r.name : '';
    $('#f-link').value = r ? (r.link || '') : '';
    $('#f-note').value = r ? (r.note || '') : '';
    $('#f-points').value = r ? (r.points || '') : '';
    $('#f-date').value = r ? r.date : todayStr();
    $('#f-date').max = todayStr();
    $('#f-name-err').textContent = '';
    $('#f-link-err').textContent = '';
    $('#btn-delete-record').hidden = !r;

    updateCounters();
    renderRatingPick();
    renderPhotoBox();
    go('form');
  }

  function updateCounters() {
    var name = $('#f-name').value;
    var note = $('#f-note').value;
    var points = $('#f-points').value;
    $('#f-name-count').textContent = name.length + '/30';
    $('#f-note-count').textContent = note.length + '/50';
    $('#f-points-count').textContent = points.length + '/1000';
    $('#f-name-count').classList.toggle('over', name.length >= 30);
    $('#f-points-count').classList.toggle('over', points.length >= 1000);
  }

  function renderRatingPick() {
    $$('#rating-pick .rp').forEach(function (b) {
      b.classList.toggle('on', b.dataset.rating === state.formRating);
    });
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
          '<button class="btn btn-ghost" data-act="camera" type="button">' + icon('camera', '#8B7360', 1.2) + ' 拍照</button>' +
          '<button class="btn btn-ghost" data-act="album" type="button">' + icon('gallery', '#8B7360', 1.2) + ' 相册</button>' +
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
    var record = {
      id: state.editingId || uid(),
      name: name,
      link: link,
      note: $('#f-note').value.trim(),
      points: points,
      rating: state.formRating,
      date: date,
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
        state.saving = false;
        btn.disabled = false;
        btn.textContent = '保存';
        state.editingId = null;
        state.photoBlob = null;
        if (state.photoPreview) {
          URL.revokeObjectURL(state.photoPreview);
          state.photoPreview = null;
        }
        toast(linkInvalid ? '链接格式不对，已按留空保存' : (isEdit ? '修改已保存' : '记好了，已加入清单'));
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
      title: '删除这条记录？',
      text: '删除后不可恢复，确认删除？',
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

  /* ================= 设置 / 备份 ================= */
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

    $('#settings-body').innerHTML = [
      '<div class="set-card">',
        '<div class="set-title">当前房间</div>',
        '<div class="room-code">' + esc(state.room) + '</div>',
        '<div class="room-actions">',
          '<button class="btn btn-ghost" data-act="copy" type="button">' + icon('copy', '#8B7360', 1.3) + ' 复制邀请链接</button>',
          '<button class="btn btn-ghost" data-act="exit" type="button">退出房间</button>',
        '</div>',
        '<p class="hint">房间码是家人的共享凭证，按家庭规模设计（建议不超过 10 人）。退出只清本机记录，不删云端数据。</p>',
      '</div>',
      '<div class="set-card">',
        '<div class="set-title">数据模式</div>',
        '<div class="mode-row">' + modeBadge + '<span class="hint-sm">云同步：' + esc(envText) + '</span></div>',
        help,
      '</div>',
      '<div class="set-card">',
        '<div class="set-title">备份</div>',
        '<div class="backup-actions">',
          '<button class="btn btn-ghost" data-act="export" type="button">' + icon('download', '#8B7360', 1.3) + ' 导出 JSON 备份</button>',
          '<button class="btn btn-ghost" data-act="import" type="button"' + (state.importing ? ' disabled' : '') + '>' +
            icon('upload', '#8B7360', 1.3) + ' ' + (state.importing ? '导入中…' : '导入 JSON 备份') + '</button>',
        '</div>',
        '<p class="hint">导出的文件只含文字字段，<b>照片不随备份导出</b>。导入按记录 id 去重，已存在的会跳过。</p>',
      '</div>',
      '<div class="set-card">',
        '<div class="set-title">装到手机桌面</div>',
        '<div class="install-steps">iPhone：用 Safari 打开，点「分享」→「添加到主屏幕」。<br>Android：用 Chrome 打开，点右上角菜单 →「添加到主屏幕」。<br>微信里打开时，请先点右上角「在浏览器中打开」。</div>',
      '</div>',
      '<p class="foot-note">做菜复盘 v1.0 · 数据保存在' + (local ? '本机浏览器' : '腾讯云开发') + '</p>'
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

  function exitRoom() {
    confirmDialog({
      title: '退出这个房间？',
      text: '退出后这台设备不再记住房间码，云端记录不会删除。之后可以用房间码再回来。',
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
          name: r.name,
          link: r.link || '',
          note: r.note || '',
          points: r.points || '',
          rating: r.rating,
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
    var rating = ['good', 'mid', 'bad'].indexOf(raw.rating) >= 0 ? raw.rating : 'mid';
    var date = typeof raw.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : todayStr();
    return {
      id: String(raw.id),
      name: String(raw.name).trim().slice(0, 30),
      link: typeof raw.link === 'string' && /^https?:\/\//i.test(raw.link) ? raw.link : '',
      note: typeof raw.note === 'string' ? raw.note.slice(0, 50) : '',
      points: typeof raw.points === 'string' ? raw.points.slice(0, 1000) : '',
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

    $('#rating-chips').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-rating]');
      if (!b) return;
      state.rating = b.dataset.rating;
      renderList();
    });
    $('.chips-time').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-time]');
      if (!b) return;
      state.days = b.dataset.time;
      renderList();
    });

    $('#record-list').addEventListener('click', function (ev) {
      var card = ev.target.closest('.card');
      if (card && card.dataset.id) openDetail(card.dataset.id);
    });

    $('#fab').addEventListener('click', function () { openForm(null); });
    $('#nav-home').addEventListener('click', function () { showList(); });
    $('#nav-me').addEventListener('click', function () { renderSettings(); go('settings'); });
    $('#mode-chip').addEventListener('click', function () { renderSettings(); go('settings'); });

    $('#form-back').addEventListener('click', goBack);
    $('#detail-back').addEventListener('click', goBack);
    $('#settings-back').addEventListener('click', goBack);

    ['f-name', 'f-note', 'f-points'].forEach(function (id) {
      $('#' + id).addEventListener('input', updateCounters);
    });
    $('#f-link').addEventListener('input', function () {
      $('#f-link-err').textContent = '';
    });
    $('#rating-pick').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-rating]');
      if (!b) return;
      state.formRating = b.dataset.rating;
      renderRatingPick();
    });

    $('#btn-save').addEventListener('click', saveRecord);
    $('#btn-delete-record').addEventListener('click', function () {
      if (!state.editingId) return;
      var rec = state.records.filter(function (r) { return r.id === state.editingId; })[0];
      if (rec) confirmDelete(rec);
    });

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
      var b = ev.target.closest('[data-act]');
      if (!b) return;
      var act = b.dataset.act;
      if (act === 'copy') copyInvite();
      if (act === 'exit') exitRoom();
      if (act === 'export') exportBackup();
      if (act === 'import' && !state.importing) $('#file-import').click();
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
      if (ev.key === 'Escape' && !$('#modal').hidden) closeModal(false);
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
      var v = ev.state && ev.state.view;
      if (v === 'gate' || !state.room) {
        if (state.room) { showGate(); } else { setScreen('gate'); }
        return;
      }
      setScreen('list');
      renderList();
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
