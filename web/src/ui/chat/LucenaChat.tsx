// The chat with Lucena: tap a question or type one in your own words, and she
// answers from the player's own data (see answers.ts). The conversation lives
// on this device (store.ts) until the player clears it.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import { understand, type Understood } from "../../domain/coach/chat";
import { STARTERS, type TopicId, TOPICS } from "../../domain/coach/lines/chat";
import { trFilter } from "../../domain/i18n";
import type { TrackedPlayer } from "../../domain/players";
import { loadPlayers } from "../../app/players";
import { lang, t } from "../../i18n";
import { COACH_NAME, CoachAvatar } from "../Coach";
import { IconArrow, IconClose, IconTrash } from "../icons";
import { standing, useLiga } from "../players/Liga";
import { navigate } from "../router";
import { useCoachProfile } from "../stage/coachStore";
import { openStage } from "../stage/store";
import { useStreak } from "../streak/useStreak";
import { loadTodayTraining } from "../training/useTraining";
import { useNarrow } from "../useNarrow";
import { useProfile } from "../useProfile";
import { type ChatData, type Link, reply, type Reply } from "./answers";
import { type ChatMessage as Message, loadChat, saveChat } from "./store";

// Read once per page from this device; closing the chat or reloading keeps the conversation.
let saved: { messages: Message[]; lastTopic: TopicId | null } | null = null;
const chat = () => (saved ??= loadChat());

const askText = (id: TopicId) => TOPICS.find((tp) => tp.id === id)!.ask[lang() === "en" ? 1 : 0];

const QUESTION_MAX = 300;
const NO_PLAYERS: TrackedPlayer[] = [];
const NO_NAMES: string[] = [];

/** Everything Lucena may look at, read from this device. */
function useChatData(): { data: ChatData; loading: boolean } {
  const { profile, comparison, games, usernames, loading, filters } = useProfile({ page: "profile", compare: true });
  const coach = useCoachProfile();
  const streak = useStreak();
  const [today, setToday] = useState<ChatData["today"]>(null);
  const [players, setPlayers] = useState<TrackedPlayer[]>(NO_PLAYERS);
  useEffect(() => {
    void loadTodayTraining().then(setToday, () => undefined);
    void loadPlayers().then(setPlayers, () => undefined);
  }, []);
  const liga = useLiga(players, games, usernames ?? NO_NAMES);
  const data = useMemo<ChatData>(
    () => ({
      name: coach.name,
      profile,
      // With "Gesamter Zeitraum" the comparison stands on the last 30 days instead.
      current: comparison?.current ?? profile,
      previous: comparison?.previous ?? null,
      period: trFilter(filters.date),
      coach,
      streak,
      today,
      liga: liga.friends.length ? standing(liga.week) : null,
      games,
      usernames: usernames ?? NO_NAMES,
      players,
    }),
    [coach, profile, comparison, filters.date, streak, today, liga.friends, liga.week, games, usernames, players],
  );
  return { data, loading: loading || usernames === null };
}

