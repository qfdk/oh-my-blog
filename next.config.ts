// vinext 读取的 Next.js 配置。
export default {
    // 让所有访客都拿到元数据（<title>、description）写在 <head> 里的 HTML。默认只有不跑 JS 的爬虫
    // （微信、Twitter、Bing、百度等）这样拿，普通浏览器的元数据放在 body 里流式输出，再由 JS 挪进 <head>。
    // 页面 HTML 会存进边缘缓存（worker/index.ts），一个网址只存一份：HTML 若按 User-Agent 分两种，
    // 存下浏览器那份，爬虫就看不到标题和描述。
    htmlLimitedBots: /.*/,
};
