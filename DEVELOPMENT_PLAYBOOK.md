# Game development prompt playbook

Reference studied 2026-12-28: https://gist.github.com/ohmiler/0459280966e66fd8dec3ba76b08d50b3

Use the workflow idea, not the sample game's code or assets. Adapt the scope and technology to the existing project.

## Prompt pattern for a single milestone
1. Establish the current checkpoint, what already works, audience/platform, visual style, and non-negotiable constraints.
2. State an observable player-facing outcome, the exact in-scope feature, and explicitly out-of-scope work.
3. Identify the boundaries: data/state, simulation/rules, rendering/assets, input, UI, persistence. A visual redesign should not change game rules or logical IDs.
4. Describe player actions and the response to valid, invalid, canceled, repeated, or interrupted actions. Keep feedback informative.
5. Give measurable acceptance checks: actual play through the feature, normal and edge cases, regression of affected existing features, type/build checks, screenshots and measured performance when applicable.
6. Ask for evidence and limitations, not claims. Distinguish mocked data, runtime screenshots, emulated devices and actual device testing.
7. Checkpoint/commit only files within scope; deploy after verification and authorization. Preserve existing saves and release policy.

## Application examples
- SOFTFarm: change the mobile controls while keeping tap-based farming, market, inventory, Co-op, player IDs and all existing economics; prove drag cannot accidentally plant or harvest and no new database polling occurs.
- SIAMARA: improve one building family or one UX flow at a time. Preserve grid and construction footprint, existing player saves and systems. Compare actual camera views and visual cohesion with approved references; replace art independently of simulation. Do not mistake a mockup or successful compilation for actual gameplay quality.
