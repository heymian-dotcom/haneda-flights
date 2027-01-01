# 羽田便個人資料接駁

`vault.js` 提供加密備份同 Google Drive 儲存接駁。Google 登入、OAuth 用戶端、帳戶選擇同 Google Flights 連結由 Antigravity 維護。現有公開網站唔會自行要求 Google 權限。

## 登入後連接

只喺用戶主動選擇雲端備份時，透過 Google Identity Services 取得最少需要嘅 `https://www.googleapis.com/auth/drive.appdata` 權限。唔需要讀取一般 Google Drive 檔案、聯絡人或 Gmail。登入嘅 ID token 唔可以代替 API access token。

```js
// Run after vault.js. Supply a callback bound to the selected Google account.
const detach = window.hanedaSync.connectDrive({
  getAccessToken: () => account.getShortLivedDriveToken()
})
// Call before switching accounts and on logout.
detach()
```

`account.getShortLivedDriveToken` 代表登入模組提供嘅非同步函數。必須返回有效嘅短期 access token 字串。除咗 `detach()`，亦可以呼叫 `window.hanedaSync.disconnect()`。切換帳戶要先斷開上一個連接，再用新帳戶嘅 callback 接駁。唔好將 token 放入網址、localStorage、sessionStorage、postMessage、分析工具、伺服器、公開原始碼或記錄。唔好加入 OAuth client secret。

接駁後「我的 → 加密備份」會顯示儲存及還原按鈕。唔會自動上載。登入同登出都唔會刪除瀏覽器本身嘅收藏或紀錄。共用裝置可以用獨立瀏覽器設定檔。切換連接時會鎖上私人 API，並取消未完成嘅私人請求。

## 儲存範圍

- `appDataFolder/haneda-private-v1.json` 只儲存使用者主動加密嘅一份備份。資料由瀏覽器直接傳送畀 Google Drive API。檔案使用隨機 salt、PBKDF2-SHA-256、AES-256-GCM 同隨機 IV。
- 內容包括收藏、最近查價紀錄、指定行程時段、返工及 WFH 設定同篩選。預設唔包括私人 key。主動勾選先會一併加密保存。還原嘅 key 只喺今次開啟有效。
- 雲端已有備份時，先用輸入嘅密碼核實舊檔，再經確認先取代。遇到重複同名檔案或版本衝突就停止。唔會將密碼交畀 Google 或公開查價服務。
- 公開查價只向羽田便服務提交來回日期同可選嘅機場時間限制。公開資料同個人備份各自獨立。私人 SearchAPI key 只經 Authorization 標頭直接交畀 SearchAPI.io。

備份內可選嘅 API 設定有 `provider`、`key` 同 `mode`。舊備份冇 `provider` 時只會用 SearchAPI。SerpApi 嘅私人 key 只可喺 `127.0.0.1` 本機版啟用，由該電腦傳送到 SerpApi。公開網站還原時只會讀取其他資料，唔會改用另一間供應商。

私人 API 只喺獨立本機版提供，公開網站唔會顯示亦唔會使用。只用私人 API 查價時，瀏覽器會先用已載入嘅當日班表。欠缺班表先向 `/calendar` 提交來回日期。呢個請求毋須登入，唔可以包含 API key、登入憑證、工作條件、活動或時段。公開服務只會要求查營運班次。冇兩程班表嘅日期組合唔會用私人 API 搜尋。

## 驗證

`node --test collector/privacy.test.mjs collector/personal.browser.mjs` 覆蓋加密、還原、篩選、登出、私人 key 及資料傳送範圍。測試使用模擬嘅 Google Drive 同 SearchAPI 回應。正式登入模組接通後，要另行用獲授權帳戶確認實際雲端備份同還原。
