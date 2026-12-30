# 羽田便 · 香港來回東京羽田

**[開啟羽田便 · 睇航班及分享](https://heymian-dotcom.github.io/haneda-flights/)**

首頁會按你儲存嘅返工同 WFH 安排，直接推薦最平、最慳假同其他值得比較嘅行程，列明多畀幾錢可以玩多幾日或少請幾日假。想再揀，可以按航空公司、日期、連稅價、年假、紅眼機同抵港返工安排篩選。用「比較」查看同日各航空公司，或者揀最多三組航班逐項比較。售票頁總額、比價網參考同未核價班表分開標示。

「返工 / WFH」可改返工、收工時間及交通緩衝。每週最多安排一次 WFH，只限旅程頭尾，同週優先回程。跨夜航班按實際抵港日計。設定同收藏留喺自己瀏覽器，分享連結只帶航班識別同排列次序。打開分享連結會讀取該組日期最新核實嘅紀錄，保留原本航班號，唔會觸發其他日期嘅查詢。

### 自動推介同自訂日期

[開啟首頁](https://heymian-dotcom.github.io/haneda-flights/) 會直接顯示最近核實嘅連稅價，並讀取相同日期嘅新紀錄。已有報價就唔會因為打開網頁而重新排隊。相隔 5 分鐘以上再切返首頁，會讀取新發佈嘅資料，保留未提交嘅日期同時間。香港快運、國泰、日本航空、ANA 各自嘅價錢及核實時間，可以喺「後台查價」展開查看。

首頁第一張卡會放最近一輪符合你條件嘅最低來回連稅價，列明核價時間、實際班號同兩程時間。自訂日期同時間預設收起，無需先填資料。新開首頁會重新比較唔同日子，保留返工、WFH 同紅眼機偏好。

想自己揀日子，喺推介下面展開[「自訂日期同時間」](https://heymian-dotcom.github.io/haneda-flights/?custom=1)。日曆會先標出第一張推介嘅日子。用手指或滑鼠按住香港出發日，拉到羽田回程起飛日再放手。亦可以點選頭尾兩日，或用方向鍵移動、Enter 確認。聽日起 90 日內出發，兩個起飛日相隔 1 至 34 晚，計埋實際抵港日最少玩 3 個曆日。

「去回程時間」預設全日。展開後可以拉時間軸，或直接輸入起飛、到埗時間，精確到分鐘。按機場當地時間計，包括頭尾兩個時間，跨午夜亦得。按「即時查四間」只查所選日期同時段，再核對實際營運班號同連稅價。按「自動推介」就可以返去睇其他日子。

### 有幾日一定要留喺東京

展開「自訂日期同時間」，揀[「必須喺東京」](https://heymian-dotcom.github.io/haneda-flights/?tokyo=)。喺日曆點一日或幾個分開嘅日子，亦可以拖住揀連續幾日。再點一次就取消。預設每個揀咗嘅日子都要全日留喺東京。「留喺東京嘅時段」可以逐日改時間，例如晚上 7 點半到翌日凌晨 1 點，全部按日本時間計。

按「配對並查價」，程式會自動揀出發同回程日，先讀取最多四組日期嘅相符紀錄，按近期連稅價同請假日數決定優先核對邊兩組。已有紀錄只供揀日期同等候期間參考，確認新價仍然要逐張來回票重新查。去程必須趕及第一個時段，回程要等最後一個時段完結先可以走。預設落機後留 90 分鐘入境同出市區，回程留 3 小時去機場同辦手續，可以取消。每輪最多核對兩組來回、四間航司。按「再比其他日子」可以擴大比較，之前 15 分鐘內已核實嘅相符票價會一齊排名。最低價只限已核實嘅選擇。

以一程直航來回計算，中間會一直留喺東京。查價只提交候選來回日期、羽田到埗同離開時限及選填嘅機場時段。日曆上逐日嘅選擇、返工及 WFH 設定留喺瀏覽器。

### 我的紀錄、私人 API 同備份

- 右上角「我的」會列出呢部裝置最近手動查過嘅 24 組日期、當時最低報價同班號。按「再查」會連同當時嘅時間限制重新查價。「清除紀錄」會保留收藏同返工設定。
- 「私人 API」支援 [SearchAPI.io](https://www.searchapi.io/docs/google-flights-api)。Key 只會由瀏覽器用授權標頭直接傳送畀 SearchAPI。SearchAPI 會按佢哋嘅政策處理出發及回程日同航線。開首頁及自動更新唔會用私人額度。可揀只喺售票頁缺價時補查，或者只用私人 API 查參考價。
- 每組最多查一次去程同四次配對回程，每輪最多十次。程式會先讀取帳戶剩餘額度，核對 24 小時內更新嘅兩程日期班表。只用私人 API 查價時，如果缺少班表，會只用來回日期經羽田便補查。未核實到兩程班表嘅日期唔會用私人搜尋額度。只採用已配對回程嘅來回參考價，唔會當去程卡片起價係總額。
- Key 預設只限今次開啟。選擇保存時，要用自己嘅密碼加密，重開頁面後要解鎖。「加密備份」可以下載檔案存入自己嘅 Google Drive。私人 key 預設唔包含喺備份入面。遺失密碼無法還原。
- Google 登入由 Antigravity 接駁。連接前可以用本機備份同還原。開發者請睇[登入後點樣接駁私人備份](ACCOUNT.md)。

### 喺自己電腦查價

平時可以直接用[公開網站](https://heymian-dotcom.github.io/haneda-flights/)。如果公開查價服務休眠，可以用獨立本機版，從自己電腦嘅 Chrome 或 Chromium 查售票頁，Windows 亦可用 Edge。唔需要 API key。使用原始碼請安裝 Node.js 24.5 或以上，在專案資料夾執行 `npm ci --ignore-scripts`，再執行 `npm start`。本機版只會監聽 `http://127.0.0.1:43791/`。保留終端視窗，撳 Ctrl+C 結束。

本機版嘅起始報價係下載時嘅快照，撳「即時查四間」就會用自己電腦重新查。公開網站同本機版各自保存設定，可以用加密備份搬移。除咗 SearchAPI，本機版額外支援 [SerpApi](https://serpapi.com/)，會由本機程序將 key 交畀 SerpApi。公開版還原備份時唔會啟用 SerpApi key。供應商嘅 API 回覆只會列作參考價。

### 即時查四間

主動按「即時查四間」會重新查價。指定一對日期就只查該組，未指定時優先查低價同少請假嘅最多兩組日期。同日期、同時段嘅查詢會共用進度，其他查詢進行中就會等候。每個新價按完成次序顯示，重新核實後金額冇變會標明「同價」，同一日期換咗航班會標明「班號更新」。只傳送日期同指定機場時段，WFH 同返工條件留喺用戶嘅瀏覽器。限定時段嘅結果會分開儲存，唔會改動全日推介。

每間揀按價格排列嘅首個合資格來回選項，比對展開嘅去回詳情、TeaFlight 售票頁及 24 小時內核過嘅當日營運班表。實際以供應商出票前確認為準。未能確認、驗證失敗或者服務離線時，舊價唔會當今輪報價。下表係發佈時嘅快照。

<!-- board -->
### 香港 ⇄ 東京羽田 · 已查報價

以下為查價當刻嘅紀錄。按日期可到 Google Flights 或 Skyscanner 再查，價格及餘位隨時會變。起降為當地時間，+1 即翌日。

| 出發及回程日期 | 去程 HKG → HND | 回程 HND → HKG | 來回連稅 | 來源及查價時間（香港） |
| --- | --- | --- | ---: | --- |
| [2027-03-03 至 2027-03-09](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270303/20270309?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | UO628　19:55–00:45 +1 | UO625　06:35–10:50 | **HK$1,777** | TeaFlight · 2026-12-30 11:00 |
| [2027-03-05 至 2027-03-09](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270305/20270309?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | UO628　19:55–00:45 +1 | UO625　06:35–10:50 | **HK$1,859** | TeaFlight · 2026-12-30 10:25 |
| [2027-03-11 至 2027-03-15](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270311/20270315?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | UO628　19:55–00:45 +1 | UO625　06:35–10:50 | **HK$2,006** | TeaFlight · 2026-12-30 11:01 |
| [2027-02-28 至 2027-03-09](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270228/20270309?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | UO628　19:55–00:45 +1 | UO625　06:35–10:50 | **HK$2,020** | TeaFlight · 2026-12-30 10:29 |
| [2027-03-03 至 2027-03-07](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270303/20270307?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | UO622　17:55–22:45 | UO625　06:35–10:50 | **HK$2,047** | TeaFlight · 2026-12-29 17:53 |
| [2027-02-23 至 2027-03-02](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270223/20270302?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | UO628　19:55–00:45 +1 | UO625　06:35–10:50 | **HK$2,054** | TeaFlight · 2026-12-30 10:42 |
| [2027-02-25 至 2027-03-01](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270225/20270301?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | UO622　17:55–22:45 | UO625　06:35–10:50 | **HK$2,059** | TeaFlight · 2026-12-30 10:25 |
| [2027-01-31 至 2027-02-05](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270131/20270205?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | UO622　17:55–22:45 | UO625　06:35–10:50 | **HK$2,285** | TeaFlight · 2026-12-30 10:38 |
| [2027-01-24 至 2027-02-08](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270124/20270208?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | UO622　17:55–22:45 | UO625　06:35–10:50 | **HK$2,437** | TeaFlight · 2026-12-29 11:07 |
| [2027-01-28 至 2027-02-11](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270128/20270211?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | UO628　19:55–00:45 +1 | UO625　06:35–10:50 | **HK$2,483** | TeaFlight · 2026-12-30 10:29 |
| [2027-01-16 至 2027-01-20](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270116/20270120?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | UO628　19:55–00:45 +1 | UO625　06:35–10:50 | **HK$2,542** | TeaFlight · 2026-12-29 10:23 |
| [2027-03-18 至 2027-03-22](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270318/20270322?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | UO628　19:55–00:45 +1 | UO623　23:55–04:15 +1 | **HK$2,546** | TeaFlight · 2026-12-29 21:20 |
| [2027-03-24 至 2027-04-08](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270324/20270408?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | UO628　19:55–00:45 +1 | UO623　01:00–05:15 | **HK$3,131** | TeaFlight · 2026-12-29 18:43 |
| [2027-03-24 至 2027-04-02](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270324/20270402?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | UO628　19:55–00:45 +1 | UO625　06:35–10:50 | **HK$3,272** | TeaFlight · 2026-12-29 19:04 |
| [2027-03-26 至 2027-04-10](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270326/20270410?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | UO624　23:55–04:45 +1 | UO625　06:35–10:50 | **HK$3,359** | TeaFlight · 2026-12-29 19:04 |
| [2027-02-25 至 2027-03-01](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270225/20270301?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | JL26　15:35–20:25 | JL29　09:35–13:50 | **HK$4,268** | TeaFlight · 2026-12-30 10:26 |
| [2027-01-21 至 2027-02-06](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270121/20270206?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | JL26　15:35–20:25 | JL27　23:55–04:10 +1 | **HK$4,276** | TeaFlight · 2026-12-29 21:17 |
| [2027-02-28 至 2027-03-09](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270228/20270309?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | JL28　00:10–05:00 | JL29　09:35–13:50 | **HK$4,279** | TeaFlight · 2026-12-30 10:30 |
| [2027-01-31 至 2027-02-05](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270131/20270205?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | JL26　15:35–20:25 | JL27　23:55–04:10 +1 | **HK$4,279** | TeaFlight · 2026-12-30 10:39 |
| [2027-03-03 至 2027-03-07](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270303/20270307?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | CX542　16:30–21:15 | CX543　10:10–14:25 | **HK$4,449** | TeaFlight · 2026-12-29 17:54 |
| [2027-01-31 至 2027-02-05](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270131/20270205?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | CX542　16:30–21:15 | CX543　10:10–14:25 | **HK$4,452** | TeaFlight · 2026-12-30 10:40 |
| [2027-03-03 至 2027-03-09](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270303/20270309?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | CX542　16:30–21:15 | CX543　10:10–14:25 | **HK$4,452** | TeaFlight · 2026-12-30 11:01 |
| [2027-02-25 至 2027-03-01](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270225/20270301?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | CX542　16:30–21:15 | CX543　10:10–14:25 | **HK$4,458** | TeaFlight · 2026-12-30 10:31 |
| [2027-03-11 至 2027-03-15](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270311/20270315?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | CX542　16:30–21:15 | CX543　10:10–14:25 | **HK$4,458** | TeaFlight · 2026-12-30 11:01 |
| [2027-01-21 至 2027-02-06](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270121/20270206?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | NH814　00:15–05:00 | NH813　01:45–05:45 | **HK$4,602** | TeaFlight · 2026-12-29 21:18 |
| [2027-03-11 至 2027-03-15](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270311/20270315?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | NH814　00:15–05:00 | NH813　01:45–05:45 | **HK$4,605** | TeaFlight · 2026-12-30 11:02 |
| [2027-03-03 至 2027-03-09](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270303/20270309?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | NH814　00:15–05:00 | NH813　01:45–05:45 | **HK$4,605** | TeaFlight · 2026-12-30 11:02 |
| [2027-03-03 至 2027-03-07](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270303/20270307?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | NH814　00:15–05:00 | NH859　08:50–12:55 | **HK$4,613** | TeaFlight · 2026-12-29 17:55 |
| [2027-02-25 至 2027-03-01](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270225/20270301?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | NH814　00:15–05:00 | NH813　01:45–05:45 | **HK$4,620** | TeaFlight · 2026-12-30 10:27 |
| [2027-03-05 至 2027-03-09](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270305/20270309?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | NH814　00:15–05:00 | NH813　01:45–05:45 | **HK$4,624** | TeaFlight · 2026-12-30 10:26 |
| [2027-02-23 至 2027-03-02](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270223/20270302?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | NH814　00:15–05:00 | NH813　01:45–05:45 | **HK$4,624** | TeaFlight · 2026-12-30 10:44 |
| [2027-02-28 至 2027-03-09](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270228/20270309?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | NH814　00:15–05:00 | NH813　01:45–05:45 | **HK$4,724** | TeaFlight · 2026-12-30 10:30 |
| [2027-03-05 至 2027-03-09](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270305/20270309?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | CX542　16:30–21:15 | CX543　10:10–14:25 | **HK$4,853** | TeaFlight · 2026-12-30 10:27 |
| [2027-02-23 至 2027-03-02](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270223/20270302?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | CX548　08:55–13:45 | CX543　10:10–14:25 | **HK$5,197** | TeaFlight · 2026-12-30 10:44 |
| [2027-01-28 至 2027-02-11](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270128/20270211?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | NH814　00:15–05:00 | NH859　08:50–12:55 | **HK$5,333** | TeaFlight · 2026-12-30 10:30 |
| [2027-02-23 至 2027-03-02](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270223/20270302?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | JL26　15:35–20:25 | JL29　09:35–13:50 | **HK$5,460** | TeaFlight · 2026-12-30 10:43 |
| [2027-01-28 至 2027-02-11](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270128/20270211?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | JL26　15:35–20:25 | JL29　09:35–13:50 | **HK$6,032** | TeaFlight · 2026-12-30 10:30 |
| [2027-03-24 至 2027-04-02](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270324/20270402?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | NH860　14:20–19:15 | NH813　01:35–05:15 | **HK$6,165** | TeaFlight · 2026-12-29 19:05 |
| [2027-03-24 至 2027-04-08](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270324/20270408?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | NH860　14:20–19:15 | NH813　01:35–05:15 | **HK$6,184** | TeaFlight · 2026-12-29 18:44 |
| [2027-01-31 至 2027-02-05](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270131/20270205?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | NH814　00:15–05:00 | NH813　01:45–05:45 | **HK$6,198** | TeaFlight · 2026-12-30 10:38 |
| [2027-03-26 至 2027-04-10](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270326/20270410?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | NH860　14:20–19:15 | NH813　01:35–05:15 | **HK$6,213** | TeaFlight · 2026-12-29 19:05 |
| [2027-03-03 至 2027-03-09](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270303/20270309?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | JL26　15:35–20:25 | JL29　09:35–13:50 | **HK$6,578** | TeaFlight · 2026-12-30 11:02 |
| [2027-03-24 至 2027-04-08](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270324/20270408?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | JL26　15:35–20:25 | JL29　09:55–13:30 | **HK$6,601** | TeaFlight · 2026-12-29 18:44 |
| [2027-03-05 至 2027-03-09](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270305/20270309?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | JL26　15:35–20:25 | JL29　09:35–13:50 | **HK$6,608** | TeaFlight · 2026-12-30 10:28 |
| [2027-03-03 至 2027-03-07](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270303/20270307?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | JL26　15:35–20:25 | JL29　09:35–13:50 | **HK$6,778** | TeaFlight · 2026-12-29 17:55 |
| [2027-03-24 至 2027-04-02](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270324/20270402?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | JL26　15:35–20:25 | JL29　09:55–13:30 | **HK$6,804** | TeaFlight · 2026-12-29 19:05 |
| [2027-03-11 至 2027-03-15](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270311/20270315?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | JL26　15:35–20:25 | JL29　09:35–13:50 | **HK$6,891** | TeaFlight · 2026-12-30 11:03 |
| [2027-01-28 至 2027-02-11](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270128/20270211?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | CX542　16:30–21:15 | CX543　10:10–14:25 | **HK$7,666** | TeaFlight · 2026-12-30 10:31 |
| [2027-02-28 至 2027-03-09](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270228/20270309?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | CX542　16:30–21:15 | CX543　10:10–14:25 | **HK$7,677** | TeaFlight · 2026-12-30 10:31 |
| [2027-03-24 至 2027-04-02](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270324/20270402?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | CX542　16:30–21:15 | CX543　10:05–13:50 | **HK$8,111** | TeaFlight · 2026-12-29 19:03 |
| [2027-03-26 至 2027-04-10](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270326/20270410?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | JL26　15:35–20:25 | JL29　09:55–13:30 | **HK$8,986** | TeaFlight · 2026-12-29 19:05 |
| [2027-03-26 至 2027-04-10](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270326/20270410?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | CX542　16:30–21:15 | CX543　10:05–13:50 | **HK$9,581** | TeaFlight · 2026-12-29 19:03 |
| [2027-03-24 至 2027-04-08](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270324/20270408?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | CX542　16:30–21:15 | CX543　10:05–13:50 | **HK$9,623** | TeaFlight · 2026-12-29 18:42 |
| [2027-01-21 至 2027-02-06](https://www.skyscanner.com.hk/transport/flights/hkg/hnd/20270121/20270206?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1) | CX542　16:30–21:15 | CX543　10:10–14:25 | **HK$9,666** | TeaFlight · 2026-12-29 21:16 |
<!-- end board -->

為一位成人比較香港（HKG）及東京羽田（HND）之間的直航經濟艙來回票。介面以香港時間標示查價時間，航班起降時間則為當地時間，跨日到埗顯示 +1。

**TeaFlight** 嘅連稅價會核對售票頁入面嘅票價、稅費同總額。**Google Flights** 嘅來回搜尋結果只作參考，未經售票頁確認。兩者都要同 FlightConnections 兩程當日班表對照航空公司、班號同時間。排除聯營、轉機、成田、分開出票同指定優惠。票價同機位以付款前嘅訂票頁為準。

首頁景色採用 [Unsplash 相片](https://images.unsplash.com/photo-1528164344705-47542687000d)，按 [Unsplash 授權](https://unsplash.com/license) 使用。

## 使用

下載整份專案並解壓，打開 `index.html` 就可以查看、排列及收藏。GitHub Pages 使用 main 分支根目錄。網站顯示發佈時取得的公開報價，15 分鐘後標示為舊報價，48 小時後自動隱藏。每張航班卡詳情頁均提供一鍵直達 **Google Flights**（預選香港 ⇄ 羽田直航、經濟艙、港幣最低價排序）及 Skyscanner 的核價連結。

## 維護票價

### 公開查價同後備來源

公開版毋須私人 key。後台先查售票頁，連唔到工作程序就嘗試執行環境嘅獨立瀏覽器。兩次載入都冇航班列表就會停止重複等候。遇到驗證要求會停止相應來源。每張核實過嘅票都會單獨保存，核唔到新價唔會改舊價嘅時間。零報價時亦會發佈覆蓋紀錄，然後喺 GitHub Actions 標示失敗，方便跟進。

如維護者有專供公開服務使用嘅額度，可以透過 GitHub Actions Repository Secrets 設定 `SERPAPI_API_KEY` 或 `SEARCHAPI_API_KEY`。只會補查缺價嘅日期同航司。唔好將使用者嘅私人 key 放入儲存庫、共享設定、日誌或聊天。可用 `GOOGLE_FLIGHTS_MAX_CALLS` 限制每輪後備查詢次數。供應商可改變額度、計費或條款，請喺供應商管理頁設定適合嘅上限。

### 本地瀏覽器備援

未設定後台 API key 時，在已安裝 Node.js 24.5+ 及 Chrome 或 Chromium 的電腦執行 `npm ci`、`npm test` 及 `npm run refresh` 會沿用原本的 Skyscanner + TeaFlight 流程。可透過 `CHROMIUM_PATH` 指定瀏覽器路徑。遇到驗證會停止，不會填寫旅客資料、留位或付款。

另可用 `node --test collector/*.browser.mjs` 測試手機觸控同電腦拖曳。測試會攔截查價請求，唔會送去售票網站。

更新成功後提交 `fares.js`、`schedule.js` 及 `README.md`。沒有新報價就保留原紀錄與原查價時間。工作日曆涵蓋至 2027 年底，之後須按香港政府公佈補充。

### 自動更新

[查看 GitHub Actions 執行記錄](https://github.com/heymian-dotcom/haneda-flights/actions/workflows/prices.yml) · 每日約香港時間 08:17 及 20:17 自動執行，並支援在 Actions 頁面手動觸發（可選填指定 `YYYY-MM-DD/YYYY-MM-DD` 日期組合）。每輪會以當日營運班表核對去回班號同時間，再發佈去 GitHub Pages。

除咗查價日期，亦會輪換抽查雙向羽田直航班表。首頁「羽田直航班表」會列出最近查到嘅班號、日期同當地時間。首次見到嘅班號會標記 14 日，首次見到嘅時間同正式首航日期可能唔同。未核實票價嘅班次只供參考。


### 即時服務與限制

GitHub Pages 提供公開介面。即時查價及後台查價共用獨立佇列及隔離嘅瀏覽器工作程序，同一時間處理一輪，同組查詢共用進度。工作程序只接受指定航線、符合日期限制嘅任務。後台連唔到瀏覽器服務時，會試用 GitHub 執行環境嘅瀏覽器。瀏覽器服務休眠、來源改版或要求驗證時，無法保證查價成功。一般要幾分鐘。工作程序會按每組日期已知低價先查最有機會慳錢嘅班次，再查其餘航司。首頁將 15 分鐘前嘅總額標成上次報價，瀏覽器及查價服務只會讀取 48 小時內嘅歷史連稅價。唔會自動落單或輸入旅客資料。若無有效報價，可另睇上次結果。

推薦按實際連稅價及請假日數排序。最低價相同時揀較少假，最慳假相同時揀較低價。如果有平過最慳假方案、比最低價貴唔超過兩成，而且每慳一日假嘅額外票價更低嘅選擇，亦會優先顯示。同一航司同一對日期查到新班號時，舊班嘅上次報價會保留喺紀錄，唔再用嚟排首頁推介。未核實全部供應商、官網或全部日期，唔保證全市場最低。
