// Head tags for /biz/{id}, built on the server.
import type { PageSeo } from "../seo/head";
import { businessTitle } from "../../lib/businessSearch";
import type { BusinessView } from "./types";
import { gradeNow } from "./words";
import { m } from "../../paraglide/messages.js";

export function businessSeo(id: string, v: BusinessView | undefined): PageSeo {
  if (!v)
    return {
      title: m.biz_seo_missing(),
      description: m.biz_seo_missing_desc(),
      path: `/biz/${id}`,
      noindex: true,
    };
  const b = v.b;
  const name = businessTitle(b.name);
  const where = [b.address, b.boro].filter(Boolean).join(", ");
  if (b.inspections) {
    const g = gradeNow(b.inspections, v.actions);
    return {
      title: m.biz_seo_food({ name }),
      path: `/biz/${id}`,
      description: m.biz_seo_food_desc({ name, where: where ? `, ${where}` : "", grade: g.letter ? m.biz_seo_grade({ letter: g.letter }) : "", n: String(b.inspections.length) }),
    };
  }
  return {
    title: m.biz_seo_dcwp({ name }),
    path: `/biz/${id}`,
    description: m.biz_seo_dcwp_desc({ name, where: where ? `, ${where}` : "" }),
  };
}
