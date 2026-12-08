export const OVERLAY_CSS = `
:host { all: initial; }
* { box-sizing: border-box; }
.box {
  position: fixed; z-index: 2147483647; width: 300px; pointer-events: auto;
  font: 13px/1.4 "Segoe UI", system-ui, -apple-system, sans-serif; color: #e8eef2;
  background: #10212b; border: 2px solid #2b4654; border-radius: 14px;
  box-shadow: 0 12px 32px rgba(0,0,0,.35); overflow: hidden; user-select: none;
}
.box.min { width: 180px; }
.head { display: flex; align-items: center; gap: 6px; padding: 7px 10px; background: #0b1820; cursor: grab; }
.head:active { cursor: grabbing; }
.brand { font-weight: 700; color: #f5b83d; }
.phase { flex: 1; color: #9fb4c0; font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.icon-btn { all: unset; cursor: pointer; padding: 2px 6px; border-radius: 6px; color: #c9d6dd; }
.icon-btn:hover { background: #1d3340; }
.body { padding: 10px 12px 12px; }
.name { font-weight: 600; font-size: 14px; margin-bottom: 4px; }
.badges { color: #9fb4c0; font-size: 12px; }
.target { margin: 6px 0; font-size: 12px; }
.target.ok { color: #6fd39a; }
.target.warn { color: #f5b83d; }
.target a { color: #7cc4ff; }
.clock { font: 700 30px/1.1 ui-monospace, "Cascadia Mono", Consolas, monospace; letter-spacing: .5px; margin: 8px 0 2px; font-variant-numeric: tabular-nums; }
.count { font: 600 16px ui-monospace, Consolas, monospace; font-variant-numeric: tabular-nums; }
.min .clock { font-size: 20px; margin: 4px 0 0; }
.sync { font-size: 11px; color: #9fb4c0; margin-top: 4px; }
.tip { margin-top: 8px; padding: 8px; border-radius: 8px; background: #172d39; font-size: 12.5px; }
.tip.big { font-size: 15px; font-weight: 700; text-align: center; }
.result { display: flex; gap: 6px; margin-top: 8px; }
.result button { all: unset; flex: 1; text-align: center; cursor: pointer; padding: 7px 0; border-radius: 8px; font-weight: 600; }
.result button.won { background: #1f6f47; } .result button.won:hover { background: #26875a; }
.result button.lost { background: #6d2a2a; } .result button.lost:hover { background: #873535; }
.click { font-size: 12px; color: #9fb4c0; margin-top: 6px; }
.t-white .clock { color: #e8eef2; }
.t-amber { border-color: #f5b83d; } .t-amber .clock { color: #f5b83d; }
.t-red { border-color: #ef5350; } .t-red .clock { color: #ef5350; }
.t-green { border-color: #4cd38a; } .t-green .clock { color: #4cd38a; }
.flash { animation: flash .5s steps(2, start) infinite; }
@keyframes flash { 50% { border-color: #e8eef2; box-shadow: 0 0 0 6px rgba(76,211,138,.45); } }
@media (prefers-reduced-motion: reduce) { .flash { animation: none; } }
.hidden { display: none !important; }
`;
