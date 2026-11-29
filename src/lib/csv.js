// CSV import/export for trades.

import { getAdjustedPnl, getRMultiple } from "./tradeUtils";

// RFC 4180-ish parser: quoted fields, escaped quotes, commas/semicolons/tabs, CRLF.
export function parseCsv(text) {
    const clean = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text; // strip UTF-8 BOM
    const firstLine = clean.split(/\r?\n/, 1)[0] || "";
    const delimiter = [",", ";", "\t"].reduce((best, d) => (firstLine.split(d).length > firstLine.split(best).length ? d : best), ",");

    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;
    for (let i = 0; i < clean.length; i++) {
        const c = clean[i];
        if (inQuotes) {
            if (c === '"' && clean[i + 1] === '"') { field += '"'; i++; }
            else if (c === '"') inQuotes = false;
            else field += c;
        } else if (c === '"') inQuotes = true;
        else if (c === delimiter) { row.push(field); field = ""; }
        else if (c === "\n" || c === "\r") {
            if (c === "\r" && clean[i + 1] === "\n") i++;
            row.push(field); field = "";
            if (row.some((v) => v.trim() !== "")) rows.push(row);
            row = [];
        } else field += c;
    }
    row.push(field);
    if (row.some((v) => v.trim() !== "")) rows.push(row);

    const [header = [], ...body] = rows;
    // Make duplicate headers unique (MT4 exports have two "Price" columns: open & close)
    const seen = {};
    const headers = header.map((h) => {
        const name = h.trim() || "Column";
        seen[name] = (seen[name] || 0) + 1;
        return seen[name] > 1 ? `${name} (${seen[name]})` : name;
    });
    return { headers, rows: body.map((r) => headers.map((_, i) => (r[i] ?? "").trim())) };
}

// Fields the importer understands, with header aliases used for auto-detection.
export const IMPORT_FIELDS = [
    { key: "asset", label: "Asset / symbol", required: true, aliases: ["asset", "symbol", "item", "instrument", "market", "pair", "ticker"] },
    { key: "direction", label: "Direction (buy/sell, long/short)", required: true, aliases: ["direction", "type", "side", "action", "position", "buy/sell"] },
    { key: "entry", label: "Entry price", required: true, aliases: ["entry", "entry price", "open price", "price", "openprice", "avg entry"] },
    { key: "exit", label: "Exit price", required: true, aliases: ["exit", "exit price", "close price", "price (2)", "closeprice", "avg exit"] },
    { key: "startDate", label: "Open time", required: true, aliases: ["opened", "open time", "opentime", "entry time", "open date", "date", "time", "start date"] },
    { key: "endDate", label: "Close time", aliases: ["closed", "close time", "closetime", "exit time", "close date", "end date", "time (2)"] },
    { key: "positionSize", label: "Size / volume", aliases: ["size", "position size", "volume", "lots", "quantity", "qty", "amount", "units"] },
    { key: "stopLoss", label: "Stop loss", aliases: ["stop loss", "stoploss", "sl", "s / l", "s/l", "stop"] },
    { key: "takeProfit", label: "Take profit", aliases: ["take profit", "takeprofit", "tp", "t / p", "t/p", "target"] },
    { key: "actualPnl", label: "Actual P&L (account currency)", aliases: ["profit", "pnl", "p&l", "p/l", "net profit", "realized pnl", "realised pnl", "gross p&l"] },
    { key: "fees", label: "Fees / commission", aliases: ["fees", "fee", "commission", "commissions"] },
    { key: "pips", label: "Pips", aliases: ["pips"] },
    { key: "setup", label: "Setup / strategy", aliases: ["setup", "strategy", "tag", "tags"] },
    { key: "review", label: "Notes / review", aliases: ["review", "notes", "note", "comment", "comments"] },
];

const norm = (s) => s.toLowerCase().replace(/[_\-.]/g, " ").replace(/\s+/g, " ").trim();

export function guessMapping(headers) {
    const mapping = {};
    const used = new Set();
    for (const field of IMPORT_FIELDS) {
        const match = headers.find((h) => !used.has(h) && field.aliases.includes(norm(h)));
        if (match) { mapping[field.key] = match; used.add(match); }
    }
    return mapping;
}

const num = (v) => {
    if (v == null || v === "") return null;
    // Accept "1 234,56", "1,234.56", "$-12.50"
    let s = String(v).replace(/[^\d,.\-eE]/g, "");
    if (s.includes(",") && s.includes(".")) s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
    else if (s.includes(",")) s = s.replace(",", ".");
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
};

const parseDate = (v) => {
    if (!v) return null;
    // MT4/MT5 style "2026.11.03 08:05:00"
    const s = String(v).trim().replace(/^(\d{4})\.(\d{2})\.(\d{2})/, "$1-$2-$3");
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : d;
};

