import { useState } from "preact/hooks";
import { t } from "../core/i18n";
import { Icon } from "../core/icons";
import { deck, say, type Action, type Sequence } from "../core/store";
import { Empty, Step } from "./Automations";
import { ActionList, root } from "./Logic";
import { Palette } from "./Palette";
import { addPreset, currentPage, mutate, tilesOf, uid } from "./model";

const list = (): Sequence[] => deck.value?.sequences ?? [];
const save = (next: Sequence[]) => mutate((d) => (d.sequences = next));

function* everyAction(): Generator<Action> {
	const walk = function* (actions?: Action[]): Generator<Action> {
		for (const a of actions ?? []) {
			yield a;
			yield* walk(a.then);
			yield* walk(a.else);
			yield* walk(a.actions);
			for (const b of a.branches ?? []) yield* walk(b.then);
			for (const b of a.buttons ?? []) yield* walk(b?.actions);
		}
	};
	const d = deck.value!;
	for (const p of d.pages) for (const w of tilesOf(p)) for (const key of ["actions", "holdActions", "doubleActions", "leftActions", "rightActions"]) yield* walk(w[key]);
	for (const a of d.automations ?? []) yield* walk(a.actions);
	for (const s of d.sequences ?? []) yield* walk(s.actions);
}

export const usesOf = (id: string) => [...everyAction()].filter((a) => a.do === "flow.call" && a.sequence === id).length;

export function saveAsSequence(name: string, actions: Action[]): Action[] {
	const seq: Sequence = { id: uid(), name: name.trim() || t("sequences.new_sequence"), actions: structuredClone(actions) };
	mutate((d) => (d.sequences = [...(d.sequences ?? []), seq]));
	return [{ do: "flow.call", sequence: seq.id }];
}

export function Sequences({ pick, setPick, onTemplates }: { pick?: string; setPick: (id?: string) => void; onTemplates: () => void }) {
	const items = list();
	const [confirm, setConfirm] = useState(false);
	const selected = items.find((s) => s.id === pick) ?? items[0];
	const replace = (s: Sequence) => save(items.map((x) => (x.id === s.id ? s : x)));
	const add = () => {
		const s: Sequence = { id: uid(), name: t("sequences.new_sequence"), actions: [] };
		save([...items, s]);
		setPick(s.id);
	};
	if (!selected) {
		return (
			<Empty icon="play" title={t("sequences.no_sequence_yet")} text={t("sequences.a_sequence_is_a_list")}>
				<button type="button" class="btn primary" onClick={add}>
					<Icon name="plus" size={14} />
					{t("sequences.create_a_sequence")}
				</button>
				<button type="button" class="btn" onClick={onTemplates}>
					<Icon name="sparkle" size={14} />
					{t("automate.start_from_a_template")}
				</button>
			</Empty>
		);
	}
	const used = usesOf(selected.id);
	return (
		<div class="studio-split has-palette">
			<div class="studio-list">
				<ul role="list">
					{items.map((s) => (
						<li key={s.id}>
							<button
								type="button"
								aria-current={s.id === selected.id}
								class={`ext-row auto-row${s.id === selected.id ? " on" : ""}`}
								onClick={() => {
									setPick(s.id);
									setConfirm(false);
								}}>
								<Icon name="play" size={18} />
								<span class="auto-row-text">
									<span class="ext-name">{s.name || t("logic.untitled")}</span>
									<span class="auto-row-when">{t(s.actions.length === 1 ? "sequences.n_action" : "sequences.n_actions", { n: s.actions.length })}</span>
								</span>
							</button>
						</li>
					))}
				</ul>
				<button type="button" class="btn dashed" onClick={add}>
					<Icon name="plus" size={14} />
					{t("sequences.new_sequence")}
				</button>
				<button type="button" class="btn ghost" onClick={onTemplates}>
					<Icon name="sparkle" size={14} />
					{t("automate.start_from_a_template")}
				</button>
			</div>
			<div class="flow" key={selected.id}>
				<header class="flow-head">
					<input
						class="auto-name"
						value={selected.name}
						aria-label={t("sequences.sequence_name")}
						onInput={(e) => replace({ ...selected, name: e.currentTarget.value })}
					/>
				</header>
				<div class="flow-bar">
					<p class="flow-status">{used ? t(used === 1 ? "sequences.used_once" : "sequences.used_n_times", { n: used }) : t("sequences.not_used_yet")}</p>
					<button
						type="button"
						class="btn"
						onClick={() => {
							addPreset({ type: "button", w: 2, h: 2, label: selected.name, icon: "play", actions: [{ do: "flow.call", sequence: selected.id }] });
							say(t("automate.added_to_page", { page: currentPage()?.name ?? "" }));
						}}>
						<Icon name="grid" size={14} />
						{t("sequences.place_as_button")}
					</button>
					<button
						type="button"
						class={`btn${confirm ? " danger" : " ghost"}`}
						aria-label={t("editor.delete")}
						title={t("editor.delete")}
						onClick={() => {
							if (!confirm) return setConfirm(true);
							save(items.filter((x) => x.id !== selected.id));
							setPick(undefined);
							setConfirm(false);
						}}>
						<Icon name="trash" size={14} />
						{confirm && t("editor.confirm")}
					</button>
				</div>
				{confirm && used > 0 && <span class="hint warn">{t("sequences.keys_that_call_it_will_show")}</span>}
				<div class="flow-steps">
					<Step icon="play" title={t("logic.actions")} hint={t("automate.sequence_hint")}>
						<ActionList actions={selected.actions} onChange={(actions) => replace({ ...selected, actions })} inSequence={selected.id} />
					</Step>
				</div>
			</div>
			<aside class="studio-palette" aria-label={t("editor.add_an_action")}>
				<Palette onPick={(pick) => root.add?.(pick.id)} />
			</aside>
		</div>
	);
}
