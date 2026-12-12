// /donate: what the site is, why donations matter, and the gift itself (features/money/Donate).
// Stripe's Checkout page takes the card; this page never sees it.
import * as stylex from "@stylexjs/stylex";
import { createFileRoute } from "@tanstack/react-router";
import { BRAND_NAME } from "@bludhaven/ui/brand";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { Donate } from "../features/money/Donate";
import { getDonateFacts } from "../features/money/facts";
import { useMoney } from "../features/money/useMoney";
import { seoHead, siteOf } from "../features/seo/head";
import { ContactLink, DocFrame, useContact } from "../features/shell/DocPage";
import { m } from "../paraglide/messages.js";

export const Route = createFileRoute("/donate")({
  validateSearch: (raw: Record<string, unknown>): { thanks?: "once" | "month" } =>
    raw.thanks === "once" || raw.thanks === "month" ? { thanks: raw.thanks } : {},
  loader: () => getDonateFacts(),
  head: ({ matches }) =>
    seoHead(siteOf(matches), { title: m.donate_title(), description: m.donate_desc({ brand: BRAND_NAME }), path: "/donate" }),
  component: DonatePage,
});

function DonatePage() {
  const { thanks } = Route.useSearch();
  const money = useMoney();
  const facts = Route.useLoaderData();
  const contact = useContact();
  return (
    <DocFrame crumb={m.donate_title()} width="full" bg="void">
      <Donate money={money} facts={facts} {...(thanks ? { thanks } : {})} />
      {contact ? (
        <p {...stylex.props(s.contact)}>
          {m.donate_contact()} <ContactLink {...stylex.props(s.link)} />
        </p>
      ) : null}
    </DocFrame>
  );
}

const s = stylex.create({
  contact: { margin: 0, paddingBlock: space.s6, paddingInline: space.s4, textAlign: "center", color: color.fg3, fontSize: t.sm },
  link: { color: color.fg2, overflowWrap: "anywhere" },
});
