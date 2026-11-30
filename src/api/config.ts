/**
 * API 鍩虹閰嶇疆
 *
 * ## 猸愨瓙 **涓ゅ鍚庣鐜**锛?026-11-24 鐢ㄦ埛鏄庣‘瑕佹眰锛? *
 * | 鍙硶 | 鎺ュ彛鍦板潃 | 褰撳墠 |
 * |---|---|---|
 * | **绗竴濂?* | `https://api.oqmpgz.cn` | 鉁?鐢熸晥涓?|
 * | **绗簩濂?* | `https://api.hoor8.cn` | 澶囩敤 |
 *
 * > 鐢ㄦ埛鍘熻瘽锛氥€岀幇鍦ㄥ垎2濂楋紝绗竴濂楁帴鍙ｅ湴鍧€鏄?`https://api.oqmpgz.cn`锛? * > 绗簩濂楁帴鍙ｅ湴鍧€鏄?`https://api.hoor8.cn`鈥︹€?*浠栦滑鐨勫尯鍒彧鏈夋帴鍙ｅ湴鍧€鐨勫尯鍒?*銆傘€? *
 * 鈬?**鍒囩幆澧冨彧鏀规湰鏂囦欢鐨?3 涓父閲?*锛坄API_BASE` / `SOCKET_HOST` / `APK_DOWNLOAD_URL`锛夛紝
 *   鍏跺畠鏂囦欢**娌℃湁纭紪鐮佸煙鍚?*锛屼笉鐢ㄥ姩銆? *
 * 鈿狅笍 瀹㈡湇閾炬帴锛坄kfserver`锛夎蛋 `GET /index/config` **浠庡悗鍙板彇**锛屽墠绔笉鍐欐
 *   鈬?**鍒囩幆澧冩椂瀹㈡湇閾炬帴涓嶇敤鏀?*銆? *
 * ## 鍚庣鍦板潃
 *
 * 鍚庣姝ｅ紡鍦板潃锛歚https://api.oqmpgz.cn`锛圚TTPS 鍩熷悕锛岀涓€濂楋級
 *
 * 鈿狅笍 **2026-11-23 鍒囨崲** 鈥斺€?浠?`https://api.hoor8.cn`锛堢浜屽锛夋敼涓? *   `https://api.oqmpgz.cn`锛堢涓€濂楋級銆? *
 * 鎺ュ彛鏂囨。 / 鍦ㄧ嚎娴嬭瘯椤碉細`https://api.oqmpgz.cn/1114.html`锛堝悗绔彁渚涚殑
 *   浜や簰寮?API 璋冭瘯椤碉紝鍚叏閮ㄨ矾鐢便€佸弬鏁拌鏄庝笌 Socket 璋冭瘯闈㈡澘锛夈€? *
 * 瀹炴祴锛坄Invoke-WebRequest`锛夛細
 *   - `GET /1114.html`      鈫?200锛宼ext/html锛堟帴鍙ｆ枃妗ｉ〉锛夆渽
 *   - `GET /app/info`       鈫?200锛宍{"code":0,...}` 鉁? *   - `GET /market/quotes`  鈫?200锛?9 KB JSON 鉁? *
 * - **Web / 娴忚鍣ㄨ皟璇?*锛坄npx expo start --web`锛夆啋 鐩磋繛锛堝悗绔?CORS 宸叉斁寮€锛夈€? * - **鐪熸満 / 妯℃嫙鍣?* 鈫?鍚屼竴鍩熷悕鐩磋繛銆? */

/**
 * 猸愨瓙 **涓ゅ鐜鐨勫湴鍧€甯搁噺**锛?026-11-24锛夈€? *
 * 鍒囨崲鐜 = 鎹㈡帀涓嬮潰 `ACTIVE_ENV` 鎸囧悜鐨勯偅涓€濂楀嵆鍙€? */
