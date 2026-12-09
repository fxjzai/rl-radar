// Navigation for the display-only X 一手 page. The desktop sidebar gets its own section; phones reach
// the same page from 我的, because the full sidebar is only drawn from the wide breakpoint up.
import { defineWebModule } from "@aihot/web/modules";
import { IconDoc } from "@aihot/web/components/icons";
import { L } from "@aihot/web/lib/i18n";

export const xhotWeb = defineWebModule({
  name: "xhot",
  sidebar: {
    sectionKey: "xhot",
    section: L("外站", "Elsewhere"),
    items: [{ to: "/xhot", label: L("X 一手", "X firsthand"), icon: IconDoc }],
  },
  tools: [{ to: "/xhot", label: L("X 一手", "X firsthand"), icon: <IconDoc size={20} /> }],
});
