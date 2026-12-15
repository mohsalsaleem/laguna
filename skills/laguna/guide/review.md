# Live review

Use this when a person wants to compare a change before it is saved.

    laguna dev --project "$P"      # keep running; the canvas reloads on changes
    laguna agent --project "$P"    # in another process

## Propose branches

Start with `{"op":"inspect"}` and `{"op":"feedback"}`. For actions the model already has:

    {"op":"propose","title":"Recover with Wallet","steps":[...],"focus":"$paid"}

The saved graph is unchanged until the reviewer approves in Review proposal. Tell them which
branch to try. Do not run apply, atlas or edit the saved files while a proposal is pending.

## Propose source changes (JavaScript projects)

`{"op":"draft"}` returns a folder with copies of model.js, view.js and scenarios.json. It may
hold earlier draft work. Edit only those, run `check` against that folder, then send to the
original project:

    {"op":"propose","draft":true,"title":"Offer another card after a decline"}

TypeScript and React projects support branch proposals only; say so before editing their source.

## After the decision

Read `{"op":"feedback"}`. For requested changes, revise and resubmit with the prior proposal
ID in `replaces`. If the project changed meanwhile, inspect again first. After approval, run
`check` and export.

## Notes from an exported file

Reviewers add notes in an export's Feedback panel and send back JSON.

    laguna feedback FILE.json      # import; also merges paths the reviewer explored
    laguna feedback                # list; `stale` marks notes whose path no longer exists
    laguna feedback clear

Address each note. The `feedback` op returns the same list as `notes`.
