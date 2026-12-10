import { useSearchParams } from "@/lib/navigation";
import { NormForm } from "../_components/norm-form";

/**
 * A new norm's form, on the producer's side when the producer profile's
 * "Normă nouă" opens it. Each visit starts an empty form.
 */
export function NewNorm() {
  const owner = useSearchParams().get("for");
  return (
    <NormForm
      key={owner}
      initialOwner={owner === "producer" ? "manufacturer" : "organization"}
    />
  );
}
