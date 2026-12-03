// Assistant de premier lancement: langue, ce PC, le Nest Hub, Discord, Claude et Codex, extensions.
// Chaque étape se passe, et tout se règle ensuite dans l'éditeur.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { lang, t } from "../core/i18n";
import { Icon } from "../core/icons";
import {
  castTo, checkPort, discoverDevices, getNetwork, getSettings, restartAndOpen, saveSettings,
  type CastDevice, type Network, type SettingsView,
} from "../core/server";
import { api, loadPlugins, plugins, state } from "../core/store";
import { Switch } from "../edit/ui";
import { ember } from "../widgets/core";

const STEPS = ["welcome", "pc", "hub", "discord", "agents", "extras", "done"] as const;
type Step = (typeof STEPS)[number];
const LABELS: Record<Step, string> = {
  welcome: "Bienvenue", pc: "Ce PC", hub: "Nest Hub", discord: "Discord", agents: "Claude et Codex", extras: "Extensions", done: "C'est prêt",
};

type Ctx = {
  view: SettingsView; setView: (v: SettingsView) => void;
  hubLit: boolean; setHubLit: (v: boolean) => void;
  agentsDone: boolean; setAgentsDone: (v: boolean) => void;
  go: (s: Step) => void;
};

/** Un choix présenté comme une touche du deck: la touche choisie prend la couleur d'accent. */
function Choice(props: { on?: boolean; icon?: string; mark?: string; title: string; hint?: string; disabled?: boolean; nav?: boolean; onClick: () => void }) {
  return (
    <button type="button" class={`su-key${props.on ? " on" : ""}`} aria-pressed={props.nav ? undefined : props.on} disabled={props.disabled}
      onPointerDown={(e) => ember(e.currentTarget, e)} onClick={props.onClick}>
      <span class="ember" />
      {props.mark ? <span class="su-mark">{props.mark}</span> : <Icon name={props.icon ?? "grid"} size={28} />}
      <span class="su-key-title">{props.title}</span>
      {props.hint && <span class="su-key-hint">{props.hint}</span>}
    </button>
  );
}

function Link({ href, children }: { href: string; children: ComponentChildren }) {
  return <a class="su-link" href={href} target="_blank" rel="noreferrer">{children}<Icon name="chevron-right" size={14} /></a>;
}

async function save(patch: Parameters<typeof saveSettings>[0], ctx: Ctx) {
  const v = await saveSettings(patch);
  ctx.setView({ ...v, restart: v.restart || ctx.view.restart });
  return v;
}

// ---------- Étapes ----------

function Welcome({ ctx }: { ctx: Ctx }) {
  const s = ctx.view.settings;
  const pick = async (language: string) => {
    await save({ language }, ctx);
    await loadPlugins(); // nouvelle langue: les textes suivent
  };
  return (
    <>
      <h1>{t("Bienvenue dans DashHub")}</h1>
      <p class="su-lead">{t("Ton Nest Hub devient un Stream Deck pour ce PC. Ces réglages prennent deux minutes, et tout reste modifiable ensuite dans l'éditeur.")}</p>
      <h2>{t("Langue")}</h2>
      <div class="su-keys">
        <Choice on={s.language === "auto"} icon="globe" title={t("Système")} hint={ctx.view.languages[ctx.view.system_language]} onClick={() => void pick("auto")} />
        {Object.entries(ctx.view.languages).map(([code, name]) => (
          <Choice key={code} on={s.language === code} mark={code.toUpperCase()} title={name} onClick={() => void pick(code)} />
        ))}
      </div>
    </>
  );
}

