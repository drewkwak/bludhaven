// Head tags for /biz/{id}, built on the server.
import type { PageSeo } from "../seo/head";
import { businessTitle } from "../../lib/businessSearch";
import type { BusinessView } from "./types";
import { gradeNow } from "./words";

export function businessSeo(id: string, v: BusinessView | undefined): PageSeo {
  if (!v)
    return {
      title: "No such business",
      description: "There is no business with this id in the current build.",
      path: `/biz/${id}`,
      noindex: true,
    };
  const b = v.b;
  const name = businessTitle(b.name);
  const where = [b.address, b.boro].filter(Boolean).join(", ");
  if (b.inspections) {
    const g = gradeNow(b.inspections, v.actions);
    return {
      title: `${name}: health grade and inspections`,
      path: `/biz/${id}`,
      description: `${name}${where ? `, ${where}` : ""}. ${g.letter ? `Health grade ${g.letter}. ` : ""}${b.inspections.length} DOHMH inspections with every violation cited.`,
    };
  }
  return {
    title: `${name}: licenses and complaints`,
    path: `/biz/${id}`,
    description: `${name}${where ? `, ${where}` : ""}. DCWP licenses, inspections and consumer complaints.`,
  };
}
