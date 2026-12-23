# Build loop and hand-off

Dec 21, 2026 · The plan Codex and Claude Code work from. No code has changed.

Forma’s cinematic work runs as a build loop: an agent takes one phase, builds it, renders captures, judges them against the target look and the phase’s checks, logs the result, and either loops again or opens a pull request for your review. You accept each phase by eye before the next one that depends on it starts. I’ve read “looping” as this build loop, the same way the homestead spec was written for a Claude Code build loop. If you meant looping animations or exports, the camera moves on the camera spec tab are where that lives.

The detailed specs: [Lighting rig spec](lighting-rig.md), [Camera and framing spec](camera-framing.md), [Finish and grade spec](finish-grade.md), [Gas look spec](gas-look.md). Depth of field and the cc-webgl decision are on the [Roadmap](roadmap.md) tab.

## Target look

Every phase is judged against these. They describe qualities, not a copy of any film or product.

- **One subject, placed with intent.** Off-centre on a thirds or golden point, with open space on the side it faces or drifts toward.
- **Light with a direction.** You can point to the key. There’s a shadow side, and a rim that separates the edge from the backdrop.
- **Soft highlights, real blacks.** Highlights roll off without flat white patches. Dark palettes go deep without crushing detail in the object.
- **Depth.** The subject is sharp and what’s in front of or behind it is soft. Haze sits in space around it.
- **A restrained palette.** Two or three colours and at most one accent, with a low-saturation base that sits next to linefield’s monochrome house look.
- **Long-lens calm.** Mostly 85 to 135 mm, level or low angles, flattened perspective.
- **Film texture.** Fine grain, a gentle vignette, glow around highlights.
- **Slow motion.** Drift, push and rise, not spin.

Checks an agent can measure on each capture:

- clipped white pixels on the object under 0.5%;
- object-to-backdrop luminance contrast above the legibility threshold the Surprise Me work sets;
- mean saturation within the palette’s cap (Ink at most 0.06, matching linefield);
- the object’s centre within 2% of its anchor point;
- transparent PNG corners at zero alpha.

## The loop, per phase

1. **Read** this tab, the phase’s spec tab and the repo’s `BRIEF.md`. Check that the phases it depends on are accepted.
2. **Branch** from current main in the right repo. cc-webgl changes land first when a phase touches both.
3. **Baseline:** render the phase’s capture set on main before changing anything.
4. **Build** the phase, keeping to its file list and leaving out what the spec puts out of scope.
5. **Check:** library typecheck, tests and build; app typecheck and build; `npm run check:bundle`; the phase’s browser checks.
6. **Capture** the same set on the branch, with the same camera, size and settings as the baseline.
7. **Judge** the before and after against the target look and the phase’s acceptance list. Write down what passes, what fails and why.
8. **Loop** back to step 4 if something fails, up to three times. If it still fails, stop and log what blocks it for you.
9. **Log** the result (see below) and open a draft pull request with the before and after sheet.
10. **Wait** for your visual review. A phase is done when you accept it, not when its checks pass, the same rule the V2 brief uses.

Captures need Chrome. The repo’s scripts run headless Chrome with SwiftShader, which works on your Mac and in GitHub Actions but not in my cloud machine. A real GPU and phone check happens before you accept each visual phase.

## Capture commands

From the Forma repo, after cc-webgl is built as a sibling:

```
npm run build                     # library, at the repo root
cd app && npm run dev -- --port 5183 --strictPort
npm run presets:capture           # every preset, into public/presets
npm run presets:check             # stale-capture gate
node scripts/capture-shape-audit.mjs            # 30-shape sheet
node scripts/capture-shape-audit.mjs --matrix   # 42-frame material sheet
node scripts/capture-gas-review.mjs             # Gas sheet
node scripts/capture-home-stills.mjs            # homepage stills
node e2e/verify-composed.mjs                    # linefield scenes
npm run check:bundle
```

Some scripts expect a specific port; each file’s header says which.

## Order and dependencies

