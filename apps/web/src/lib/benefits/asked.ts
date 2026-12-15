// Searches that ask what help a household can get ("what benefits do I qualify for", "am I eligible
// for SNAP", "how do I apply for Medicaid", "help paying my heating bill") open the benefits checkup.
// Searches for where the help is ("SNAP office near me", "where can I apply for food stamps", "benefits
// center in the Bronx") stay with the Help layer on the map (lib/helpAsk). Small and pure, so the
// search box can test every search without loading the checkup.

/** The programs the checkup screens, by the names people type. */
const PROGRAM =
  /\b(snap|food stamps|ebt|wic|medicaid|cash assistance|public assistance|welfare|heap|heating assistance|child health plus|essential plan|fair fares|reduced[- ]fares?|3-?k|pre-?k|child ?care (vouchers?|assistance|subsid(y|ies))|eitc|earned income (tax )?credit|child tax credit|lifeline|scrie|drie|summer ebt|idnyc|health (?:insurance|coverage)|section 8|housing (?:choice )?vouchers?|public housing|nycha(?: apartment| housing)?|housing (?:connect|lotter(?:y|ies))|mitchell[- ]lama|head start|syep|summer youth employment|summer jobs?|workforce ?1|unemployment(?: insurance| benefits)?|paid (?:family|prenatal) leave|star (?:credit|exemption)|school tax relief|sche|dhe|veterans'? (?:property tax )?exemption|epic|medicare savings(?: program)?|nyc care|one shot deal|emergency assistance|homebase|fheps|cooling assistance|free (?:air conditioner|ac)|big apple connect|affordable broadband|csfp|(?:senior )?food box|home care|access-a-ride|right to counsel|free (?:eviction )?lawyer)\b/i;

/** Help in general, as a program. */
const BENEFITS =
  /\b(benefits?|government (help|aid|assistance|programs?)|assistance programs?|aid programs?|public assistance)\b/i;

/** Asking whether, or how, the household gets it. */
const ELIGIBLE =
  /\b(qualif(y|ies|ied)|eligib\w*|entitled|(can|could|do|would|will) (i|we|my family) (get|receive)|am i able to get|how (do|can) (i|we) (get|apply|sign up)|how to (get|apply|sign up)|apply(ing)? (for|to)|sign(ing)? up for|screener|screening|checkup|check-?up)\b/i;

/** The words of a search for a place to go, which the Help layer answers. */
const WHERE =
  /\b(offices?|cent(er|re)s?|near|nearby|nearest|closest|where|locations?|address(es)?|in (manhattan|brooklyn|queens|the bronx|bronx|staten island))\b/i;

/** "Benefits", "what benefits", "NYC benefits", "assistance programs": the topic on its own. */
const ALONE =
  /^\s*(?:what |nyc |my |government |public |city )?(?:benefits?|assistance programs?|aid programs?)(?: (?:in )?nyc| programs?| checkup| screener| finder)?\s*[?.!]*\s*$/i;

/** Help paying a bill the checkup covers (heating and power: HEAP; phone: Lifeline). */
const BILL =
  /\bhelp (?:with |paying )(?:my |our |the )?(heat(ing)?|electric(ity)?|utility|utilities|gas|power|con ?ed|phone) bills?\b/i;

/** The search asks what help the household can get, not where to find it. */
export function benefitsAsked(q: string): boolean {
  if (ALONE.test(q)) return true;
  if (WHERE.test(q)) return false;
  if (BILL.test(q)) return true;
  return ELIGIBLE.test(q) && (PROGRAM.test(q) || BENEFITS.test(q));
}
