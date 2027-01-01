// /s/{slug}: a study (design direction A, "the month it sells"): the ratio as the display figure,
// the claim in a sentence, the event-time chart at full width with its notes on it, then the cuts it
// holds on, what follows the event across other records, how sure, what it does not show, and how.
import { part } from "@bludhaven/ui";
import * as stylex from "@stylexjs/stylex";
import type { Study } from "./data.server";
import { m } from "../../paraglide/messages.js";
import { SeasonPage } from "./SeasonPage";
import { s, Top } from "./ui";

export function StudyPage({ st }: { st: Study | null }) {
  if (st) return <SeasonPage st={st} />;
  return (
    <div data-scroll="page" {...stylex.props(s.page, part.docPage)}>
      <Top crumb={m.side_study_not_found()} />
      <main {...stylex.props(part.doc, s.wide)}>
        <h1 {...stylex.props(s.claim)}>{m.side_study_none()}</h1>
        <p {...stylex.props(s.lede)}>{m.side_study_none_sub()}</p>
      </main>
    </div>
  );
}
