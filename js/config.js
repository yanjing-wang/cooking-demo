/*
 * 全局配置
 * ------------------------------------------------------------------
 * 已配置 CloudBase 环境 ID：应用会尝试匿名登录并进入「云端共享模式」。
 * 把 appEnvId 改回空字符串即可回到「本地演示模式」（IndexedDB，同浏览器多标签模拟共享）。
 * 云端初始化/鉴权失败时会明确提示并回退本地模式，不静默失败。
 */
window.APP_CONFIG = {
  appName: '咕嘟小厨房',
  version: '1.0.0',

  // 云服务到期日（手写维护，前端无法读取云端真实到期日；留空则不显示提醒）
  expireDate: '2027-06-24',

  cloudbase: {
    // 腾讯云开发环境 ID
    appEnvId: 'cooking-demo-d3gex0xvvdbd5491d',
    // 云数据库集合名（需在 CloudBase 控制台手动创建）
    collection: 'cooking_records',
    // 云存储中存放照片的目录。PG 版环境的 cloudPath 第一段必须是桶名，故写作「桶名/目录」
    photoPath: 'default/cooking-photos',
    // Web SDK，仅在填写 appEnvId 后才会加载（PostgreSQL 版环境需 3.x）
    sdkUrl: 'https://static.cloudbase.net/cloudbase-js-sdk/3.11.4/cloudbase.full.js'
  },

  room: {
    // 单房间并发人数按家人规模设计（PRD 待确认项，默认 ≤10 人）
    size: 10
  },

  photo: {
    // 压缩上限：长边 ≤1280px、≤300KB
    maxLongSide: 1280,
    maxBytes: 300 * 1024
  }
};
