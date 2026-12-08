// A stream overlay: one full-HD layer for a browser source in Streamlabs or OBS.
// #/stream/live is the whole layout (board, webcam frame, move list, ticker and
// scheduled inserts); start / brb / end are the screens between; board / cam /
// ticker / promo are single layers for people who arrange things themselves.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import { BRAND, BRAND_DOMAIN, socialLinks } from "../../brand";
import type { StreamAlert } from "../../domain/streamChat";
import { parseStreamQuery, STREAM_SCENES, type PromoKind, type PromoStyle, type StreamConfig, type StreamScene } from "../../domain/stream";
import { Backdrop, BrandChip, CamFrame, Countdown, LiveBoard, MovePanel, Ticker, logoSrc, useFit, useLiveGame } from "./parts";
import { PromoLayer, PromoShow, RotatingPromo } from "./promo";
import { AlertCard, ChatList, useChatHub } from "./chat";

const FACTS = [
  "The shortest possible checkmate takes just two moves.",
  "There are more possible chess games than atoms in the observable universe.",
  "Under the 75-move rule a game can last at most 5,898 moves.",
];

function Live({ cfg, layer, test, alertTest, demoChat }: { cfg: StreamConfig; layer?: "board" | "cam" | "ticker" | "promo" | "chat" | "alerts" | "pc"; test?: PromoTest; alertTest?: StreamAlert; demoChat?: boolean }) {
  const state = useLiveGame(cfg);
  const wantsChat = !layer || layer === "chat" || layer === "alerts" || layer === "pc";
  const hub = useChatHub(wantsChat ? cfg : { ...cfg, channel: "" }, Boolean(demoChat) && wantsChat, alertTest);
  const side = cfg.cam === "right" ? "right" : cfg.cam === "off" ? "solo" : "left";
  // "pc" is the full overlay without board and move list: the board comes from a window capture of chess.com.
  const all = !layer || layer === "pc";
  return (
    <Backdrop on={all && cfg.bg} hole={all && cfg.cam !== "off" ? cfg.cam : undefined}>
      <div class={`st-live side-${side}`}>
        {all && <BrandChip />}
        {(all || layer === "cam") && cfg.cam !== "off" && (
          <div class="st-camslot">
            <CamFrame name={cfg.name} width={900} height={506} />
          </div>
        )}
        {(!layer || layer === "board") && (
          <div class="st-boardslot">
            <LiveBoard state={state} flip={cfg.flip} size={side === "solo" ? 860 : 780} />
          </div>
        )}
        {!layer && cfg.cam !== "off" && (
          <div class="st-panelslot">
            <MovePanel state={state} />
          </div>
        )}
        {(all || layer === "ticker") && <Ticker msg={cfg.msg} />}
        {(all || layer === "chat") && (
          <div class="st-chatslot">
            <ChatList messages={hub.messages} />
          </div>
        )}
        {(all || layer === "promo") && <PromoLayer every={cfg.every} />}
        {(all || layer === "alerts") && hub.alert && (
          <div class="st-alertslot">
            <AlertCard alert={hub.alert} leaving={hub.leaving} />
          </div>
        )}
        {test && <PromoShow key={test.id} kind={test.kind} style={test.style} leaving={false} />}
      </div>
    </Backdrop>
  );
}

function Between({ cfg, scene }: { cfg: StreamConfig; scene: "start" | "brb" }) {
  // These screens always show the Opera Game: nothing is being played.
  const demoCfg = useMemo(() => ({ ...cfg, source: "demo" as const }), [cfg]);
  const state = useLiveGame(demoCfg);
  const [fact, setFact] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setFact((x) => x + 1), 9000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <Backdrop on={cfg.bg}>
      <div class="st-between">
        <BrandChip />
        <div class="st-bt-text">
          <h1>{scene === "start" ? "Starting soon" : "Be right back"}</h1>
          {scene === "start" ? <Countdown minutes={cfg.minutes} /> : <div class="st-count small">Grab a drink</div>}
          <p class="st-next">{cfg.next || (cfg.name ? `Chess with ${cfg.name}` : "Live chess")}</p>
          {scene === "brb" && (
            <p class="st-fact" key={fact}>
              {FACTS[fact % FACTS.length]}
            </p>
          )}
        </div>
        <div class="st-bt-board">
          <LiveBoard state={state} flip={false} size={600} />
        </div>
        <div class="st-bt-promo">
          <RotatingPromo />
        </div>
      </div>
    </Backdrop>
  );
}

function End({ cfg }: { cfg: StreamConfig }) {
  return (
    <Backdrop on={cfg.bg}>
      <div class="st-end">
        <img class="st-end-logo" src={logoSrc()} alt="" />
        <h1>Thanks for watching</h1>
        <p class="st-next">{cfg.next || cfg.msg || "See you next time"}</p>
        <div class="st-end-site">
          <span>Analyse your games for free</span>
          <b>{BRAND_DOMAIN}</b>
        </div>
        <div class="st-end-social">
          {socialLinks().map((s, i) => (
            <div key={s.id} style={{ "--d": `${0.6 + i * 0.15}s` }}>
              <b>{s.name}</b>
              <span>{s.url.replace(/^https:\/\/(www\.)?/, "")}</span>
            </div>
          ))}
        </div>
      </div>
    </Backdrop>
  );
}

/** A promo insert the setup page plays on request, to see it before going live. */
export interface PromoTest {
  id: number;
  kind: PromoKind;
  style: PromoStyle;
}

export function StreamApp({ scene, query, embedded, test, alertTest }: { scene: string; query: string; embedded?: boolean; test?: PromoTest; alertTest?: StreamAlert }) {
  const cfg = useMemo(() => parseStreamQuery(query), [query]);
  const box = useRef<HTMLDivElement>(null);
  const scale = useFit(embedded ? box : undefined);
  const known = (STREAM_SCENES as readonly string[]).includes(scene) ? (scene as StreamScene) : "live";
  useEffect(() => {
    if (!embedded) document.title = `${BRAND} stream overlay`;
  }, []);
  const style = cfg.accent ? { "--accent": `#${cfg.accent}`, "--accent-2": `#${cfg.accent}` } : undefined;
  return (
    <div class={`st-root${embedded ? " embedded" : ""}`} style={style} ref={box}>
      <div class="st-stage" style={{ transform: `scale(${scale})` }}>
        {known === "live" && <Live cfg={cfg} test={test} alertTest={alertTest} demoChat={embedded} />}
        {(known === "board" || known === "cam" || known === "ticker" || known === "promo" || known === "chat" || known === "alerts" || known === "pc") && <Live cfg={cfg} layer={known} test={test} alertTest={alertTest} demoChat={embedded} />}
        {(known === "start" || known === "brb") && <Between cfg={cfg} scene={known} />}
        {known === "end" && <End cfg={cfg} />}
      </div>
    </div>
  );
}
