# SOFTFarm release policy

- New purchasable items/features start closed to ordinary players. The owner reviews their appearance/value and explicitly opens sales from the admin dashboard.
- Do not assign a default price to a newly introduced offer unless the owner has approved a specific price. An absent/invalid price is never permission to purchase for zero.
- Keep price and sale status independent. Old enabled offers are not turned off merely because a new item is introduced.
- Where a closed-sale test mode is requested, the server must check the authenticated actual admin role; staff alone is not enough.
- Update the visible game version and dashboard release notice together, after checks pass. Tell the owner what changed.
- Keep existing player data intact. Apply additive, compatible migrations only when required. Avoid new Realtime subscriptions or continuous database polling unless essential.
