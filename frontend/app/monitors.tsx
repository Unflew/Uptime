"use client";

import { apiFetch } from "../lib/client";

import { refreshSession } from "../lib/session";

import { FormEvent, useEffect, useState } from "react";

type Monitor = { id: number; url: string; interval_seconds: number; checked_at: string | null; status_code: number | null; is_up: boolean | null; response_ms: number | null };

export default function Monitors({ onLogout }: { onLogout: () => Promise<void> }) {
  const [monitors, setMonitors] = useState<Monitor[]>([]);
  const [url, setUrl] = useState("");
  const [interval, setIntervalValue] = useState("300");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  async function request(input: string, init?: RequestInit) {
    let response = await apiFetch(input, init);
    if (response.status === 401) {
      const refresh = await refreshSession();
      if (refresh.ok) response = await apiFetch(input, init);
      else if (refresh.status === 401) { await onLogout(); throw new Error("session"); }
    }
    return response;
  }
  async function load() {
    try {
      const response = await request("/api/monitors", { cache: "no-store" });
      if (!response.ok) throw new Error();
      setMonitors(await response.json()); setLoaded(true); setError("");
    } catch (e) { if (!(e instanceof Error && e.message === "session")) setError("Не удалось загрузить проверки. Попробуйте ещё раз."); }
  }
  useEffect(() => {
    load();
    const timer = window.setInterval(load, 5000);
    return () => window.clearInterval(timer);
  // The dashboard owns the session callback; polling is set up once.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const response = await request("/api/monitors", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: url.trim(), interval_seconds: Number(interval) }) });
      if (response.status === 400) { setError("Укажите адрес HTTP или HTTPS и интервал от 60 до 86400 секунд."); return; }
      if (!response.ok) throw new Error();
      setUrl(""); await load();
    } catch (e) { if (!(e instanceof Error && e.message === "session")) setError("Не удалось добавить проверку."); }
    finally { setBusy(false); }
  }
  async function remove(id: number) {
    setBusy(true); setError("");
    try { const response = await request(`/api/monitors?id=${id}`, { method: "DELETE" }); if (!response.ok) throw new Error(); await load(); }
    catch (e) { if (!(e instanceof Error && e.message === "session")) setError("Не удалось удалить проверку."); }
    finally { setBusy(false); }
  }
  return <>
    <div className="dashboard-eyebrow">МОНИТОРИНГ САЙТОВ</div>
    <h1>Дашборд<span>.</span></h1>
    <p className="dashboard-intro">Добавьте сайт, чтобы следить за его доступностью.</p>
    <form className="monitor-form" onSubmit={add}>
      <div><label htmlFor="monitor-url">Адрес сайта</label><input id="monitor-url" type="url" placeholder="https://example.com" value={url} onChange={(e) => setUrl(e.target.value)} required /></div>
      <div><label htmlFor="monitor-interval">Интервал, секунд</label><input id="monitor-interval" type="number" min="60" max="86400" step="1" value={interval} onChange={(e) => setIntervalValue(e.target.value)} required /></div>
      <button className="profile-save" disabled={busy} type="submit">Добавить сайт</button>
    </form>
    {error && <p className="profile-error" role="alert">{error}</p>}
    <section className="monitor-list" aria-label="Проверки сайтов">
      {!loaded ? <p>Загружаем проверки…</p> : monitors.length === 0 ? <p>Пока нет проверок. Добавьте первый сайт.</p> : monitors.map((monitor) => <article className="monitor-card" key={monitor.id}>
        <div className="monitor-details"><strong>{monitor.url}</strong><span>Каждые {monitor.interval_seconds} сек. · {monitor.checked_at ? `Последняя проверка: ${new Date(monitor.checked_at).toLocaleString("ru-RU")}` : "Ожидает первой проверки"}</span><span>{monitor.checked_at && `${monitor.status_code ? `HTTP ${monitor.status_code} · ` : "Нет ответа · "}${monitor.response_ms} мс`}</span></div>
        <span className={`monitor-status ${monitor.is_up === null ? "pending" : monitor.is_up ? "up" : "down"}`}>{monitor.is_up === null ? "Ожидание" : monitor.is_up ? "Доступен" : "Недоступен"}</span>
        <button type="button" className="monitor-delete" onClick={() => remove(monitor.id)} disabled={busy} aria-label={`Удалить проверку ${monitor.url}`}>Удалить</button>
      </article>)}
    </section>
  </>;
}