function ThisPc({ ctx, onReady }: { ctx: Ctx; onReady: (save: () => Promise<void>) => void }) {
  const s = ctx.view.settings;
  const [net, setNet] = useState<Network | null>(null);
  const [pcIp, setPcIp] = useState(s.pc_ip);
  const [port, setPort] = useState(String(s.port));
  const [free, setFree] = useState<boolean | null>(null);
  useEffect(() => void getNetwork().then(setNet), []);
  useEffect(() => {
    const id = setTimeout(() => void checkPort(Number(port) || 0).then((r) => setFree(r.free)), 250);
    return () => clearTimeout(id);
  }, [port]);
  onReady(async () => {
    const n = Number(port);
    if (!Number.isInteger(n) || n < 1024 || n > 65535 || free === false) {
      throw new Error(t("Ce port n'est pas utilisable. Choisis un port libre entre 1024 et 65535."));
    }
    if (pcIp !== s.pc_ip || n !== s.port) await save({ pc_ip: pcIp, port: n }, ctx);
  });
  const others = (net?.interfaces ?? []).filter((i) => i.ip !== net?.detected);
  return (
    <>
      <h1>{t("Ce PC")}</h1>
      <p class="su-lead">{t("Le Hub charge ses pages depuis ce PC. DashHub a trouvé son adresse sur le réseau et a tiré un port libre au hasard. Tu n'as rien à changer si tout fonctionne.")}</p>
      <h2>{t("Adresse de ce PC")}</h2>
      <div class="su-keys">
        <Choice on={pcIp === "auto"} icon="monitor" title={net?.detected ?? "…"} hint={t("Automatique")} onClick={() => setPcIp("auto")} />
        {others.map((i) => <Choice key={i.ip} on={pcIp === i.ip} icon="plug" title={i.ip} hint={i.name} onClick={() => setPcIp(i.ip)} />)}
      </div>
      <h2>{t("Port")}</h2>
      <div class="su-row">
        <input class="su-port" inputMode="numeric" aria-label={t("Port")} value={port} onInput={(e) => setPort(e.currentTarget.value.replace(/\D/g, ""))} />
        <button type="button" class="btn" onClick={() => void checkPort("random").then((r) => setPort(String(r.port)))}>{t("Au hasard")}</button>
      </div>
      <p class={`su-hint${free === false ? " warn" : ""}`}>
        {free === false ? t("Ce port est déjà pris par une autre appli. Choisis-en un autre.") : t("Change le port seulement s'il gêne une autre appli. DashHub redémarrera à la fin de l'assistant.")}
      </p>
    </>
  );
}

function Hub({ ctx, onReady }: { ctx: Ctx; onReady: (save: () => Promise<void>) => void }) {
  const s = ctx.view.settings;
  const [devices, setDevices] = useState<CastDevice[] | null>(null);
  const [scanning, setScanning] = useState(false);
  const [ip, setIp] = useState(s.hub_ip);
  const [manual, setManual] = useState(false);
  const [test, setTest] = useState<"idle" | "busy" | "ok" | "fail">("idle");
  const scan = async () => {
    setScanning(true);
    try {
      const found = (await discoverDevices()).devices;
      setDevices(found);
      if (!ip && found.filter((d) => d.hub).length === 1) setIp(found.find((d) => d.hub)!.ip); // un seul Hub: il est choisi d'office
    } finally {
      setScanning(false);
    }
  };
  useEffect(() => void scan(), []);
  onReady(async () => {
    if (ip !== s.hub_ip) await save({ hub_ip: ip }, ctx);
  });
  const show = async () => {
    setTest("busy");
    try {
      // le Hub n'a le droit de charger les pages qu'une fois son adresse enregistrée
      if (ip !== ctx.view.settings.hub_ip) await save({ hub_ip: ip }, ctx);
      const r = await castTo();
      setTest(r.ok ? "ok" : "fail");
      if (r.ok) ctx.setHubLit(true);
    } catch {
      setTest("fail");
    }
  };
  const known = devices?.some((d) => d.ip === ip);
  return (
    <>
      <h1>{t("Ton Nest Hub")}</h1>
      <p class="su-lead">{t("DashHub cherche les appareils Google Cast de ton réseau. Choisis ton Nest Hub, puis affiche la page dessus pour vérifier que tout marche.")}</p>
      <h2>{scanning ? t("Recherche sur le réseau…") : t("Appareils trouvés")}</h2>
      <div class="su-keys">
        {(devices ?? []).map((d) => (
          <Choice key={d.ip} on={ip === d.ip} icon={d.hub ? "monitor" : "volume"} title={d.name} disabled={!d.hub}
            hint={d.hub ? d.ip : t("Pas d'écran")} onClick={() => { setIp(d.ip); setManual(false); setTest("idle"); }} />
        ))}
        <Choice on={manual || (!!ip && devices !== null && !known)} icon="plus" title={t("Saisir une adresse")} hint={t("Si ton Hub n'apparaît pas")}
          onClick={() => setManual(true)} />
      </div>
      {devices?.length === 0 && !scanning && <p class="su-hint">{t("Aucun appareil trouvé. Vérifie que le Hub est allumé et sur le même réseau que ce PC.")}</p>}
      {(manual || (!!ip && devices !== null && !known)) && (
        <div class="su-row">
          <input class="su-port" inputMode="decimal" placeholder="192.168.1.20" aria-label={t("Adresse du Nest Hub")} value={ip}
            onInput={(e) => { setIp(e.currentTarget.value.trim()); setTest("idle"); }} />
        </div>
      )}
      <div class="su-row">
        <button type="button" class={`btn${ctx.hubLit ? "" : " primary"}`} disabled={!ip || test === "busy"} onClick={() => void show()}>
          <Icon name="play" size={16} />{test === "busy" ? t("Affichage…") : t("Afficher sur le Hub")}
        </button>
        <button type="button" class="btn ghost" disabled={scanning} onClick={() => void scan()}>{t("Chercher à nouveau")}</button>
      </div>
      {test === "ok" && <p class="su-ok"><Icon name="check" size={16} />{t("La page est affichée sur ton Hub.")}</p>}
      {test === "fail" && <p class="su-hint warn">{t("Le Hub n'a pas répondu. Vérifie qu'il est allumé et sur le même réseau que ce PC, puis réessaie.")}</p>}
    </>
  );
}

