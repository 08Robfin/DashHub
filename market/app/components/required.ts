import { useState } from "react";

const join = (names: string[]) => (names.length < 2 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** Keeps a form with empty required fields from reaching the server, and says which ones are missing. */
export function useRequired() {
  const [missing, setMissing] = useState("");
  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    const empty = [...e.currentTarget.querySelectorAll<HTMLInputElement>("[required], [data-required]")].filter((i) => !i.disabled && !i.value.trim());
    if (!empty.length) return setMissing("");
    e.preventDefault();
    const first = empty[0];
    (first.type === "hidden" ? first.closest(".field")?.querySelector<HTMLElement>("button, input:not([type=hidden])") : first)?.focus();
    setMissing(`Fill in ${join(empty.map((i) => i.dataset.label ?? i.closest(".field")?.querySelector("span")?.textContent ?? i.name))} first.`);
  };
  return { missing, onSubmit };
}
