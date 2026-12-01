# Execution

How do door admission, qualification, rating, authority, and limit gates combine to derive `status`, `resultEligibility`, and `disposition`?

## Reading

Each rule row checks every listed condition column under strong Kleene conjunction (blank imposes no check) and concludes `status` and `resultEligibility` or `disposition`. A row marked `holds` is true of the system today; a row marked `owed` names target behavior not yet delivered; a row marked `out` is explicitly retired.

## Axes

| column            | part      | from                                                                        |
| ----------------- | --------- | --------------------------------------------------------------------------- |
| door              | condition | Subject door admission (`admitted` or `refused`)                            |
| eligibility       | condition | Qualification global `eligibility` (`eligible`, `ineligible`, `referral`)   |
| inputFault        | condition | Whether qualification or rating carries an input fault (`yes` or `no`)      |
| scopedReferral    | condition | Whether qualification scopes contain `referral` (`yes` or `no`)             |
| conditional       | condition | Whether a `condition` or scoped `restriction` finding is `met` (`yes`/`no`) |
| hasRating         | condition | Whether `definition.rating` is present (`yes` or `no`)                      |
| ratingOutcome     | condition | Rater outcome (`skipped`, `empty`, `failed`, or `rated`)                    |
| hasAuthority      | condition | Whether `definition.authority` is present (`yes` or `no`)                   |
| execSuccess       | condition | Whether execution has zero refusals and zero input faults (`yes` or `no`)   |
| limitApplied      | condition | Whether an authority `limit` determination fired (`yes` or `no`)            |
| status            | outcome   | Derived `ProgramResult.status` (`STATUSES`)                                 |
| resultEligibility | outcome   | Derived `ProgramResult.eligibility`                                         |
| disposition       | outcome   | Derived `ProgramResult.disposition` (`DISPOSITIONS` or `absent`)            |

## Status and eligibility

| id           | door     | eligibility    | inputFault | scopedReferral | conditional | hasRating | ratingOutcome              | status      | resultEligibility | why                                                                               | state | today |
| ------------ | -------- | -------------- | ---------- | -------------- | ----------- | --------- | -------------------------- | ----------- | ----------------- | --------------------------------------------------------------------------------- | ----- | ----- |
| execution-1  | refused  |                |            |                |             |           |                            | incomplete  | referral          | A door refusal yields incomplete status and referral eligibility.                 | holds |       |
| execution-2  | admitted | ineligible     |            |                |             |           |                            | ineligible  | ineligible        | Global ineligibility outranks faults and settles as ineligible.                   | holds |       |
| execution-3  | admitted | not ineligible | yes        |                |             |           |                            | incomplete  | referral          | Any input fault when not globally ineligible yields incomplete and referral.      | holds |       |
| execution-4  | admitted | referral       | no         |                |             |           |                            | referral    | referral          | Global referral without an input fault settles as referral.                       | holds |       |
| execution-5  | admitted | eligible       | no         | yes            |             |           |                            | referral    | eligible          | A scoped referral yields referral status while global eligibility stays eligible. | holds |       |
| execution-6  | admitted | eligible       | no         | no             | yes         | no        |                            | conditional | eligible          | An eligibility-only program with an applied condition is conditional.             | holds |       |
| execution-7  | admitted | eligible       | no         | no             | no          | no        |                            | eligible    | eligible          | An eligibility-only program with no condition is eligible.                        | holds |       |
| execution-8  | admitted | eligible       | no         | no             |             | yes       | skipped \| empty \| failed | unrated     | eligible          | A rated program without a successful non-empty rating resolves to unrated.        | holds |       |
| execution-9  | admitted | eligible       | no         | no             | yes         | yes       | rated                      | conditional | eligible          | A rated program with an applied condition or scoped restriction is conditional.   | holds |       |
| execution-10 | admitted | eligible       | no         | no             | no          | yes       | rated                      | eligible    | eligible          | A clean rated program with no condition resolves to eligible.                     | holds |       |

## Disposition

| id           | door     | eligibility | inputFault | scopedReferral | hasRating | ratingOutcome    | hasAuthority | execSuccess | limitApplied | disposition | why                                                                       | state | today |
| ------------ | -------- | ----------- | ---------- | -------------- | --------- | ---------------- | ------------ | ----------- | ------------ | ----------- | ------------------------------------------------------------------------- | ----- | ----- |
| execution-11 | refused  |             |            |                |           |                  |              |             |              | absent      | A door refusal produces incomplete status and skips authority evaluation. | holds |       |
| execution-12 | admitted |             |            |                |           |                  | no           |             |              | absent      | Omitting an authority definition produces no disposition.                 | holds |       |
| execution-13 | admitted |             |            |                |           |                  | yes          | no          |              | absent      | Any execution failure or refusal suppresses disposition.                  | holds |       |
| execution-14 | admitted |             |            |                |           |                  | yes          | yes         | yes          | absent      | An applied limit suppresses disposition even on clean execution.          | holds |       |
| execution-15 | admitted | eligible    | no         | no             | yes       | skipped \| empty | yes          | yes         | no           | absent      | Unrated status suppresses disposition even when authority runs cleanly.   | holds |       |
| execution-16 | admitted | ineligible  | no         |                |           |                  | yes          | yes         | no           | denied      | Clean execution with global ineligibility and no limits yields denied.    | holds |       |
| execution-17 | admitted | referral    | no         |                |           |                  | yes          | yes         | no           | submitted   | Clean execution with global referral and no limits yields submitted.      | holds |       |
| execution-18 | admitted | eligible    | no         | no             | no        |                  | yes          | yes         | no           | approved    | Clean eligibility-only execution with global eligibility yields approved. | holds |       |
| execution-19 | admitted | eligible    | no         | no             | yes       | rated            | yes          | yes         | no           | approved    | Clean rated execution with global eligibility yields approved.            | holds |       |
| execution-20 | admitted | eligible    | no         | yes            |           |                  | yes          | yes         | no           | approved    | Clean scoped referral execution keeps global eligibility and approves.    | holds |       |
