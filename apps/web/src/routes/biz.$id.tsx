// /biz/{id}: a business by its agency id (ADR 0024), server-rendered from one detail file.
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { loadBusiness } from "../features/business/data.server";
import { businessSeo } from "../features/business/seo";
import type { BusinessResult } from "../features/business/types";
import { BusinessRoute } from "../features/business/routes";
import { seoHead, siteOf } from "../features/seo/head";

const getBusiness = createServerFn({ method: "GET" })
  .validator((id: string) => id)
  .handler(async ({ data: id }): Promise<BusinessResult> => {
    try {
      const v = await loadBusiness(id);
      return { ok: true, v, seo: businessSeo(id, "missing" in v ? undefined : v) };
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  });

export const Route = createFileRoute("/biz/$id")({
  loader: ({ params }): Promise<BusinessResult> | BusinessResult =>
    // BUSINESS_ID_RE (schema/businesses), written out so the shared route tree doesn't carry the module.
    /^(\d{5,10}|BA-\d{1,9}-\d{4})$/.test(params.id)
      ? getBusiness({ data: params.id })
      : { ok: true, v: { missing: "business" } },
  staleTime: 300_000,
  head: ({ loaderData, matches, params }) =>
    seoHead(
      siteOf(matches),
      loaderData?.ok && loaderData.seo
        ? loaderData.seo
        : {
            title: "No such business",
            description: "There is no business with this id in the current build.",
            path: `/biz/${params.id}`,
            noindex: true,
          },
    ),
  component: BusinessRoute,
});
