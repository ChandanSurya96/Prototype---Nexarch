function mountTradingViewWidget(containerId, scriptName, config) {
  const container = document.getElementById(containerId);
  if (!container) return;

  const widgetHost = document.createElement("div");
  widgetHost.className = "tradingview-widget-container__widget";
  container.appendChild(widgetHost);

  const copyright = document.createElement("div");
  copyright.className = "tradingview-widget-copyright";
  container.appendChild(copyright);

  const script = document.createElement("script");
  script.src = `https://s3.tradingview.com/external-embedding/${scriptName}`;
  script.type = "text/javascript";
  script.async = true;
  script.textContent = JSON.stringify(config);
  container.appendChild(script);
}

mountTradingViewWidget("indices-widget", "embed-widget-market-overview.js", {
  colorTheme: "light",
  dateRange: "12M",
  showChart: true,
  locale: "en",
  width: "100%",
  height: "360",
  largeChartUrl: "",
  isTransparent: false,
  showSymbolLogo: true,
  showFloatingTooltip: false,
  plotLineColorGrowing: "rgba(11, 110, 79, 1)",
  plotLineColorFalling: "rgba(235, 87, 87, 1)",
  gridLineColor: "rgba(240, 243, 250, 0)",
  scaleFontColor: "rgba(120, 123, 134, 1)",
  belowLineFillColorGrowing: "rgba(11, 110, 79, 0.12)",
  belowLineFillColorFalling: "rgba(235, 87, 87, 0.12)",
  belowLineFillColorGrowingBottom: "rgba(11, 110, 79, 0)",
  belowLineFillColorFallingBottom: "rgba(235, 87, 87, 0)",
  symbolActiveColor: "rgba(11, 110, 79, 0.2)",
  tabs: [
    {
      title: "India",
      symbols: [
        { s: "NSE:NIFTY", d: "NIFTY 50" },
        { s: "BSE:SENSEX", d: "SENSEX" },
        { s: "NSE:BANKNIFTY", d: "NIFTY BANK" },
        { s: "NSE:CNXIT", d: "NIFTY IT" }
      ]
    }
  ]
});

mountTradingViewWidget("stocks-widget", "embed-widget-symbol-overview.js", {
  symbols: [
    ["NSE:RELIANCE|1D"],
    ["NSE:TCS|1D"],
    ["NSE:INFY|1D"],
    ["NSE:HDFCBANK|1D"],
    ["NSE:ICICIBANK|1D"],
    ["NSE:SBIN|1D"]
  ],
  chartOnly: false,
  width: "100%",
  height: "460",
  locale: "en",
  colorTheme: "light",
  autosize: true,
  showVolume: true,
  showMA: false,
  hideDateRanges: false,
  hideMarketStatus: false,
  hideSymbolLogo: false,
  scalePosition: "right",
  scaleMode: "Normal",
  fontFamily: "IBM Plex Sans, sans-serif",
  fontSize: "10",
  noTimeScale: false,
  valuesTracking: "1",
  changeMode: "price-and-percent",
  chartType: "area",
  lineWidth: 2,
  lineType: 0
});

mountTradingViewWidget("heatmap-widget", "embed-widget-stock-heatmap.js", {
  dataSource: "NSE",
  blockSize: "market_cap_basic",
  blockColor: "change",
  locale: "en",
  symbolUrl: "",
  colorTheme: "light",
  exchanges: [],
  hasTopBar: true,
  isDataSetEnabled: false,
  isZoomEnabled: true,
  hasSymbolTooltip: true,
  width: "100%",
  height: "460"
});

function updateIndiaTime() {
  const el = document.getElementById("market-time");
  if (!el) return;

  const formatter = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true
  });

  const date = new Date();
  const day = date.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short" });
  const isWeekend = day === "Sat" || day === "Sun";
  const status = isWeekend ? "Market Closed" : "Market Session Day";

  el.textContent = `India Time: ${formatter.format(date)} | ${status}`;
}

updateIndiaTime();
setInterval(updateIndiaTime, 1000);