import { useEffect } from "react";

/** The browser tab's title while the page shows, as "Title · Devize". */
export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · Devize`;
    return () => {
      document.title = "Devize";
    };
  }, [title]);
}
