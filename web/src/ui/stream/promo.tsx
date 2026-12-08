// The animated EndGameKing inserts. Cards illustrate the site; numbers on them
// are examples and say so ("Example data"), they never claim real results.
import { useEffect, useState } from "preact/hooks";

import { BRAND, BRAND_DOMAIN, socialLinks } from "../../brand";
import { PROMO_KINDS, PROMO_SECONDS, promoDelayMs, promoPlan, type PromoKind, type PromoStyle } from "../../domain/stream";
import { logoSrc } from "./parts";

const handle = (url: string) => url.replace(/^https:\/\/(www\.)?/, "").replace(/^(youtube\.com|tiktok\.com|x\.com|instagram\.com)\//, "");

function Tag() {
  return <span class="st-example">Example data</span>;
}

const MISTAKES: [string, number][] = [
  ["Hanging pieces", 82],
  ["Missed forks", 61],
  ["Time trouble", 44],
];
const LEAGUE: [string, number][] = [
  ["You", 1620],
  ["Friend 1", 1585],
  ["Friend 2", 1540],
  ["Friend 3", 1498],
];

export function PromoBody({ kind }: { kind: PromoKind }) {
  switch (kind) {
    case "search":
      return (
        <div class="pc-body">
          <h2>Your games. Analysed.</h2>
          <p>Free chess analysis, right in your browser.</p>
          <div class="pc-search">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="10.5" cy="10.5" r="6.5" />
              <path d="M15.5 15.5 21 21" />
            </svg>
            <span class="typed">{BRAND_DOMAIN}</span>
            <i class="caret" />
            <em class="go">Analyse</em>
          </div>
        </div>
      );
    case "mistakes":
      return (
        <div class="pc-body">
          <h2>Find the mistakes you keep making</h2>
          <div class="pc-bars">
            {MISTAKES.map(([label, v], i) => (
              <div class="pc-bar" key={label} style={{ "--d": `${0.5 + i * 0.25}s` }}>
                <span>{label}</span>
                <div>
                  <i style={{ "--w": `${v}%` }} />
                </div>
                <em>{v}%</em>
              </div>
            ))}
          </div>
          <Tag />
        </div>
      );
    case "accuracy":
      return (
        <div class="pc-body ring">
          <svg class="pc-ring" viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r="50" class="bg" />
            <circle cx="60" cy="60" r="50" class="fg" pathLength="100" style={{ "--v": 87 }} />
            <text x="60" y="68" text-anchor="middle">
              87
            </text>
          </svg>
          <div>
            <h2>See your real accuracy</h2>
            <p>Move by move, game by game.</p>
            <Tag />
          </div>
        </div>
      );
    case "league":
      return (
        <div class="pc-body">
          <h2>Rank yourself against your friends</h2>
          <div class="pc-table">
            {LEAGUE.map(([n, r], i) => (
              <div class={`pc-trow${i === 0 ? " me" : ""}`} key={n} style={{ "--d": `${0.45 + i * 0.18}s` }}>
                <b>{i + 1}</b>
                <span>{n}</span>
                <em>{r}</em>
              </div>
            ))}
          </div>
          <Tag />
        </div>
      );
    default:
      return (
        <div class="pc-body">
          <h2>Follow {BRAND}</h2>
          <div class="pc-social">
            {socialLinks().map((s, i) => (
              <div key={s.id} style={{ "--d": `${0.45 + i * 0.15}s` }}>
                <b>{s.name}</b>
                <span>{handle(s.url)}</span>
              </div>
            ))}
          </div>
        </div>
      );
  }
}

/** Brand row on top of every card: logo, name and the address as a pill. */
function Head() {
  return (
    <div class="pc-head">
      <img src={logoSrc()} alt="" />
      <b>{BRAND}</b>
      <span>{BRAND_DOMAIN}</span>
    </div>
  );
}

/** Decorations shared by all cards: moving light, faint king, countdown bar, entry bars. */
function Deco() {
  return (
    <>
      <img class="pc-king" src={logoSrc()} alt="" aria-hidden="true" />
      <div class="pc-shine" aria-hidden="true" />
      <div class="pc-timer" aria-hidden="true" />
    </>
  );
}

/** Scheduled inserts over the live picture: a bar slides in, or a wipe takes the whole screen. */
export function PromoLayer({ every }: { every: number }) {
  const [shown, setShown] = useState<{ n: number; leaving: boolean } | null>(null);
  useEffect(() => {
    if (every <= 0) return;
    let n = 0;
    let t1 = 0;
    let t2 = 0;
    let t3 = 0;
    const next = () => {
      t1 = window.setTimeout(() => {
        const plan = promoPlan(n);
        const ms = PROMO_SECONDS[plan.style] * 1000;
        setShown({ n, leaving: false });
        t2 = window.setTimeout(() => setShown({ n, leaving: true }), ms - 900);
        t3 = window.setTimeout(() => {
          setShown(null);
          n++;
          next();
        }, ms);
      }, promoDelayMs(every, n));
    };
    next();
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [every]);
  if (!shown) return null;
  const plan = promoPlan(shown.n);
  return <PromoShow key={shown.n} kind={plan.kind} style={plan.style} leaving={shown.leaving} />;
}

export function PromoShow({ kind, style, leaving }: { kind: PromoKind; style: PromoStyle; leaving: boolean }) {
  return (
    <div class={`st-promo ${style}${leaving ? " leaving" : ""}`}>
      {style === "takeover" && (
        <div class="pc-curtain" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
      )}
      <div class="pc-card">
        <Deco />
        <Head />
        <PromoBody kind={kind} />
      </div>
    </div>
  );
}

/** Cards that swap by themselves, for the Start, Pause and End screens. */
export function RotatingPromo({ seconds = 8 }: { seconds?: number }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setI((x) => x + 1), seconds * 1000);
    return () => window.clearInterval(id);
  }, [seconds]);
  return (
    <div class="st-rotate" key={i}>
      <div class="pc-card inline">
        <Deco />
        <Head />
        <PromoBody kind={PROMO_KINDS[i % PROMO_KINDS.length]} />
      </div>
    </div>
  );
}