function Answer({ reply: r, onAsk, onLink }: { reply: Reply; onAsk: (id: TopicId) => void; onLink: (l: Link) => void }) {
  return (
    <div class="chat-msg lucena">
      {r.paras.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
      {r.points.length > 0 && (
        <ul class="chat-points">
          {r.points.map((p, i) => (
            <li key={i}>
              {p.head && <b>{p.head}</b>}
              <span>{p.text}</span>
            </li>
          ))}
        </ul>
      )}
      {r.tail.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
      {r.basis && <p class="chat-basis">{r.basis}</p>}
      {r.links.length > 0 && (
        <div class="chat-links">
          {r.links.map((l) => (
            <button key={l.label} class="btn small" onClick={() => onLink(l)}>
              {l.label}
            </button>
          ))}
        </div>
      )}
      {r.more.length > 0 && (
        <div class="chat-chips">
          {r.more.map((id) => (
            <button key={id} class="chip" onClick={() => onAsk(id)}>
              {askText(id)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function LucenaChat({ onClose }: { onClose: () => void }) {
  const { data, loading } = useChatData();
  const narrow = useNarrow();
  const [messages, setMessages] = useState<Message[]>(chat().messages);
  // The question being answered: she waits for the games to be read, then "thinks" for a moment.
  const [pending, setPending] = useState<{ u: Understood; question: string } | null>(null);
  const [text, setText] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const last = useRef<HTMLDivElement>(null);
  const dataRef = useRef(data);
  dataRef.current = data;

  useEffect(() => {
    chat().messages = messages;
    saveChat(chat());
  }, [messages]);
  useEffect(() => {
    if (!pending || loading) return;
    const tk = window.setTimeout(() => {
      chat().lastTopic = pending.u.topic ?? chat().lastTopic;
      setMessages((m) => [...m, { from: "lucena", reply: reply(pending.u, pending.question, dataRef.current) }]);
      setPending(null);
    }, 350);
    return () => window.clearTimeout(tk);
  }, [pending, loading]);
  // The newest question goes to the top of the view, so a long answer is read from its start.
  useEffect(() => last.current?.scrollIntoView({ block: "start", behavior: "smooth" }), [messages.length, pending]);
  useEffect(() => {
    // Phones: no keyboard over the starter questions until the field is tapped.
    if (!narrow) input.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const ask = (question: string, u: Understood) => {
    if (pending) return;
    setMessages((m) => [...m, { from: "me", text: question }]);
    setPending({ u, question: u.topic && askText(u.topic) === question ? "" : question });
  };
  const askTopic = (id: TopicId) => ask(askText(id), { topic: id, others: [], color: null, phase: null });
  const submit = (e: Event) => {
    e.preventDefault();
    const q = text.trim();
    if (!q) return;
    setText("");
    ask(q, understand(q, chat().lastTopic));
  };
  const follow = (l: Link) => {
    if (l.show) {
      onClose();
      openStage(l.show);
    } else if (l.route) {
      if (narrow) onClose();
      navigate(l.route);
    }
  };
  const clear = () => {
    if (pending) return;
    chat().lastTopic = null;
    setMessages([]);
  };
  const lastMe = messages.reduce((at, m, i) => (m.from === "me" ? i : at), -1);
  const mood = pending ? "think" : ([...messages].reverse().find((m) => m.from === "lucena") as { reply: Reply } | undefined)?.reply.mood ?? "happy";

  return (
    <section class="chat" role="dialog" aria-label={t("Chat mit {name}", { name: COACH_NAME })}>
      <header class="chat-head">
        <CoachAvatar mood={mood} size={38} />
        <div class="chat-title">
          <b>{COACH_NAME}</b>
          <span>{t("Fragen zu deinem Schach")}</span>
        </div>
        {messages.length > 0 && (
          <button class="btn ghost icon small" onClick={clear} aria-label={t("Neues Gespräch")} title={t("Neues Gespräch")}>
            <IconTrash />
          </button>
        )}
        <button class="btn ghost icon small" onClick={onClose} aria-label={t("Schließen")} title={t("Schließen")}>
          <IconClose />
        </button>
      </header>
      <div class="chat-body" role="log" aria-live="polite">
        <div class="chat-msg lucena">
          <p>{data.name ? t("Hallo {name}! Frag mich etwas über dein Schach. Ich antworte aus deinen eigenen Partien.", { name: data.name }) : t("Hallo! Frag mich etwas über dein Schach. Ich antworte aus deinen eigenen Partien.")}</p>
          <p class="chat-basis">{t("Alles wird hier in deinem Browser berechnet. Nichts davon wird gesendet.")}</p>
          {messages.length === 0 && (
            <div class="chat-chips">
              {STARTERS.map((id) => (
                <button key={id} class="chip" onClick={() => askTopic(id)}>
                  {askText(id)}
                </button>
              ))}
              <button class="chip" onClick={() => follow({ label: "", show: { kind: "tour" } })}>
                {t("Rundgang starten")}
              </button>
            </div>
          )}
        </div>
        {messages.map((m, i) =>
          m.from === "me" ? (
            <div key={i} class="chat-msg me" ref={i === lastMe ? last : undefined}>
              {m.text}
            </div>
          ) : (
            <Answer key={i} reply={m.reply} onAsk={askTopic} onLink={follow} />
          ),
        )}
        {pending && (
          <div class="chat-msg lucena chat-typing" aria-label={t("Lucena überlegt …")}>
            <i />
            <i />
            <i />
          </div>
        )}
      </div>
      <form class="chat-form" onSubmit={submit}>
        <input
          ref={input}
          type="text"
          value={text}
          maxLength={QUESTION_MAX}
          onInput={(e) => setText(e.currentTarget.value)}
          placeholder={t("Frag in deinen eigenen Worten …")}
          aria-label={t("Deine Frage an {name}", { name: COACH_NAME })}
          enterkeyhint="send"
          autocomplete="off"
        />
        <button class="btn primary icon" type="submit" disabled={!text.trim() || Boolean(pending)} aria-label={t("Senden")} title={t("Senden")}>
          <IconArrow />
        </button>
      </form>
    </section>
  );
}