export const API_ENVIRONMENTS = {
  /** 绗竴濂?*/
  primary: {
    API_BASE: 'https://api.oqmpgz.cn',
    SOCKET_HOST: 'api.oqmpgz.cn',
    APK_DOWNLOAD_URL: 'https://api.oqmpgz.cn/app/hstapp.apk',
    /**
     * 馃啎 **鑷缓琛屾儏鍚庣**锛堢涓€濂楋級鈥斺€?鎴戜滑鑷繁鍐欑殑 Python 鏈嶅姟锛?     *    瀵规帴 tickflow 琛屾儏鏁版嵁婧愶紝鑷繁寤哄簱銆佽嚜宸?5 绉掑埛鏂般€?     *
     * 鈿狅笍 `data.vbkr.app` 瑙ｆ瀽鍒?`191.223.214.11`锛圖MIT 鏂版湇鍔″櫒锛夛紝
     *    nginx 鍙嶄唬鍒?`api`(8000) 涓?`ws`(2348)銆?     */
    MARKET_API_BASE: 'https://data.vbkr.app',
    /** 琛屾儏鎺ㄩ€?WS 涓绘満 */
    MARKET_SOCKET_HOST: 'data.vbkr.app',
  },
  /** 绗簩濂?*/
  secondary: {
    API_BASE: 'https://api.hoor8.cn',
    SOCKET_HOST: 'api.hoor8.cn',
    APK_DOWNLOAD_URL: 'https://api.hoor8.cn/app/hstapp.apk',
    /**
     * 馃啎 鑷缓琛屾儏鍚庣锛堢浜屽锛夈€?     *
     * 鈿狅笍鈿狅笍 **2026-11-28 瀹炴祴淇** 鈥斺€?鍘熸潵鏄?`https://md.hoor8.cn`锛?     *   浣嗛偅鍙版湇鍔″櫒锛?19.28.140.102锛?*娌￠儴缃叉垜浠殑琛屾儏鍚庣**锛?     *   瀹炴祴锛?     *   鈶?TLS 璇佷功 SAN 鍙湁 `api.hoor8.cn` / `hst.hoor8.cn`
     *      鈬?`md.hoor8.cn` **涓绘満鍚嶄笉鍖归厤** 鈬?HTTPS 鎻℃墜鐩存帴澶辫触锛?     *   鈶?蹇界暐璇佷功鏍￠獙鍚庤姹?鈬?杩斿洖鑰佸悗绔殑
     *      `{"code":500,"msg":"璇烽厤缃ā鍧楃粦瀹?}`锛堜笉鏄垜浠殑琛屾儏鎺ュ彛锛夈€?     *
     * 鈬?鎴戜滑鐨勮鎯呭悗绔紙TimescaleDB + Redis + 閲囬泦鍣?+ WS 缃戝叧锛?     *   **鍙儴缃插湪 DMIT锛坄data.vbkr.app`锛?* 鈬?涓ゅ鐜鍏辩敤瀹冦€?     *   锛堜笟鍔℃帴鍙?`API_BASE` 浠嶇劧鏄悇濂楀悇鐨?鈥斺€?杩欐墠鏄€屼袱濂椼€嶇殑鍖哄埆銆傦級
     */
    MARKET_API_BASE: 'https://data.vbkr.app',
    /** 琛屾儏鎺ㄩ€?WS 涓绘満 */
    MARKET_SOCKET_HOST: 'data.vbkr.app',
  },
} as const;

/** 褰撳墠浣跨敤鍝竴濂楋紙`'primary'` = 绗竴濂?/ `'secondary'` = 绗簩濂楋級 */
export type ApiEnvKey = keyof typeof API_ENVIRONMENTS;

/**
 * 猸愨瓙 **褰撳墠鐢熸晥鐨勭幆澧?*銆? *
 * 鈿狅笍 鏀硅繖閲屽氨鑳芥暣濂楀垏鐜锛堢敤鎴疯銆屽垏绗竴濂椼€?銆屽垏绗簩濂椼€嶆椂鏀硅繖涓€琛岋級銆? */
export const ACTIVE_ENV: ApiEnvKey = 'secondary';

/** 鍚庣鏍瑰湴鍧€锛堜笉鍚?`/v1`锛屽悗绔矾鐢辩洿鎺ユ寕鍦ㄦ牴涓婏級 */
export const API_BASE = API_ENVIRONMENTS[ACTIVE_ENV].API_BASE;

