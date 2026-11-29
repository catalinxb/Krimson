import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
    motion as Motion,
    useInView,
    useMotionValue,
    useReducedMotion,
    useSpring,
    useTransform,
    animate,
} from "framer-motion";
import {
    ArrowRight,
    ArrowUpRight,
    LineChart,
    ShieldCheck,
    NotebookPen,
    Image as ImageIcon,
    WifiOff,
    Target,
    TrendingUp,
    Sparkles,
} from "lucide-react";
import { Logo } from "../components/kit";
import { useAuth } from "../context/AuthContext";

/* ---------------------------------------------------------------
   Live candlestick background (random walk, scrolls in real time)
---------------------------------------------------------------- */
const CANDLE_COUNT = 56;

function nextCandle(prevClose) {
    const drift = (Math.random() - 0.46) * 7;
    const open = prevClose;
    const close = Math.max(20, Math.min(180, open + drift));
    const high = Math.max(open, close) + Math.random() * 5;
    const low = Math.min(open, close) - Math.random() * 5;
    return { open, close, high, low, id: Math.random().toString(36).slice(2) };
}

function seedCandles() {
    const out = [];
    let close = 90;
    for (let i = 0; i < CANDLE_COUNT; i++) {
        const c = nextCandle(close);
        out.push(c);
        close = c.close;
    }
    return out;
}

function LiveCandles() {
    const reduce = useReducedMotion();
    const [candles, setCandles] = useState(seedCandles);

    useEffect(() => {
        if (reduce) return;
        const id = setInterval(() => {
            setCandles((prev) => [...prev.slice(1), nextCandle(prev[prev.length - 1].close)]);
        }, 900);
        return () => clearInterval(id);
    }, [reduce]);

    const W = 1200;
    const H = 200;
    const step = W / CANDLE_COUNT;
    // Auto-scale to the visible range so the chart always fills its height
    const lo = Math.min(...candles.map((c) => c.low));
    const hi = Math.max(...candles.map((c) => c.high));
    const scale = (H - 16) / Math.max(1, hi - lo);
    const y = (v) => H - 8 - (v - lo) * scale;

    // 8-period moving average line
    const ma = candles.map((_, i) => {
        const slice = candles.slice(Math.max(0, i - 7), i + 1);
        return slice.reduce((s, c) => s + c.close, 0) / slice.length;
    });
    const maPath = ma.map((v, i) => `${i === 0 ? "M" : "L"}${(i * step + step / 2).toFixed(1)},${y(v).toFixed(1)}`).join(" ");

    return (
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-full w-full" aria-hidden="true">
            <defs>
                <filter id="maGlow" x="-10%" y="-50%" width="120%" height="200%">
                    <feGaussianBlur stdDeviation="3" result="b" />
                    <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
                </filter>
            </defs>
            {candles.map((c, i) => {
                const up = c.close >= c.open;
                const x = i * step + step / 2;
                const color = up ? "#22c55e" : "#f43f5e";
                const isLast = i === candles.length - 1;
                return (
                    <g key={c.id} opacity={isLast ? 1 : 0.18 + (i / CANDLE_COUNT) * 0.5}>
                        <line x1={x} x2={x} y1={y(c.high)} y2={y(c.low)} stroke={isLast ? "#dc2626" : color} strokeWidth="1.2" />
                        <rect
                            x={x - step * 0.3}
                            width={step * 0.6}
                            y={y(Math.max(c.open, c.close))}
                            height={Math.max(1.5, Math.abs(c.close - c.open) * scale)}
                            rx="1"
                            fill={isLast ? "#dc2626" : color}
                        />
                    </g>
                );
            })}
            <path d={maPath} fill="none" stroke="#dc2626" strokeWidth="2" filter="url(#maGlow)" opacity="0.85" />
        </svg>
    );
}

