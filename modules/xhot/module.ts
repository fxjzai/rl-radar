// Addresses for the X 一手 display page. The module only renders a public page; it does not register
// API paths, redirects, or anything the publication layer would read.
import { defineModule } from "@aihot/contracts/modules";

export const xhot = defineModule({
  name: "xhot",
  pages: [{ path: "xhot", file: "web/page.tsx" }],
});
