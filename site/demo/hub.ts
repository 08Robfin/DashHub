// The real Hub on demo data. The landing page drives it from outside: { profile } and { page } pick what it shows, { approval } asks for permission.
import "../font.css";
import { requestApproval } from "./mock";
import { goToPage, profileChoice } from "../../web/src/core/store";
import "../../web/src/hub.tsx";

addEventListener("message", (e) => {
  if (e.origin !== location.origin) return;
  if (typeof e.data?.profile === "string") profileChoice.value = { active: e.data.profile, locked: false, follow: false };
  if (typeof e.data?.page === "number") goToPage(e.data.page);
  if (e.data?.approval) requestApproval();
});