/* ---------------------------------------------------------------
   Ticker tape
---------------------------------------------------------------- */
const TICKERS = [
    ["BTC/USDT", "67,412.50", 2.41], ["ETH/USDT", "3,284.10", -0.86], ["EUR/USD", "1.0842", 0.12],
    ["XAU/USD", "2,381.40", 0.64], ["SOL/USDT", "148.22", 4.18], ["GBP/JPY", "199.84", -0.31],
    ["NAS100", "18,402.7", 1.07], ["US30", "39,118.0", -0.22], ["USD/JPY", "156.21", 0.18],
    ["AAPL", "211.38", 0.93], ["TSLA", "182.60", -2.14], ["NVDA", "1,104.9", 3.27],
];

function TickerTape() {
    const row = [...TICKERS, ...TICKERS];
    return (
        <div className="relative overflow-hidden border-y border-white/[0.06] bg-black/40 backdrop-blur-sm [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]">
            <div className="flex w-max animate-marquee gap-10 py-3">
                {row.map(([sym, px, chg], i) => (
                    <div key={i} className="flex items-center gap-2.5 text-xs whitespace-nowrap">
                        <span className="font-semibold text-white/80">{sym}</span>
                        <span className="num text-white/50">{px}</span>
                        <span className={`num font-medium ${chg >= 0 ? "text-success" : "text-destructive"}`}>
                            {chg >= 0 ? "▲" : "▼"} {Math.abs(chg).toFixed(2)}%
                        </span>
                    </div>
                ))}
            </div>
        </div>
    );
}

/* ---------------------------------------------------------------
   Headline with staggered word reveal + rotating verb
---------------------------------------------------------------- */
const ROTATING = ["journaled.", "measured.", "reviewed.", "mastered."];

