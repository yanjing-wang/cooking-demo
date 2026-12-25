/*
 * 数据层
 * ------------------------------------------------------------------
 * 两种模式共用同一套接口：
 *   - local：IndexedDB 本地存储；同一浏览器多标签页用 BroadcastChannel 模拟实时共享
 *   - cloud：腾讯云开发 CloudBase（匿名登录 + 云数据库 + 云存储 + watch 实时监听）
 * 未配置 appEnvId 时明确进入 local 模式，不静默失败。
 */
(function () {
  'use strict';

  var CFG = window.APP_CONFIG || {};
  var CB = CFG.cloudbase || {};
  var DB_NAME = 'cooking-review';
  var DB_VERSION = 1;
  var STORE_NAME = 'records';
  var SYNC_KEY = 'cooking-review-sync';
  var CHANNEL_NAME = 'cooking-review-sync';

  var Store = {
    mode: 'local',
    modeReason: '',
    _dbPromise: null,
    _cloud: null,
    _listeners: new Set(),
    _bc: null,
    _pollTimer: null,
    _room: null,
    _syncBound: false
  };
  window.Store = Store;

  /* ---------------- IndexedDB ---------------- */
  function openDb() {
    if (Store._dbPromise) return Store._dbPromise;
    Store._dbPromise = new Promise(function (resolve, reject) {
      if (!window.indexedDB) {
        reject(new Error('当前浏览器不支持本地存储'));
        return;
      }
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          var os = db.createObjectStore(STORE_NAME, { keyPath: 'key' });
          os.createIndex('room', 'room', { unique: false });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('本地存储打开失败')); };
    });
    return Store._dbPromise;
  }

  function stripKey(doc) {
    var copy = {};
    Object.keys(doc).forEach(function (k) {
      if (k !== 'key') copy[k] = doc[k];
    });
    return copy;
  }

  function localAll(room) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_NAME, 'readonly');
        var req = tx.objectStore(STORE_NAME).index('room').getAll(IDBKeyRange.only(room));
        req.onsuccess = function () { resolve((req.result || []).map(stripKey)); };
        req.onerror = function () { reject(req.error || new Error('读取本地记录失败')); };
      });
    });
  }

  function localPut(room, record) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_NAME, 'readwrite');
        var doc = Object.assign({}, record, { key: room + '|' + record.id, room: room });
        tx.objectStore(STORE_NAME).put(doc);
        tx.oncomplete = function () { resolve(stripKey(doc)); };
        tx.onerror = function () { reject(tx.error || new Error('写入本地记录失败')); };
      });
    });
  }

  function localRemove(room, id) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(room + '|' + id);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error || new Error('删除本地记录失败')); };
      });
    });
  }

  /* ---------------- 同步通知 ---------------- */
  function notify() {
    Store._listeners.forEach(function (cb) {
      try { cb(); } catch (err) { console.error(err); }
    });
  }

  function bindSync() {
    if (Store._syncBound) return;
    Store._syncBound = true;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        Store._bc = new BroadcastChannel(CHANNEL_NAME);
        Store._bc.onmessage = function (ev) {
          if (ev.data && ev.data.room === Store._room) notify();
        };
      } catch (err) { Store._bc = null; }
    }
    window.addEventListener('storage', function (ev) {
      if (ev.key !== SYNC_KEY || !ev.newValue) return;
      try {
        var data = JSON.parse(ev.newValue);
        if (data.room === Store._room) notify();
      } catch (err) { /* ignore */ }
    });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && Store.mode === 'cloud' && Store._listeners.size) notify();
    });
  }

  function broadcast(room) {
    var payload = { room: room, ts: Date.now() };
    if (Store._bc) {
      try { Store._bc.postMessage(payload); } catch (err) { /* ignore */ }
    }
    try { localStorage.setItem(SYNC_KEY, JSON.stringify(payload)); } catch (err) { /* ignore */ }
  }

  /* ---------------- CloudBase ---------------- */
  function withTimeout(promise, ms, message) {
    return new Promise(function (resolve, reject) {
      var timer = setTimeout(function () {
        reject(new Error(message));
      }, ms);
      promise.then(function (value) {
        clearTimeout(timer);
        resolve(value);
      }, function (err) {
        clearTimeout(timer);
        reject(err);
      });
    });
  }

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = function () { resolve(); };
      s.onerror = function () { reject(new Error('云开发 SDK 加载失败')); };
      document.head.appendChild(s);
    });
  }

  function initCloud(config) {
    return loadScript(config.sdkUrl).then(function () {
      if (typeof window.cloudbase === 'undefined') {
        throw new Error('云开发 SDK 未就绪');
      }
      var app = window.cloudbase.init({ env: config.appEnvId });
      var auth = app.auth({ persistence: 'local' });
      return auth.getLoginState().catch(function () { return null; }).then(function (state) {
        if (state) return null;
        // 不同版本的 Web SDK 匿名登录方法名不同，做兼容处理
        var signIn = typeof auth.signInAnonymously === 'function'
          ? auth.signInAnonymously()
          : auth.anonymousAuthProvider().signIn();
        return Promise.resolve(signIn).then(function (res) {
          // v3 SDK 在服务不可达时不 reject，而是返回 { data: null, error: {...} }
          if (res && res.error) {
            throw new Error(res.error.message || res.error.code || '匿名登录失败');
          }
          if (res && res.data && !res.data.user && !res.data.session) {
            throw new Error('匿名登录失败');
          }
          return res;
        });
      }).then(function () {
        Store._cloud = { app: app, db: app.database(), auth: auth };
      });
    });
  }

  function docToRecord(doc) {
    return {
      id: doc._id,
      // 老数据没有 type 字段，一律当作正式记录
      type: doc.type === 'wish' ? 'wish' : 'record',
      wishDone: !!doc.wishDone,
      // 想吃口令的哈希标记；菜品记录为空
      owner: doc.owner || '',
      // 自填作者标记，未填为空
      author: doc.author || '',
      name: doc.name,
      link: doc.link || '',
      note: doc.note || '',
      points: doc.points || '',
      category: doc.category || '',
      timeSpent: doc.timeSpent || '',
      rating: doc.rating || null,
      date: doc.date,
      photoFileId: doc.photoFileId || null,
      photoData: doc.photoData || null,
      createdAt: doc.createdAt || 0,
      updatedAt: doc.updatedAt || 0
    };
  }

  function resolveCloudPhotos(records) {
    var fileIds = records.map(function (r) { return r.photoFileId; }).filter(Boolean);
    if (!fileIds.length) return Promise.resolve(records);
    return Store._cloud.app.getTempFileURL({ fileList: fileIds }).then(function (res) {
      var map = {};
      (res.fileList || []).forEach(function (f) {
        if (f.tempFileURL) map[f.fileID] = f.tempFileURL;
      });
      records.forEach(function (r) {
        if (r.photoFileId) r.photoUrl = map[r.photoFileId] || '';
      });
      return records;
    }).catch(function (err) {
      console.error('[CloudBase] 照片地址获取失败', err);
      return records;
    });
  }

  function cloudAll(room) {
    return Store._cloud.db.collection(CB.collection)
      .where({ room: room })
      .limit(100)
      .get()
      .then(function (res) {
        var records = (res.data || []).map(docToRecord);
        return resolveCloudPhotos(records);
      });
  }

  /* ---------------- 对外接口 ---------------- */
  Store.init = function () {
    if (CB.appEnvId) {
      return withTimeout(initCloud(CB), 12000, '云服务连接超时').then(function () {
        Store.mode = 'cloud';
        Store.modeReason = '云同步已连接，家人之间的记录会自动刷新';
        return 'cloud';
      }).catch(function (err) {
        console.error('[CloudBase] 初始化失败，回退本地模式', err);
        Store.mode = 'local';
        Store.modeReason = '云端连接失败，已切换到本地演示模式';
        return 'local';
      });
    }
    Store.mode = 'local';
    Store.modeReason = '没有开启云同步，记录只保存在当前设备的浏览器里';
    return Promise.resolve('local');
  };

  Store.list = function (room) {
    if (Store.mode === 'cloud') return cloudAll(room);
    return localAll(room);
  };

  Store.save = function (room, record) {
    var data = Object.assign({}, record, { room: room, updatedAt: Date.now() });
    if (Store.mode === 'cloud') {
      var doc = {
        room: room,
        type: data.type === 'wish' ? 'wish' : 'record',
        wishDone: !!data.wishDone,
        owner: data.owner || '',
        author: data.author || '',
        name: data.name,
        link: data.link || '',
        note: data.note || '',
        points: data.points || '',
        category: data.category || '',
        timeSpent: data.timeSpent || '',
        // 未打分时存 null（第 5 点：打分从新建表单移到饭后打分）
        rating: ['good', 'mid', 'bad'].indexOf(data.rating) >= 0 ? data.rating : null,
        date: data.date,
        photoFileId: data.photoFileId || null,
        photoData: data.photoData || null,
        createdAt: data.createdAt || Date.now(),
        updatedAt: data.updatedAt
      };
      return Store._cloud.db.collection(CB.collection).doc(data.id).set(doc)
        .then(function () { return data; });
    }
    return localPut(room, data).then(function (saved) {
      broadcast(room);
      return saved;
    });
  };

  Store.remove = function (room, id) {
    if (Store.mode === 'cloud') {
      return Store._cloud.db.collection(CB.collection).doc(id).remove();
    }
    return localRemove(room, id).then(function () {
      broadcast(room);
    });
  };

  Store.uploadPhoto = function (blob, room) {
    if (Store.mode === 'cloud') {
      var name = 'photo-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7) + '.jpg';
      var file = new File([blob], name, { type: 'image/jpeg' });
      var cloudPath = (CB.photoPath || 'cooking-photos') + '/' + room + '/' + name;
      return Store._cloud.app.uploadFile({ cloudPath: cloudPath, filePath: file })
        .then(function (res) { return { photoFileId: res.fileID }; });
    }
    return blobToDataUrl(blob).then(function (dataUrl) {
      return { photoData: dataUrl };
    });
  };

  Store.subscribe = function (room, cb) {
    Store._room = room;
    Store._listeners.add(cb);
    bindSync();
    if (Store.mode === 'cloud' && Store._cloud) {
      // 该 PostgreSQL 环境的 watch 实时监听不可用（JWT 校验异常），改用 2 秒轮询；
      // 页面隐藏时暂停，回到前台立即刷新一次。
      if (Store._pollTimer) clearInterval(Store._pollTimer);
      Store._pollTimer = setInterval(function () {
        if (!document.hidden) notify();
      }, 2000);
    }
    return function () {
      Store._listeners.delete(cb);
      if (!Store._listeners.size && Store._pollTimer) {
        clearInterval(Store._pollTimer);
        Store._pollTimer = null;
      }
    };
  };

  /* ---------------- 工具 ---------------- */
  function blobToDataUrl(blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result)); };
      reader.onerror = function () { reject(new Error('照片读取失败')); };
      reader.readAsDataURL(blob);
    });
  }
})();
