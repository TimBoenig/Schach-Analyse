// Worker entry: the profile code builds label tables with t() when it loads, so
// the worker first learns the page language (the first message), loads the
// English texts if needed and only then imports the real worker.
//
// That import can fail: a page opened before a deploy asks for a code file the
// new build no longer has, or a phone dropped the cached copy. A failed import
// inside a worker raises no error event on the page, so without the "fatal"
// message below every page that needs the profile waited forever (skeletons
// that never filled, on Tim's phone). "ready" tells the page the code is in.
import { initLang, type Lang } from "../i18n";

const early: MessageEvent[] = [];
let started = false;

const post = (msg: object) => (self as unknown as Worker).postMessage(msg);
const fail = (e: unknown) => post({ kind: "fatal", error: e instanceof Error ? e.message : String(e) });

self.addEventListener("unhandledrejection", (e) => fail((e as PromiseRejectionEvent).reason));

self.onmessage = (e: MessageEvent) => {
  if (!started && e.data?.kind === "lang") {
    started = true;
    void initLang(e.data.lang as Lang)
      .then(() => import("./profile.worker"))
      .then(() => {
        post({ kind: "ready" });
        // profile.worker set its own handler; hand it what arrived meanwhile.
        for (const m of early.splice(0)) (self.onmessage as (ev: MessageEvent) => void)(m);
      }, fail);
    return;
  }
  early.push(e);
};