function Discord({ onReady }: { onReady: (save: () => Promise<void>) => void }) {
  const p = plugins.value.find((x) => x.id === "discord");
  const [id, setId] = useState(p?.config?.client_id ?? "");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const d = state.value.discord;
  const link = async () => {
    setBusy(true);
    try {
      await api("PUT", "/api/admin/plugin/discord", { enabled: true, config: { client_id: id.trim(), client_secret: secret.trim() } });
    } finally {
      setBusy(false);
    }
  };
  onReady(async () => {
    if (id.trim() && (secret.trim() || id.trim() !== p?.config?.client_id)) await link();
  });
  const status = d?.status === "ready" ? t("Relié en tant que {user}.", { user: d.user })
    : d?.status === "need_auth" ? t("Discord attend ton accord dans une fenêtre sur ce PC.")
    : d?.status === "closed" ? t("Discord est fermé. Ouvre-le, DashHub s'y reliera tout seul.")
    : d?.status === "error" ? t("Erreur: {error}", { error: d.error }) : null;
  return (
    <>
      <h1>Discord</h1>
      <p class="su-lead">{t("Pour couper ton micro, passer en sourdine et voir qui parle, DashHub passe par l'API locale de Discord. Il lui faut une application Discord à toi: c'est gratuit et ça prend deux minutes.")}</p>
      <ol class="su-steps">
        <li>{t("Ouvre le portail des développeurs Discord et crée une application (New Application). Appelle-la DashHub.")} <Link href="https://discord.com/developers/applications">{t("Ouvrir le portail")}</Link></li>
        <li>{t("Dans OAuth2, ajoute la redirection {url} et enregistre.", { url: "http://localhost" })}</li>
        <li>{t("Toujours dans OAuth2, copie le Client ID et le Client Secret, et colle-les ci-dessous.")}</li>
        <li>{t("Discord affiche alors une fenêtre sur ce PC: accepte-la.")}</li>
      </ol>
      <div class="su-form">
        <label class="field"><span class="label">Client ID</span><input value={id} onInput={(e) => setId(e.currentTarget.value)} /></label>
        <label class="field"><span class="label">Client Secret</span>
          <input type="password" value={secret} placeholder={p?.secrets_set?.includes("client_secret") ? t("Déjà enregistré") : ""} onInput={(e) => setSecret(e.currentTarget.value)} />
        </label>
      </div>
      <div class="su-row">
        <button type="button" class="btn" disabled={!id.trim() || busy} onClick={() => void link()}><Icon name="discord" size={16} />{t("Relier Discord")}</button>
        <Link href="https://discord.com/developers/docs/topics/rpc">{t("Documentation de l'API locale")}</Link>
      </div>
      {status && <p class={d?.status === "ready" ? "su-ok" : d?.status === "error" ? "su-hint warn" : "su-hint"}>{d?.status === "ready" && <Icon name="check" size={16} />}{status}</p>}
    </>
  );
}

