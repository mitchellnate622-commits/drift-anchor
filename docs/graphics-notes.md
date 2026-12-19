# Graphics pass build notes (rulings and deferred items)

Copied from the build ledger before it was deleted.

## Rulings

1. Lighten about a third of the boulder tones (#6a6a72, #7a6a58) so the rubble stands out. Cost if wrong: none.
2. three 0.187 removed or changed three of the planned APIs:
   - `PCFSoftShadowMap` is replaced by `PCFShadowMap` with radius 2.5.
   - `RGBADepthPacking` was dropped, because it no longer has any effect.
   - The shadow camera uses up = −z so its −11..11 × −8..8 bounds cover the room.

   Cost if wrong: the shadow softness needs tweaking.
3. Five frame-timing e2e scenarios (full, hero-anim, moves, aim, economy) run with the test-only `?quality=low`, because software GL renders High at about 7 FPS. The other 14 scenarios run on High. Cost if wrong: a regression that only shows on High slips through in those flows.
4. The sun is now stronger than the ambient light (sun 2.6, ambient 1.2; it was 1.4 vs 2.1), so shadows read at posterize 16. Cost: none.
5. "Boulder centre depth ≤ 3 − r" measures how far the boulder's centre sits out from the wall's outer face. It is enforced in `rubbleAt` with a floor of r + 0.1, so no rubble pokes into the room. Cost if wrong: cosmetic.
6. The final fix wave lowered the door-channel rock and the passage roof, and fixed one stale comment. The other new minor findings were deferred. Cost if wrong: a slightly flatter look.

## Deferred minors

### Shadows
- The hero's shadow proxy doesn't copy each part's `visible` flag. This is latent: the only toggle is hiding the body in first person, and the proxy ignores that on purpose.
- The shadow check in tests is screenshot-only; there is no pixel assertion.
- `setQuality` sets `needsUpdate` redundantly on High.

### Dynamic resolution and device checks
- Dynamic resolution never responds to frames over 100 ms (under 10 FPS). It only lowers the pixel ratio, so it can't help if the 2048 shadow map is the bottleneck.
- Not yet measured on the iPhone XR:
  - the frame rate at High;
  - the sun/ambient balance.

### Shading and look
- The placeholder world styles still have low posterize values. Revisit them when those worlds ship.
- Door bars could cast shadows on Medium and High.
- Enemies don't receive shadows. For crowds it's a one-line change, but it costs fragment time on the phone.
- The spec's "subtle highlights" were dropped because they aren't cheap. The user should confirm the current look is enough.