const parseDirection = (v) => {
    const s = String(v || "").toLowerCase();
    if (/^(buy|long|b|bull)/.test(s)) return "long";
    if (/^(sell|short|s|bear)/.test(s)) return "short";
    return null;
};

// Convert CSV rows into TradeInput objects. Returns { trades, problems }.
export function rowsToTrades(rows, headers, mapping) {
    const col = (row, key) => (mapping[key] ? row[headers.indexOf(mapping[key])] : undefined);
    const trades = [];
    const problems = [];
    rows.forEach((row, i) => {
        const asset = (col(row, "asset") || "").trim();
        const direction = parseDirection(col(row, "direction"));
        const entry = num(col(row, "entry"));
        const exit = num(col(row, "exit"));
        const start = parseDate(col(row, "startDate"));
        const end = parseDate(col(row, "endDate")) || start;
        const issues = [];
        if (!asset) issues.push("missing asset");
        if (!direction) issues.push("direction must be buy/sell or long/short");
        if (!(entry > 0)) issues.push("invalid entry price");
        if (!(exit > 0)) issues.push("invalid exit price");
        if (!start) issues.push("invalid open time");
        if (issues.length) {
            problems.push({ row: i + 2, message: issues.join(", ") }); // +2: header row + 1-based
            return;
        }
        const actualPnl = num(col(row, "actualPnl"));
        const move = direction === "long" ? exit - entry : entry - exit;
        const result = actualPnl != null ? actualPnl : move;
        const pips = num(col(row, "pips"));
        trades.push({
            asset: asset.toUpperCase(),
            direction,
            entry,
            exit,
            startDate: start.toISOString(),
            endDate: (end < start ? start : end).toISOString(),
            status: Math.abs(result) < 1e-9 ? "breakeven" : result > 0 ? "winner" : "loser",
            positionSize: num(col(row, "positionSize")),
            stopLoss: num(col(row, "stopLoss")) || null,
            takeProfit: num(col(row, "takeProfit")) || null,
            actualPnl,
            fees: (() => { const f = num(col(row, "fees")); return f == null ? null : Math.abs(f); })(),
            pips: pips == null ? null : Math.round(pips),
            setup: col(row, "setup") || null,
            review: col(row, "review") || "",
            mistakes: [],
        });
    });
    return { trades, problems };
}

/* ------------------------------ Export ------------------------------ */
const cell = (v) => {
    if (v == null) return "";
    const s = Array.isArray(v) ? v.join("; ") : String(v);
    return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function tradesToCsv(trades, profile) {
    const columns = [
        ["Opened", (t) => t.startDate],
        ["Closed", (t) => t.endDate],
        ["Asset", (t) => t.asset],
        ["Direction", (t) => t.direction],
        ["Status", (t) => t.status],
        ["Entry price", (t) => t.entry],
        ["Exit price", (t) => t.exit],
        ["Stop loss", (t) => t.stopLoss],
        ["Take profit", (t) => t.takeProfit],
        ["Size", (t) => t.positionSize],
        ["Pips", (t) => t.pips],
        ["Fees", (t) => t.fees],
        ["Actual P&L", (t) => t.actualPnl],
        ["Net P&L", (t) => getAdjustedPnl(t, profile).toFixed(2)],
        ["R multiple", (t) => getRMultiple(t)],
        ["Setup", (t) => t.setup],
        ["Followed plan", (t) => (t.followedPlan == null ? "" : t.followedPlan ? "yes" : "no")],
        ["Session", (t) => t.session],
        ["Emotion", (t) => t.emotion],
        ["Confidence", (t) => t.confidence],
        ["Mistakes", (t) => t.mistakes],
        ["Review", (t) => t.review],
    ];
    const lines = [columns.map(([h]) => cell(h)).join(",")];
    for (const t of trades) lines.push(columns.map(([, get]) => cell(get(t))).join(","));
    return String.fromCharCode(0xfeff) + lines.join("\r\n"); // BOM so Excel opens UTF-8 correctly
}

export function downloadFile(filename, content, type = "text/csv;charset=utf-8") {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Sample template users can download and fill in
export const CSV_TEMPLATE = [
    "Opened,Closed,Asset,Direction,Entry price,Exit price,Stop loss,Take profit,Size,Fees,Actual P&L,Setup,Review",
    "2026-11-03 08:05,2026-11-03 10:35,GBP/JPY,long,199.42,200.18,199.05,200.30,500,5,,London breakout,Good breakout",
    "2026-11-09 13:20,2026-11-09 14:05,SOL/USDT,long,148.2,147.1,145.5,155,60,5,,Breakout retest,Revenge trade",
].join("\r\n");
