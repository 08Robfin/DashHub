// Jeu d'icônes de DashHub: Remix Icon (remixicon.com), grille 24, remplies avec la couleur du texte.
// Les noms sont ceux de DashHub. Voir scripts/icons.mjs pour la correspondance avec les noms Remix.
import { REMIX } from "./remix";

export const ICONS: Record<string, string> = REMIX;

/** name: une icône du jeu, ou "img:fichier" pour une image déposée par l'utilisateur. */
export function Icon({ name, size = 24 }: { name?: string; size?: number }) {
  if (name?.startsWith("img:")) {
    return <img class="icon-img" src={`/icons/${encodeURIComponent(name.slice(4))}`} width={size} height={size} alt="" />;
  }
  return (
    <svg class="icon" viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true">
      <path d={ICONS[name ?? ""] ?? ICONS.grid} />
    </svg>
  );
}