/**
 * 鈿狅笍 **澶囩敤鍦板潃 鈥斺€?宸插仠鐢紙2026-11-13锛?*
 *
 * 鑳屾櫙锛氭棫鏂囨。 `1111.html` 鏍囨敞鐨?`195.75.129.77` 鏄?*搴熷純鏃ф満**锛堝湴鍧€鏈韩鎵撻敊浜嗭級锛? *   瀹炴祴 TCP 89 **100% 涓嶅彲杈?*锛?2s 瓒呮椂锛夈€? *
 * 鈿狅笍 **涓轰粈涔堝繀椤诲仠鐢?*锛堜笉鏄€岀暀鐫€涔熸棤瀹炽€嶏級锛? *   鍓嶇鍘熸潵鏈夈€屾帰娲?+ 澶氬湴鍧€鍥為€€銆嶆満鍒?鈥斺€? *   涓诲湴鍧€鎺㈡椿瓒呮椂锛?s锛夆噿 鎶婁富鍦板潃鎷夎繘 `failedBases`
 *   鈬?鍚庣画璇锋眰鍥為€€鍒?`195.75.129.77` 鈬?**蹇呯劧鎵撲笉閫?* 鈬?鍏ㄧ珯銆岀綉缁滃紓甯搞€嶃€? *   鈬?杩欐鏄?APK 涓娿€屾敞鍐?鐧诲綍涓€鐩寸綉缁滃紓甯搞€嶇殑鏍瑰洜涔嬩竴銆? *
 * 鈬?鐜板湪锛?*鍙湁涓€涓湴鍧€**锛屼笉鍋氭帰娲汇€佷笉鍋氬洖閫€
 *   锛堢綉缁滃眰澶辫触鐩存帴鎶涢敊锛岃鐢ㄦ埛鐪嬪埌鐪熷疄鍘熷洜锛岃€屼笉鏄鍥為€€鏈哄埗甯﹀埌榛戞礊锛夈€? *
 * 鈿狅笍 鑻ュ皢鏉ヨ鎭㈠澶囩敤鍦板潃锛?*鍔″繀鍏堢‘璁よ鍦板潃鐪熷疄鍙揪**銆? */
export const API_BASE_FALLBACK = '';

/**
 * 鈿狅笍 **Socket 缃戝叧鍦板潃**锛堥殢 API_BASE 涓€璧峰垏鎹級銆? *
 * `api.oqmpgz.cn:2348` 鏄?Socket 缃戝叧锛堣 `docs/鍚庣鐜鍙樻洿-鏃у悗绔凡鍏抽棴-2026-11-18.md`锛夈€? * 鈬?`SOCKET_HOST` 濉煙鍚嶏紝绔彛鐢ㄩ粯璁?2348銆? *
 * 鈿狅笍 API_BASE 鏄?https 鈬?Socket 鑷姩璧?`wss://`锛坄socket.ts` 閲屾寜 scheme 鎺ㄥ锛? *   閬垮厤娴忚鍣ㄦ寜娣峰悎鍐呭鎷︽埅锛夈€? */
export const SOCKET_HOST = API_ENVIRONMENTS[ACTIVE_ENV].SOCKET_HOST;

/**
 * 鈿狅笍 **APK 涓嬭浇鍦板潃鍏滃簳**锛堥殢 API_BASE 涓€璧峰垏鎹級銆? *
 * 鍚庣 `GET /app/info` 鐨?`updateUrl` 浠嶆槸**鍋囧煙鍚?*
 *   `https://cdn.hst.com/app/hst-7.8.0.apk`
 *   锛圖NS 瑙ｆ瀽鍒?`211.162.78.10`锛岃繛鎺?*瓒呮椂** 鈬?涓嬭浇蹇呯劧澶辫触锛夈€? *
 * 鈬?鍚庣涓嶆敼 `updateUrl` 鏃讹紝鍓嶇鐢ㄧ湡瀹炲湴鍧€鍏滃簳銆? *   锛堝悗绔敼鎴愮湡瀹炲湴鍧€鍚庯紝鏈父閲忎笉浼氳鐢ㄥ埌锛岃嚜鍔ㄥけ鏁堛€傦級
 */
export const APK_DOWNLOAD_URL = API_ENVIRONMENTS[ACTIVE_ENV].APK_DOWNLOAD_URL;

