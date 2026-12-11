import {
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@devize/ui/dropdown-menu";
import { Monitor, Moon, Sun } from "lucide-react";
import { type Theme, useTheme } from "@/components/theme-provider";
import { useScopedI18n } from "@/locales/client";

const themes = ["light", "dark", "system"] as const satisfies Theme[];

const icons = { light: Sun, dark: Moon, system: Monitor } satisfies Record<
  Theme,
  unknown
>;

function isTheme(value: string): value is Theme {
  return themes.some((theme) => theme === value);
}

/** The account menu's theme choice: light, dark or the system's. */
export function ThemeMenu() {
  const t = useScopedI18n("theme");
  const tNavigation = useScopedI18n("navigation");
  const { theme, setTheme } = useTheme();
  const Icon = icons[theme];
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <Icon aria-hidden />
        {tNavigation("theme")}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <DropdownMenuRadioGroup
          value={theme}
          onValueChange={(value) => isTheme(value) && setTheme(value)}
        >
          {themes.map((value) => (
            <DropdownMenuRadioItem key={value} value={value}>
              {t(value)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}
