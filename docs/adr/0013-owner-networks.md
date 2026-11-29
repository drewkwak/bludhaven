# 0013. Owner networks: organizations linked by registrations, people only as hidden keys

Status: Proposed
Date: 2026-11-29

## Context

ADR 0011 joins lots whose owner of record is spelled the same way, and says that owners behind
different LLC names are not joined. In New York most rental buildings are owned by a one-building
LLC, so that join misses the landlord. HPD's multiple dwelling registrations (tesw-yqqr) and their
contacts (feu5-w2e2) name, for each registered building, the corporate owner, its head officer and
a business address. Who Owns What groups landlords from the same tables with every name in the
open. Andrew approved (2026-11-29) using people's names as join keys if they are hashed and never
shown.

## Decision

`bun pipeline owners:build` groups lots into networks: the connected sets of lots that share a key.

Keys, from HPD registrations that are current (ended less than a year ago), using only the contact
types that speak for the owner (HeadOfficer, IndividualOwner, CorporateOwner, JointOwner; never
Agent, SiteManager, Officer, Shareholder or Lessee):

- **org**: the corporate owner's name, normalized (`orgKey` in packages/schema/src/owners.ts). The
  lot's PLUTO owner of record is an org key too when it reads as an organization (ADR 0011's
  rule), which brings in lots HPD does not register.
- **addr**: the owner's or head officer's business address (number, street, ZIP; no unit).
- **person**: a head officer's, individual owner's or joint owner's first and last name together
  with their business address, hashed with a salt drawn at random for each build and kept in
  memory. The names, the salt and the hashes are never written to disk or published. The address is
  in the key so two people with a common name are not joined.
- **deed** (added Nov 29, 2026): an ACRIS deed (doc type DEED) recorded since 2010 for $100 or
  less, from an organization to an organization. A nominal deed between two companies is how a
  landlord moves a building between its own LLCs; a sale to a stranger carries a price. The key
  joins the lots of the grantor's and grantee's org keys and the deed's own lot. Grantors and
  grantees that are people, banks, trustees, public bodies or co-ops are dropped when the deeds are
  pulled (`owners:acris`), so the deed file holds only organization names and never a person's.

Guards, set to miss links rather than invent them:

- One- and two-family lots, co-ops and condominiums (PLUTO classes A, B, C6, C8, D0, D4, R; owner
  names like OWNERS CORP, TENANTS CORP, HDFC, BOARD OF MANAGERS), public owners (NYCHA, the city,
  the MTA, H+H) and banks or trustees carry no keys. A co-op's registration names its managing
  agent's office, which would join every co-op one firm manages; a trustee bank holds lots for
  many unrelated trusts.
- Organization names that are filler once legal-form words are dropped ("LLC", "SAME AS ABOVE")
  are not keys.
- An address links on its own only when at most 3 people stand behind it, or at most 8 with at
  least 10 lots each: a landlord's own office has many LLCs and few principals. An address with
  more people is a management firm, a law office or a registered agent, and only a person at that
  address links; such a person links at most 25 lots, past which they are likely the firm's staff.
  Dropped keys are counted in the manifest, never listed.
- Any key that would join more than 2,500 lots is dropped.
- Weak bridges are cut: a key on three lots or fewer that alone holds together two groups of five
  lots or more is dropped, and the check repeats. That is how two landlords get merged by one sold
  building still registered to the seller, or one shared typo.
- A deed key counts as many lots as it has deed lots for the weak-bridge rule, so one or two
  nominal deeds cannot merge two large networks; deeds where grantor and grantee normalize to the
  same name, or whose lot is not eligible, are ignored.
- A network is published only with at least two lots and one lot of three or more homes.

What a network shows: its organizations' names, its lots, and for each lot the keys that link it,
as "corporate owner ACME 1 LLC", "business address 10 MAIN ST", or "a head officer (name not
shown)". A business address is shown only when it is the address of a lot with three or more homes
or of a non-residential lot; otherwise it reads "a business address (not shown; it may be a home)".
A network is named after the organization on most of its lots, or after its office (a shown
business address) when that links at least three times as many lots, or after its largest lot's
address when nothing else can be named.

## Alternatives

- Names in the open, as Who Owns What does: finds the same networks and names private people.
- Organizations only (no person keys): misses most networks, since one-building LLCs often share
  only their head officer.
- Every ACRIS deed and mortgage: sales at a price join buyer and seller, who are usually
  strangers, and a lender joins every borrower. Only nominal org-to-org deeds are used; mortgages
  are not.
- Management company or agent as a key: one firm manages for many unrelated owners.

## Consequences

Networks can still be wrong. Each network page has a correction link and shows the evidence for
each lot. Lots on 1–2 family homes never appear, so a landlord's small homes are missed. The rule
lives in packages/pipeline/src/owners/build.ts and is tested there.
