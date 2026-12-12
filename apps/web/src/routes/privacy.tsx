// /privacy: what the site keeps about visits and questions (ADR 0017), in plain words. Static.
import * as stylex from "@stylexjs/stylex";
import { createFileRoute } from "@tanstack/react-router";
import { seoHead, siteOf } from "../features/seo/head";
import { ContactLink, DocFrame, DocSection, DocTitle, doc, useContact } from "../features/shell/DocPage";
import { m } from "../paraglide/messages.js";

export const Route = createFileRoute("/privacy")({
  head: ({ matches }) => seoHead(siteOf(matches), { title: m.app_privacy(), description: m.app_privacy_desc(), path: "/privacy" }),
  component: Privacy,
});

const ITEMS = (): [string, string, string?][] => [
  [m.app_privacy_questions(), m.app_privacy_questions_p()],
  [m.app_privacy_counts(), m.app_privacy_counts_p()],
  [m.app_privacy_cookies(), m.app_privacy_cookies_p()],
  [m.app_privacy_months(), m.app_privacy_months_p()],
  [m.app_privacy_paid(), m.app_privacy_paid_p(), "ads"],
  [m.app_privacy_no_one(), m.app_privacy_no_one_p()],
];

function Privacy() {
  const contact = useContact();
  return (
    <DocFrame crumb={m.app_privacy()}>
      <DocTitle title={m.app_privacy_h1()} lede={m.app_privacy_lede()} />
      {ITEMS().map(([h, p, id]) => (
        <DocSection key={h} id={id} title={h}>
          <p {...stylex.props(doc.p)}>{p}</p>
        </DocSection>
      ))}
      {contact ? (
        <DocSection id="contact" title={m.app_privacy_contact()}>
          <p {...stylex.props(doc.p)}>
            {m.app_privacy_contact_p()} <ContactLink {...stylex.props(doc.link)} />
          </p>
        </DocSection>
      ) : null}
    </DocFrame>
  );
}