Phases on the same row can run in parallel.

| Step | Phases | Depends on | Repo | Suggested agent |
| --- | --- | --- | --- | --- |
| 0 | Pin cc-webgl in Forma’s deploy and fix the Solid to Gas path; liquid stays as it is | Your calls on both | Forma, cc-webgl | Claude Code |
| 1 | F1 fixed finish chain; L1 rig model; C1 lens presets | Step 0 | Forma | F1 and C1 Codex, L1 Claude Code |
| 2 | Palettes with F2 Looks and L2 rig presets; C2 anchors and guides | Step 1 | Forma | Claude Code for palettes and rigs, Codex for C2 |
| 3 | G1 light the gas; D1 particle depth blur | L1, C1 | cc-webgl, then Forma | Claude Code |
| 4 | C3 shots on presets; L3 lighting controls; new opening scenes | Step 2 | Forma | Codex |
| 5 | G2 shape the cloud; F3 halation and split toning | G1, F2 | cc-webgl, Forma | Claude Code |
| 6 | D2 depth of field pass; D3 lens render for stills | Your cc-webgl call, D1 | cc-webgl, Forma | Claude Code |
| 7 | C4 camera moves; Surprise Me rolls shots | C3 | Forma | Codex |
| 8 | Optional: L5 baked occlusion, F4 LUTs, G4 light shafts | As each spec says | Forma, cc-webgl | Either |
| 9 | Your call on whether to hide liquid; recapture everything; release review | All the above | Forma, cc-webgl | Claude Code |

The agent split is a suggestion: Claude Code for shaders and anything crossing into cc-webgl, Codex for editor UI and presets. Swap them freely.

## A phase brief an agent can start from

Paste this, filled in, as the first message to Codex or Claude Code:

```
Phase: <id and name, e.g. L1 Rig model>
Repo and branch: <repo>, branch from main
Read first: this hand-off tab, the <spec> tab, BRIEF.md
Depends on: <accepted phases>
Goal: <one sentence from the spec>
Files: <from the spec>
Out of scope: <from the spec>
Acceptance: <from the spec, plus the target-look checks>
Captures: <which sheets, baseline on main first>
Loop limit: 3 passes, then stop and report
Log: BRIEF.md update row, app/reviews/<date>-<phase>/README.md, draft PR body
```

The specs live in this folder (`docs/cinematic/`), so every agent reads the same copy. Point the brief at the files rather than pasting them.

## Where progress is logged

- **In the repo (the record):** a row in `BRIEF.md`’s update table, a review folder `app/reviews/<date>-<phase>/` with captures and a short README, as the December reviews already do, and the draft PR body with before and after.
- **In this doc:** the build log below, which I keep in step with the PRs when you ask.

## Build log

| Date | Phase | Agent | PR | Result |
| --- | --- | --- | --- | --- |
| Dec 21 | Research and specs | Claude | None | Specs written; nothing built |

## Your calls before the loop starts

The ones that block step 0 or 1 come first.

- [x] Pin Forma’s deploy to a fixed cc-webgl version?

  Decided Dec 21: yes. Step 0 pins cc-webgl to a fixed version in Forma’s deploy.
- [x] When to decide on liquid?

  Decided Dec 21: liquid stays as it is through the work, and you decide at the end whether to hide it. Nothing is hidden at the start and nothing is deleted.

  Decided Dec 21: keep the Solid to Gas fix in step 0, so switching Solid to Gas no longer turns Liquid on partway through. It hides nothing.
- [x] Commit these specs to the repo as `docs/cinematic/`?

  Decided Dec 22: yes. They're in this folder.
- [ ] Ink with the Rim rig as the opening look?
- [ ] Default lens 85 mm for objects, 35 mm for composed scenes?
- [ ] Replace the one-per-slot effect picker with Looks?
- [ ] Allow a `lens` subpath in cc-webgl for depth of field?
- [ ] Keep PNG with transparency and add JPG?
- [ ] The agent split above, or a different one?

The smaller calls are on each spec tab.
