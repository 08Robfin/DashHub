// The real Hub on demo data. The landing page drives it from outside: { page } swipes, { approval } asks for permission.
import "../font.css";
import { requestApproval } from "./mock";
import { goToPage } from "../../web/src/core/store";
import "../../web/src/hub.tsx";

addEventListener("message", (e) => {
  if (e.origin !== location.origin) return;
  if (typeof e.data?.page === "number") goToPage(e.data.page);
  if (e.data?.approval) requestApproval();
});
