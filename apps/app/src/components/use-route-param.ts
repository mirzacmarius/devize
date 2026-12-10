import { useParams } from "@/lib/navigation";

/**
 * A parameter of the page's address, such as the Deviz id of
 * /estimates/$estimateId. A page whose parameter changes mounts afresh
 * (`defaultRemountDeps` in router.tsx), so its state never carries over to
 * another Deviz.
 */
export function useRouteParam(name: string): string {
  const value = useParams()[name];
  if (value === undefined) {
    throw new Error(
      `useRouteParam("${name}") needs a page with that parameter`,
    );
  }
  return value;
}