function Agents({ ctx }: { ctx: Ctx }) {
  const [claude, setClaude] = useState(true);
  const [codex, setCodex] = useState(true);
  const [statusline, setStatusline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; error?: string } | null>(null);
  const install = async () => {
    setBusy(true);
    try {
      const agents = [claude && "claude", codex && "codex"].filter(Boolean);
      const r = await fetch("/api/admin/agents/install", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ agents, statusline }) });
      const body = await r.json();
      setResult(body);
      if (body.ok) ctx.setAgentsDone(true);
    } catch (e) {
      setResult({ ok: false, error: String(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <h1>{t("Claude Code et Codex")}</h1>
      <p class="su-lead">{t("Le Hub peut afficher tes sessions en cours, ce qui attend ta réponse et tes niveaux d'usage. Pour ça, DashHub ajoute des hooks dans les réglages de ces outils. Une sauvegarde de leurs réglages est faite avant.")}</p>
      <div class="su-keys">
        <Choice on={claude} icon="bot" title="Claude Code" hint="~/.claude/settings.json" onClick={() => setClaude(!claude)} />
        <Choice on={codex} icon="terminal" title="Codex" hint="~/.codex/hooks.json" onClick={() => setCodex(!codex)} />
      </div>
      {claude && (
        <label class="su-switch">
          <Switch checked={statusline} label={t("Niveaux d'usage de Claude")} onChange={setStatusline} />
          <span>{t("Afficher aussi les niveaux d'usage de Claude (abonnements Pro et Max). Ta ligne d'état actuelle n'est jamais remplacée.")}</span>
        </label>
      )}
      <div class="su-row">
        <button type="button" class="btn" disabled={busy || (!claude && !codex)} onClick={() => void install()}>{busy ? t("Installation…") : t("Installer les hooks")}</button>
        <Link href="https://docs.anthropic.com/en/docs/claude-code/hooks">{t("Les hooks de Claude Code")}</Link>
      </div>
      {result?.ok && (
        <p class="su-ok"><Icon name="check" size={16} />
          {[claude && t("Ouvre une nouvelle session Claude Code pour qu'il en tienne compte."), codex && t("Dans Codex, valide le hook avec /hooks.")].filter(Boolean).join(" ")}
        </p>
      )}
      {result && !result.ok && <p class="su-hint warn">{t("L'installation a échoué: {error}", { error: result.error ?? "" })}</p>}
    </>
  );
}

function Extras({ onReady }: { onReady: (save: () => Promise<void>) => void }) {
  const weather = plugins.value.find((p) => p.id === "weather");
  const [city, setCity] = useState(weather?.config?.city ?? "");
  const optional = plugins.value.filter((p) => !p.builtin);
  const toggle = async (id: string, on: boolean) => {
    await api("PUT", `/api/admin/plugin/${id}`, { enabled: on });
    await loadPlugins();
  };
  onReady(async () => {
    if (weather && city.trim() !== (weather.config?.city ?? "")) {
      await api("PUT", "/api/admin/plugin/weather", { enabled: true, config: { city: city.trim() } });
    }
  });
  return (
    <>
      <h1>{t("Météo et extensions")}</h1>
      <p class="su-lead">{t("Active seulement ce que tu utilises. Tout se change ensuite dans l'éditeur, bouton Extensions.")}</p>
      {weather && (
        <>
          <h2>{t("Ta ville, pour la météo")}</h2>
          <div class="su-row">
            <input class="su-city" placeholder={t("Par exemple Lyon")} aria-label={t("Ville")} value={city} onInput={(e) => setCity(e.currentTarget.value)} />
          </div>
          <p class="su-hint">{t("Seul le nom de la ville est envoyé à Open-Meteo, pour trouver ses coordonnées.")}</p>
        </>
      )}
      <h2>{t("Extensions")}</h2>
      <div class="su-keys wide">
        {optional.map((p) => (
          <Choice key={p.id} on={p.enabled} icon={p.icon} title={p.name} onClick={() => void toggle(p.id, !p.enabled)} />
        ))}
      </div>
    </>
  );
}

function Done({ ctx }: { ctx: Ctx }) {
  const s = ctx.view.settings;
  const discord = state.value.discord?.status === "ready";
  return (
    <>
      <h1>{t("C'est prêt")}</h1>
      <p class="su-lead">{t("Tes pages sont prêtes. L'éditeur s'ouvre pour que tu les arranges à ton goût: touches, curseurs, lecteur, tout se déplace et se redimensionne.")}</p>
      <div class="su-keys">
        <Choice nav on={!!s.hub_ip} icon="monitor" title={t("Nest Hub")} hint={s.hub_ip || t("Pas encore choisi")} onClick={() => ctx.go("hub")} />
        <Choice nav on={discord} icon="discord" title="Discord" hint={discord ? t("Relié") : t("Pas relié")} onClick={() => ctx.go("discord")} />
        <Choice nav on={ctx.agentsDone} icon="bot" title={t("Claude et Codex")} hint={ctx.agentsDone ? t("Installé") : undefined} onClick={() => ctx.go("agents")} />
      </div>
      {ctx.view.managed && (
        <label class="su-switch">
          <Switch checked={s.autostart} label={t("Lancer DashHub à l'ouverture de session")} onChange={(autostart) => void save({ autostart }, ctx)} />
          <span>{t("Lancer DashHub à l'ouverture de session, pour que le Hub affiche tes pages dès que le PC s'allume.")}</span>
        </label>
      )}
    </>
  );
}

// ---------- Cadre ----------

/** Le Nest Hub en miniature: éteint tant qu'aucune page n'y est affichée, puis le vrai deck, en direct. */
function HubPreview({ ctx, step }: { ctx: Ctx; step: Step }) {
  const s = ctx.view.settings;
  const tips: Partial<Record<Step, string>> = {
    pc: t("Le Hub ne peut se connecter qu'à ce PC, et seul le Hub choisi peut afficher les pages."),
    hub: t("Une fois la page affichée, DashHub la remet tout seul si le Hub l'oublie."),
    discord: t("Sur le Hub, Muet et Sourdine prennent la couleur d'accent quand ils sont actifs."),
    agents: t("Une session qui attend ta réponse apparaît en couleur d'accent sur le Hub."),
    extras: t("Chaque extension ajoute ses touches et ses widgets à la bibliothèque de l'éditeur."),
  };
  return (
    <aside class="su-hub" aria-label={t("Aperçu du Nest Hub")}>
      <div class={`su-device${ctx.hubLit ? " lit" : ""}`}>
        <div class="su-screen">
          {ctx.hubLit
            ? <iframe src="/" title={t("Aperçu du Nest Hub")} tabIndex={-1} aria-hidden="true" />
            : <span class="su-screen-empty">{t("Tes pages apparaîtront ici")}</span>}
        </div>
      </div>
      <p class="su-device-state">
        <span class={`su-dot${ctx.hubLit ? " on" : ""}`} />
        {ctx.hubLit ? t("Affiché sur le Hub {ip}", { ip: s.hub_ip }) : s.hub_ip ? t("Hub choisi: {ip}", { ip: s.hub_ip }) : t("Aucun Hub pour l'instant")}
      </p>
      {tips[step] && <p class="su-tip">{tips[step]}</p>}
    </aside>
  );
}

export function Setup() {
  const [view, setView] = useState<SettingsView | null>(null);
  const [index, setIndex] = useState(0);
  const [reached, setReached] = useState(0);
  const [hubLit, setHubLit] = useState(false);
  const [agentsDone, setAgentsDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // l'étape affichée confie ici ce qu'elle doit enregistrer quand on continue (rien pour celles qui enregistrent tout de suite)
  const pending = useRef<(() => Promise<void>) | null>(null);
  const onReady = (fn: () => Promise<void>) => (pending.current = fn);

  useEffect(() => {
    void getSettings().then((v) => {
      setView(v);
      setHubLit(!!v.settings.hub_ip && v.settings.onboarded); // assistant relancé: le Hub affiche déjà les pages
    });
  }, []);
  void lang.value;
  document.title = t("Bienvenue dans DashHub");
  if (!view) return <div class="boot">{t("Chargement…")}</div>;

  const step = STEPS[index];
  const go = (s: Step) => { setError(null); pending.current = null; setIndex(STEPS.indexOf(s)); };
  const ctx: Ctx = { view, setView, hubLit, setHubLit, agentsDone, setAgentsDone, go };
  const finish = async () => {
    setBusy(true);
    try {
      const v = await saveSettings({ onboarded: true });
      if (v.restart || view.restart) await restartAndOpen("/edit");
      else location.href = "/edit";
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  const next = async (keep: boolean) => {
    setBusy(true);
    setError(null);
    try {
      if (keep && pending.current) await pending.current();
      pending.current = null;
      setIndex(index + 1);
      setReached(Math.max(reached, index + 1));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="ed su">
      <nav class="su-rail" aria-label={t("Étapes")}>
        <div class="su-brand"><span class="su-logo" aria-hidden="true"><i /><i /><i /></span>DashHub</div>
        <ol>
          {STEPS.map((s, i) => (
            <li key={s}>
              <button type="button" class={`su-stepbtn${i === index ? " on" : ""}`} aria-current={i === index ? "step" : undefined}
                disabled={i > reached} onClick={() => go(s)}>
                <span class="su-num">{i < reached && i !== index ? <Icon name="check" size={14} /> : i + 1}</span>
                {t(LABELS[s])}
              </button>
            </li>
          ))}
        </ol>
        <button type="button" class="btn ghost su-skipall" disabled={busy} onClick={() => void finish()}>{t("Tout passer")}</button>
      </nav>

      <main class="su-main">
        <div class="su-step" key={`${step}-${lang.value}`}>
          {step === "welcome" && <Welcome ctx={ctx} />}
          {step === "pc" && <ThisPc ctx={ctx} onReady={onReady} />}
          {step === "hub" && <Hub ctx={ctx} onReady={onReady} />}
          {step === "discord" && <Discord onReady={onReady} />}
          {step === "agents" && <Agents ctx={ctx} />}
          {step === "extras" && <Extras onReady={onReady} />}
          {step === "done" && <Done ctx={ctx} />}
        </div>
        <footer class="su-foot">
          <span class="su-count">{t("Étape {n} sur {total}", { n: index + 1, total: STEPS.length })}</span>
          {error && <span class="su-error" role="alert">{error}</span>}
          {step === "done" ? (
            <button type="button" class="btn primary" disabled={busy} onClick={() => void finish()}>
              {busy ? t("Ouverture…") : t("Ouvrir l'éditeur")}<Icon name="chevron-right" size={16} />
            </button>
          ) : (
            <>
              {step !== "welcome" && <button type="button" class="btn ghost" disabled={busy} onClick={() => void next(false)}>{t("Passer")}</button>}
              <button type="button" class={`btn${step === "hub" && !hubLit ? "" : " primary"}`} disabled={busy} onClick={() => void next(true)}>
                {step === "welcome" ? t("Commencer") : t("Continuer")}<Icon name="chevron-right" size={16} />
              </button>
            </>
          )}
        </footer>
      </main>

      <HubPreview ctx={ctx} step={step} />
    </div>
  );
}
