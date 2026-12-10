import { ThemeProvider as NextThemesProvider } from "next-themes";
import type { ComponentProps } from "react";

type ThemeProviderProps = Omit<
  ComponentProps<typeof NextThemesProvider>,
  "scriptProps"
>;

/**
 * next-themes, with its inline theme script made inert: index.html already
 * sets the theme before the app loads, and React never runs a script it
 * renders, only warns about it. A `text/plain` script is a data block React
 * accepts silently.
 */
export function ThemeProvider(props: ThemeProviderProps) {
  return <NextThemesProvider {...props} scriptProps={{ type: "text/plain" }} />;
}