function RotatingWord() {
    const reduce = useReducedMotion();
    const [i, setI] = useState(0);
    useEffect(() => {
        if (reduce) return;
        const id = setInterval(() => setI((v) => (v + 1) % ROTATING.length), 2200);
        return () => clearInterval(id);
    }, [reduce]);
    return (
        <span className="relative inline-grid overflow-hidden align-bottom">
            {/* reserve width of longest word */}
            <span className="invisible col-start-1 row-start-1">mastered.</span>
            <Motion.span
                key={ROTATING[i]}
                initial={{ y: "100%", opacity: 0 }}
                animate={{ y: "0%", opacity: 1 }}
                exit={{ y: "-100%", opacity: 0 }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                className="col-start-1 row-start-1 text-primary"
            >
                {ROTATING[i]}
            </Motion.span>
        </span>
    );
}

function RevealWords({ text, className, delay = 0 }) {
    return (
        <span className={className}>
            {text.split(" ").map((w, i) => (
                <span key={i} className="inline-block overflow-hidden align-bottom pb-[0.08em]">
                    <Motion.span
                        className="inline-block"
                        initial={{ y: "110%" }}
                        animate={{ y: 0 }}
                        transition={{ duration: 0.8, delay: delay + i * 0.07, ease: [0.22, 1, 0.36, 1] }}
                    >
                        {w}&nbsp;
                    </Motion.span>
                </span>
            ))}
        </span>
    );
}

/* ---------------------------------------------------------------
   3D dashboard mockup with mouse parallax
---------------------------------------------------------------- */
function DashboardMockup() {
    const ref = useRef(null);
    const reduce = useReducedMotion();
    const mx = useMotionValue(0);
    const my = useMotionValue(0);
    const rx = useSpring(useTransform(my, [-0.5, 0.5], [10, -10]), { stiffness: 120, damping: 18 });
    const ry = useSpring(useTransform(mx, [-0.5, 0.5], [-12, 12]), { stiffness: 120, damping: 18 });

    const onMove = (e) => {
        if (reduce || !ref.current) return;
        const r = ref.current.getBoundingClientRect();
        mx.set((e.clientX - r.left) / r.width - 0.5);
        my.set((e.clientY - r.top) / r.height - 0.5);
    };
    const onLeave = () => { mx.set(0); my.set(0); };

    const bars = [34, 52, 28, 61, 47, 72, 58, 84, 66, 92, 78, 100];
    const equity = "M0,88 L30,80 L60,84 L90,66 L120,70 L150,52 L180,58 L210,40 L240,44 L270,26 L300,30 L330,12";

    return (
        <div ref={ref} onMouseMove={onMove} onMouseLeave={onLeave} className="relative [perspective:1400px]">
            <Motion.div
                style={{ rotateX: rx, rotateY: ry, transformStyle: "preserve-3d" }}
                initial={{ opacity: 0, y: 60 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 1.1, delay: 0.5, ease: [0.22, 1, 0.36, 1] }}
                className="relative"
            >
                {/* main window */}
                <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#0d0d10]/90 shadow-[0_40px_120px_-30px_rgba(220,38,38,0.45)] backdrop-blur-xl">
                    <div className="flex items-center gap-1.5 border-b border-white/[0.06] px-4 py-3">
                        <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
                        <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
                        <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
                        <span className="ml-3 text-[11px] text-white/40">krimson / terminal</span>
                    </div>
                    <div className="grid gap-4 p-5 sm:grid-cols-3">
                        <div className="sm:col-span-2">
                            <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-white/40">Equity · 90 days</div>
                            <div className="num mt-1.5 text-3xl font-semibold text-white">$48,920.<span className="text-white/40">40</span></div>
                            <div className="num mt-1 text-xs text-success">▲ +18.6% this quarter</div>
                            <svg viewBox="0 0 330 100" className="mt-4 h-28 w-full" preserveAspectRatio="none">
                                <defs>
                                    <linearGradient id="mockFill" x1="0" x2="0" y1="0" y2="1">
                                        <stop offset="0%" stopColor="#dc2626" stopOpacity="0.4" />
                                        <stop offset="100%" stopColor="#dc2626" stopOpacity="0" />
                                    </linearGradient>
                                </defs>
                                <Motion.path
                                    d={`${equity} L330,100 L0,100 Z`}
                                    fill="url(#mockFill)"
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    transition={{ delay: 1.6, duration: 0.8 }}
                                />
                                <Motion.path
                                    d={equity}
                                    fill="none"
                                    stroke="#dc2626"
                                    strokeWidth="2.5"
                                    strokeLinecap="round"
                                    initial={{ pathLength: 0 }}
                                    animate={{ pathLength: 1 }}
                                    transition={{ delay: 1, duration: 1.6, ease: "easeInOut" }}
                                />
                            </svg>
                        </div>
                        <div className="space-y-3">
                            {[["Win rate", "64.2%", "text-white"], ["Profit factor", "2.31", "text-success"], ["Avg R:R", "1 : 2.4", "text-white"]].map(([l, v, c]) => (
                                <div key={l} className="rounded-xl border border-white/[0.06] bg-white/[0.03] p-3">
                                    <div className="text-[10px] uppercase tracking-[0.12em] text-white/40">{l}</div>
                                    <div className={`num mt-1 text-lg font-semibold ${c}`}>{v}</div>
                                </div>
                            ))}
                        </div>
                    </div>
                    <div className="flex h-24 items-end gap-1.5 border-t border-white/[0.06] px-5 pb-4 pt-3">
                        {bars.map((h, i) => (
                            <Motion.div
                                key={i}
                                className={`flex-1 rounded-sm ${i % 4 === 2 ? "bg-destructive/70" : "bg-success/70"}`}
                                initial={{ height: 0 }}
                                animate={{ height: `${h}%` }}
                                transition={{ delay: 1.2 + i * 0.05, duration: 0.5 }}
                            />
                        ))}
                    </div>
                </div>

                {/* floating cards */}
                <div className="absolute -left-10 bottom-28 hidden sm:block [transform:translateZ(60px)]">
                    <div className="animate-float rounded-xl border border-white/10 bg-[#141418]/95 p-3 pr-5 shadow-2xl backdrop-blur-xl">
                        <div className="flex items-center gap-3">
                            <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-success/15 text-success"><TrendingUp className="h-4 w-4" /></span>
                            <div>
                                <div className="text-xs font-semibold text-white">BTC/USDT closed</div>
                                <div className="num text-xs text-success">+$2,700.00 · +6.35%</div>
                            </div>
                        </div>
                    </div>
                </div>
                <div className="absolute -right-5 -bottom-6 hidden sm:block [transform:translateZ(90px)]">
                    <div className="animate-float-delayed rounded-xl border border-primary/30 bg-[#141418]/95 p-3 pr-5 shadow-[0_20px_60px_-20px_rgba(220,38,38,0.6)] backdrop-blur-xl">
                        <div className="flex items-center gap-3">
                            <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-primary/15 text-primary"><Target className="h-4 w-4" /></span>
                            <div>
                                <div className="text-xs font-semibold text-white">Avg R this month</div>
                                <div className="num text-xs text-success">+1.42R per trade</div>
                            </div>
                        </div>
                    </div>
                </div>
            </Motion.div>
        </div>
    );
}

/* ---------------------------------------------------------------
   Count-up stat
---------------------------------------------------------------- */
function CountUp({ to, decimals = 0, prefix = "", suffix = "" }) {
    const ref = useRef(null);
    const inView = useInView(ref, { once: true, margin: "-80px" });
    const [val, setVal] = useState(0);
    useEffect(() => {
        if (!inView) return;
        const controls = animate(0, to, { duration: 1.8, ease: [0.22, 1, 0.36, 1], onUpdate: setVal });
        return () => controls.stop();
    }, [inView, to]);
    return (
        <span ref={ref} className="num">
            {prefix}{val.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}{suffix}
        </span>
    );
}

function FadeIn({ children, delay = 0, className }) {
    return (
        <Motion.div
            className={className}
            initial={{ opacity: 0, y: 28 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-80px" }}
            transition={{ duration: 0.7, delay, ease: [0.22, 1, 0.36, 1] }}
        >
            {children}
        </Motion.div>
    );
}

/* ---------------------------------------------------------------
   Bento feature visuals
---------------------------------------------------------------- */
function WinRateRing() {
    const ref = useRef(null);
    const inView = useInView(ref, { once: true });
    const r = 44;
    const c = 2 * Math.PI * r;
    return (
        <div ref={ref} className="relative mx-auto h-32 w-32">
            <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
                <circle cx="50" cy="50" r={r} stroke="rgba(255,255,255,0.08)" strokeWidth="8" fill="none" />
                <Motion.circle
                    cx="50" cy="50" r={r} stroke="#dc2626" strokeWidth="8" fill="none" strokeLinecap="round"
                    strokeDasharray={c}
                    initial={{ strokeDashoffset: c }}
                    animate={inView ? { strokeDashoffset: c * (1 - 0.642) } : {}}
                    transition={{ duration: 1.6, ease: [0.22, 1, 0.36, 1] }}
                />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
                <div className="num text-2xl font-semibold text-white"><CountUp to={64.2} decimals={1} suffix="%" /></div>
                <div className="text-[10px] uppercase tracking-[0.14em] text-white/40">win rate</div>
            </div>
        </div>
    );
}

function TimeframeChips() {
    return (
        <div className="flex flex-wrap gap-2">
            {["15m", "1H", "4H", "1D", "1W"].map((tf, i) => (
                <span key={tf} className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${i === 2 ? "border-primary/50 bg-primary/15 text-primary" : "border-white/10 bg-white/[0.03] text-white/50"}`}>
                    {tf}
                </span>
            ))}
        </div>
    );
}

function TwoFACode() {
    return (
        <div className="flex gap-1.5">
            {"482913".split("").map((d, i) => (
                <Motion.span
                    key={i}
                    className="num inline-flex h-10 w-8 items-center justify-center rounded-md border border-white/10 bg-white/[0.04] text-lg font-semibold text-white"
                    initial={{ opacity: 0, y: 8 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{ delay: 0.2 + i * 0.08 }}
                >
                    {d}
                </Motion.span>
            ))}
        </div>
    );
}

function BentoCard({ icon: Icon, title, text, children, className = "", delay = 0 }) {
    return (
        <FadeIn delay={delay} className={className}>
            <div className="group relative h-full overflow-hidden rounded-2xl border border-white/[0.07] bg-gradient-to-b from-white/[0.04] to-transparent p-6 transition-colors duration-300 hover:border-primary/40">
                <div className="pointer-events-none absolute -right-20 -top-20 h-48 w-48 rounded-full bg-primary/0 blur-3xl transition-colors duration-500 group-hover:bg-primary/20" />
                <div className="relative flex h-full flex-col">
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-primary">
                        <Icon className="h-5 w-5" />
                    </span>
                    <h3 className="mt-5 text-lg font-semibold text-white">{title}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-white/50">{text}</p>
                    {children && <div className="mt-6 flex flex-1 items-end">{children}</div>}
                </div>
            </div>
        </FadeIn>
    );
}

/* ---------------------------------------------------------------
   Page
---------------------------------------------------------------- */
export function LandingPage() {
    const { isAuthenticated } = useAuth();
    const primaryHref = isAuthenticated ? "/terminal" : "/register";
    const [scrolled, setScrolled] = useState(false);

    useEffect(() => {
        const onScroll = () => setScrolled(window.scrollY > 12);
        onScroll();
        window.addEventListener("scroll", onScroll, { passive: true });
        return () => window.removeEventListener("scroll", onScroll);
    }, []);

    return (
        // The landing page is always rendered in the dark palette
        <div className="dark min-h-screen overflow-x-hidden bg-[#060608] text-white">
            <div className="noise pointer-events-none fixed inset-0 z-[60]" />

            {/* NAV */}
            <header className={`fixed inset-x-0 top-0 z-50 transition-all duration-300 ${scrolled ? "border-b border-white/[0.06] bg-[#060608]/80 backdrop-blur-xl" : ""}`}>
                <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
                    <Link to="/" aria-label="Krimson home"><Logo /></Link>
                    <nav className="hidden items-center gap-8 text-sm text-white/60 md:flex">
                        <a href="#features" className="transition-colors hover:text-white">Features</a>
                        <a href="#how" className="transition-colors hover:text-white">How it works</a>
                        <a href="#start" className="transition-colors hover:text-white">Get started</a>
                    </nav>
                    <div className="flex items-center gap-2">
                        {isAuthenticated ? (
                            <Link to="/terminal" className="btn btn-primary btn-sm">Open terminal <ArrowRight /></Link>
                        ) : (
                            <>
                                <Link to="/login" className="btn btn-sm text-white/70 hover:text-white">Sign in</Link>
                                <Link to="/register" className="btn btn-primary btn-sm">Get started</Link>
                            </>
                        )}
                    </div>
                </div>
            </header>

            {/* HERO */}
            <section className="relative isolate pt-32 sm:pt-40">
                {/* atmosphere */}
                <div className="pointer-events-none absolute inset-0 -z-10">
                    <div className="absolute left-1/2 top-[-10%] h-[720px] w-[1100px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(220,38,38,0.35),transparent)] blur-2xl" />
                    <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.035)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.035)_1px,transparent_1px)] bg-[size:64px_64px] [mask-image:radial-gradient(ellipse_70%_60%_at_50%_30%,black,transparent)]" />
                    <div className="absolute inset-x-0 top-[110px] h-[520px] opacity-[0.28] [mask-image:radial-gradient(ellipse_75%_70%_at_50%_50%,black_30%,transparent)]">
                        <LiveCandles />
                    </div>
                </div>

                <div className="mx-auto max-w-7xl px-4 sm:px-6">
                    <div className="mx-auto max-w-4xl text-center">
                        <Motion.div
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.6 }}
                            className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 py-1 pl-1 pr-3 text-xs text-white/80 backdrop-blur"
                        >
                            <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white">New</span>
                            P&amp;L calendar, R-multiples &amp; mistake tracking <ArrowUpRight className="h-3 w-3" />
                        </Motion.div>

                        <h1 className="mt-8 text-[clamp(2.75rem,8.5vw,6.75rem)] font-bold leading-[0.92] tracking-[-0.05em]">
                            <RevealWords text="Invisible in the noise." className="block text-white" delay={0.1} />
                            <span className="block">
                                <span className="inline-block overflow-hidden align-bottom pb-[0.08em]">
                                    <Motion.span
                                        className="inline-block text-shimmer"
                                        initial={{ y: "110%" }}
                                        animate={{ y: 0 }}
                                        transition={{ duration: 0.9, delay: 0.45, ease: [0.22, 1, 0.36, 1] }}
                                    >
                                        Clear in the books.
                                    </Motion.span>
                                </span>
                            </span>
                        </h1>

                        <Motion.p
                            initial={{ opacity: 0, y: 16 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.8, delay: 0.8 }}
                            className="mx-auto mt-8 max-w-2xl text-lg text-white/55 sm:text-xl"
                        >
                            The trading journal for people who take their edge seriously. Every trade{" "}
                            <RotatingWord />
                        </Motion.p>

                        <Motion.div
                            initial={{ opacity: 0, y: 16 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.8, delay: 1 }}
                            className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row"
                        >
                            <Link to={primaryHref} className="btn btn-primary btn-lg group relative overflow-hidden px-7">
                                <span className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/25 to-transparent transition-transform duration-700 group-hover:translate-x-full" />
                                {isAuthenticated ? "Enter terminal" : "Start journaling — free"}
                                <ArrowRight className="transition-transform group-hover:translate-x-0.5" />
                            </Link>
                            {!isAuthenticated && (
                                <Link to="/login" className="btn btn-lg border border-white/10 bg-white/[0.03] px-7 text-white/80 backdrop-blur hover:border-white/20 hover:text-white">
                                    Sign in
                                </Link>
                            )}
                        </Motion.div>
                        <Motion.p
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{ delay: 1.3 }}
                            className="mt-4 text-xs text-white/35"
                        >
                            No credit card · Works offline · 2FA protected
                        </Motion.p>
                    </div>

                    <div className="relative mx-auto mt-20 max-w-5xl pb-24">
                        <DashboardMockup />
                    </div>
                </div>

                <TickerTape />
            </section>

            {/* STATS */}
            <section className="relative border-b border-white/[0.06]">
                <div className="mx-auto grid max-w-7xl grid-cols-2 gap-y-10 px-4 py-16 sm:px-6 lg:grid-cols-4">
                    {[
                        { to: 15, suffix: "+", label: "Performance metrics" },
                        { to: 5, label: "Chart timeframes" },
                        { to: 30, suffix: "s", label: "To log a trade" },
                        { to: 100, suffix: "%", label: "Your data, your book" },
                    ].map((s, i) => (
                        <FadeIn key={s.label} delay={i * 0.08} className="text-center lg:border-l lg:border-white/[0.06] lg:first:border-l-0">
                            <div className="text-4xl font-semibold tracking-tight text-white sm:text-5xl">
                                <CountUp to={s.to} suffix={s.suffix || ""} />
                            </div>
                            <div className="mt-2 text-sm text-white/45">{s.label}</div>
                        </FadeIn>
                    ))}
                </div>
            </section>

            {/* FEATURES (bento) */}
            <section id="features" className="relative scroll-mt-20">
                <div className="mx-auto max-w-7xl px-4 py-24 sm:px-6 sm:py-32">
                    <FadeIn className="mx-auto max-w-2xl text-center">
                        <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-primary">
                            <Sparkles className="h-3.5 w-3.5" /> Built for discipline
                        </div>
                        <h2 className="mt-4 text-4xl font-semibold tracking-[-0.03em] text-white sm:text-5xl">
                            Everything your edge needs. <span className="text-white/40">Nothing it doesn't.</span>
                        </h2>
                    </FadeIn>

                    <div className="mt-16 grid gap-4 md:grid-cols-6">
                        <BentoCard
                            className="md:col-span-4"
                            icon={LineChart}
                            title="Analytics that tell the truth"
                            text="Equity curve, monthly P&L, profit factor and average win vs. loss, all calculated live from your own book."
                        >
                            <svg viewBox="0 0 400 90" className="h-24 w-full" preserveAspectRatio="none">
                                <defs>
                                    <linearGradient id="bentoFill" x1="0" x2="0" y1="0" y2="1">
                                        <stop offset="0%" stopColor="#dc2626" stopOpacity="0.35" />
                                        <stop offset="100%" stopColor="#dc2626" stopOpacity="0" />
                                    </linearGradient>
                                </defs>
                                <path d="M0,80 C40,74 60,60 100,62 S160,40 200,44 S260,20 300,26 S360,8 400,6 L400,90 L0,90 Z" fill="url(#bentoFill)" />
                                <Motion.path
                                    d="M0,80 C40,74 60,60 100,62 S160,40 200,44 S260,20 300,26 S360,8 400,6"
                                    fill="none" stroke="#dc2626" strokeWidth="2.5"
                                    initial={{ pathLength: 0 }} whileInView={{ pathLength: 1 }} viewport={{ once: true }}
                                    transition={{ duration: 1.8, ease: "easeInOut" }}
                                />
                            </svg>
                        </BentoCard>
                        <BentoCard className="md:col-span-2" icon={Target} title="Know your real edge" text="Win rate, R-multiples and expectancy by setup, session and asset." delay={0.08}>
                            <WinRateRing />
                        </BentoCard>
                        <BentoCard className="md:col-span-2" icon={NotebookPen} title="Journal in seconds" text="Entry, exit, pips and a written review. Fast enough to do after every trade." delay={0.04}>
                            <div className="w-full space-y-2">
                                {[["EUR/USD", "+42 pips", "text-success"], ["NAS100", "-18 pips", "text-destructive"]].map(([a, p, c]) => (
                                    <div key={a} className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-white/[0.03] px-3 py-2 text-xs">
                                        <span className="font-semibold text-white/80">{a}</span>
                                        <span className={`num ${c}`}>{p}</span>
                                    </div>
                                ))}
                            </div>
                        </BentoCard>
                        <BentoCard className="md:col-span-2" icon={ImageIcon} title="Multi-timeframe charts" text="Paste screenshots and tag them by timeframe for perfect recall." delay={0.08}>
                            <TimeframeChips />
                        </BentoCard>
                        <BentoCard className="md:col-span-2" icon={ShieldCheck} title="Locked down" text="Roles, session timeouts and authenticator-app 2FA." delay={0.12}>
                            <TwoFACode />
                        </BentoCard>
                    </div>
                </div>
            </section>

            {/* HOW IT WORKS */}
            <section id="how" className="relative scroll-mt-20 border-y border-white/[0.06] bg-white/[0.015]">
                <div className="mx-auto max-w-7xl px-4 py-24 sm:px-6 sm:py-32">
                    <FadeIn className="max-w-2xl">
                        <div className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">How it works</div>
                        <h2 className="mt-4 text-4xl font-semibold tracking-[-0.03em] text-white sm:text-5xl">From trade to insight in three steps.</h2>
                    </FadeIn>
                    <div className="relative mt-16 grid gap-10 md:grid-cols-3 md:gap-6">
                        <div className="absolute left-0 right-0 top-6 hidden h-px bg-gradient-to-r from-primary/60 via-white/10 to-transparent md:block" />
                        {[
                            { n: "01", icon: NotebookPen, t: "Log it", d: "Record the setup, entry, exit and your honest review the moment you close." },
                            { n: "02", icon: LineChart, t: "Measure it", d: "Krimson turns your book into win rate, equity curve and monthly performance." },
                            { n: "03", icon: TrendingUp, t: "Improve it", d: "See which setups pay and which mistakes cost you, then trade more of what works." },
                        ].map(({ n, icon: Icon, t, d }, i) => (
                            <FadeIn key={n} delay={i * 0.12} className="relative">
                                <div className="relative z-10 inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-primary/40 bg-[#0d0d10] text-primary shadow-[0_0_30px_-6px_rgba(220,38,38,0.6)]">
                                    <Icon className="h-5 w-5" />
                                </div>
                                <div className="num mt-6 text-xs text-white/30">{n}</div>
                                <h3 className="mt-1 text-xl font-semibold text-white">{t}</h3>
                                <p className="mt-2 max-w-xs text-sm leading-relaxed text-white/50">{d}</p>
                            </FadeIn>
                        ))}
                    </div>
                </div>
            </section>

            {/* OFFLINE STRIP */}
            <section className="mx-auto max-w-7xl px-4 pt-24 sm:px-6">
                <FadeIn className="flex flex-col items-start gap-6 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-6 sm:flex-row sm:items-center sm:p-8">
                    <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/[0.05] text-white/70"><WifiOff className="h-5 w-5" /></span>
                    <div className="flex-1">
                        <h3 className="text-lg font-semibold text-white">Bad Wi-Fi on the trading floor? Doesn't matter.</h3>
                        <p className="mt-1 text-sm text-white/50">Trades are queued locally and synced automatically the moment you're back online.</p>
                    </div>
                </FadeIn>
            </section>

            {/* FINAL CTA */}
            <section id="start" className="relative scroll-mt-20 px-4 py-24 sm:px-6 sm:py-32">
                <FadeIn className="relative mx-auto max-w-5xl overflow-hidden rounded-3xl border border-primary/30 bg-[#0d0d10] px-6 py-16 text-center sm:px-16 sm:py-20">
                    <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(220,38,38,0.45),transparent_60%)]" />
                    <div className="pointer-events-none absolute -bottom-40 left-1/2 h-80 w-80 -translate-x-1/2 animate-spin-slow rounded-full bg-[conic-gradient(from_0deg,transparent,rgba(220,38,38,0.4),transparent_40%)] blur-2xl" />
                    <div className="relative">
                        <Logo size="lg" markOnly className="justify-center" />
                        <h2 className="mt-6 text-4xl font-bold tracking-[-0.04em] text-white sm:text-6xl">Your best trades are<br className="hidden sm:block" /> hiding in your worst ones.</h2>
                        <p className="mx-auto mt-5 max-w-xl text-white/60">Start keeping score today. It's free, it takes a minute, and you'll never trade blind again.</p>
                        <div className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
                            <Link to={primaryHref} className="btn btn-primary btn-lg px-8">
                                {isAuthenticated ? "Enter terminal" : "Create your free account"} <ArrowRight />
                            </Link>
                            {!isAuthenticated && <Link to="/login" className="btn btn-lg text-white/70 hover:text-white">I already have an account</Link>}
                        </div>
                    </div>
                </FadeIn>
            </section>

            {/* FOOTER */}
            <footer className="border-t border-white/[0.06]">
                <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 py-10 text-xs text-white/40 sm:flex-row sm:px-6">
                    <Logo size="sm" />
                    <p>© {new Date().getFullYear()} Krimson. Trading involves risk. Journal responsibly.</p>
                </div>
            </footer>
        </div>
    );
}