/**
 * 馃啎 **鑷缓琛屾儏鍚庣鍦板潃**锛?026-11-27锛夈€? *
 * ## 涓轰粈涔堝崟鐙竴涓湴鍧€
 *
 * 鎴戜滑鐨勮鎯呮暟鎹?*涓嶅啀鏉ヨ嚜鑰佸悗绔?*锛岃€屾槸锛? * ```
 * 鎴戜滑鐨?Python 鍚庣锛圖MIT 191.223.214.11锛? *   鈹溾攢 閲囬泦锛歵ickflow WS 鎺ㄩ€?+ 5 绉?REST 杞
 *   鈹溾攢 寤哄簱锛歍imescaleDB锛坢d_tick / md_kline锛? Redis 鐑眰
 *   鈹斺攢 瀵瑰锛?market/quotes /market/indices /market/kline
 *            /market/order-book /market/search
 * ```
 *
 * 鈿狅笍 **鑰佸悗绔殑鍏跺畠鎺ュ彛锛堣处鎴?浜ゆ槗/璧勯噾/鏂伴椈鈥︼級瀹屽叏涓嶅姩**
 *   鈬?鍓嶇鍙湁**琛屾儏绫?*璇锋眰璧?`MARKET_API_BASE`銆? *
 * 鈿狅笍 **鍒囩幆澧冧粛鍙敼 `ACTIVE_ENV` 涓€琛?* 鈥斺€?涓ゅ鐨勮鎯呭悗绔湴鍧€鍦? *   `API_ENVIRONMENTS` 閲屾垚瀵圭淮鎶ゃ€? */
export const MARKET_API_BASE = API_ENVIRONMENTS[ACTIVE_ENV].MARKET_API_BASE;

/**
 * 馃啎 琛屾儏鎺ㄩ€?WS 涓绘満锛堥樁娈?2 鐢?鈥斺€?鍓嶇鍔犺鎯呬笓鐢?WS 鏃跺惎鐢級銆? */
export const MARKET_SOCKET_HOST = API_ENVIRONMENTS[ACTIVE_ENV].MARKET_SOCKET_HOST;

/** 瓒呮椂锛堟绉掞級 */
export const API_TIMEOUT = 15000;

/** 璇锋眰澶翠腑鐨勯壌鏉冨瓧娈靛悕 */
export const AUTH_HEADER = 'Authorization';

/** Token 瀛樺偍 key锛堜笌 `useAppStore` 鐨?persist 涓€鑷达級 */
export const TOKEN_KEY = 'hst.token';
export const REFRESH_TOKEN_KEY = 'hst.refreshToken';

/**
 * 鍚庣缁熶竴鍝嶅簲浣? */
export interface ApiEnvelope<T> {
  code: number;
  message: string;
  data: T | null;
  requestId?: string;
}

/** 鎴愬姛鐮?*/
export const CODE_OK = 0;
/** 鏈櫥褰?/ token 澶辨晥 */
export const CODE_UNAUTHORIZED = 40100;

/**
 * 涓氬姟閿欒鐮?鈥斺€?涓?`docs/鍚庣鎺ュ彛闇€姹傛枃妗?md` 瀵归綈銆? */
export const ApiErr = {
  /** 鍙傛暟鏍￠獙澶辫触 */
  PARAM: 40001,
  /** 鏈櫥褰?/ token 澶辨晥 */
  UNAUTHORIZED: 40100,
  /** 楠岃瘉鐮侀敊璇垨宸茶繃鏈?*/
  VERIFY_CODE: 40101,
  /** 鐧诲綍瀵嗙爜閿欒 */
  PASSWORD: 40102,
  /** 鏃犳潈闄愶紙鏈紑鎴?/ 椋庢祴鏈€氳繃锛?*/
  NO_PERMISSION: 40300,
  /** 浜ゆ槗鏉冮檺涓嶈冻 */
  NO_TRADE_PERM: 40301,
  /** 璧勬簮涓嶅瓨鍦?*/
  NOT_FOUND: 40400,
  /** 璧勯噾瀵嗙爜閿欒 */
  FUND_PASSWORD: 42200,
  /** 鍙敤璧勯噾涓嶈冻 */
  CASH_NOT_ENOUGH: 42201,
  /** 鍙敤鎸佷粨涓嶈冻 */
  QTY_NOT_ENOUGH: 42202,
  /** 璇锋眰杩囦簬棰戠箒 */
  TOO_FREQUENT: 42900,
  /** 鏈嶅姟绔紓甯?*/
  SERVER: 50000,
} as const;

/** 琛屾儏鐩稿叧锛氬悗绔寚鏁颁唬鐮佸甫甯傚満鍓嶇紑锛坄sh000001` / `rt_hkHSI` / `gb_$ixic`锛?*/
export const EXCH_NAME: Record<string, string> = {
  SSE: 'SH',
  SZSE: 'SZ',
  HKEX: 'HK',
  NYSE: 'US',
  NASDAQ: 'US',
  AMEX: 'US',
};
