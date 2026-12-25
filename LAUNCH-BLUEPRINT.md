# CrowRules TV — Cinematic Launch Landing Page

**Target:** June 1, 2027 (estimated)  
**Creative direction:** Premium cinematic television  
**Location identity:** Tacoma, Washington / 253 / Pacific Northwest  
**Scope:** Public launch landing page only

## Architecture

- `index.html`: standalone public launch landing page.
- `home.html`: preserved existing CrowRules TV streaming application.
- `assets/css/launch-landing.css`: isolated landing-page design system.
- `assets/js/launch-landing.js`: mobile navigation, sticky header, reveal-on-scroll, dynamic copyright year.

The landing page intentionally does not load the streaming application's Supabase, membership, catalog, player, or Mission Control scripts. This keeps the pre-launch presentation fast and prevents visual changes from disturbing the streaming application.

## Experience map

1. **Hero:** real Tacoma waterfront photography, cinematic dark treatment, “Television. Reimagined.” and estimated June 1, 2027 launch date.
2. **The vision:** explain the network's community-first, original-programming identity.
3. **The network:** introduce six channel concepts. The channel descriptions are launch concepts, not promises of confirmed programming.
4. **Originals:** spotlight Tacoma Nights and Back Deck Live using the established Friday premiere / Saturday live-show positioning.
5. **Viewer experience:** communicate discover, settle in, and participate.
6. **Launch:** repeat the estimated launch date and provide a route into the existing streaming application.
7. **Footer:** network identity and direct link to the streaming destination.

## Design system

- Near-black / charcoal foundation, silver typography, restrained crimson accent, warm metallic details.
- Barlow Condensed display typography and DM Sans body typography.
- Full-bleed real-world Tacoma imagery with layered gradients for text contrast.
- Responsive channel mosaic and compact mobile navigation.
- Motion is progressive enhancement and respects reduced-motion preferences.

## Preservation and routing

- `home.html` remains the full streaming application.
- Existing channel pages, guide, live TV, membership, Supabase, and Mission Control paths are not modified.
- “Explore the Network” and “Enter CrowRules TV” route to `home.html`.

## Launch messaging

Use “Estimated Launch — June 1, 2027” and retain the qualification that timing may change. Do not imply that the date is guaranteed.

## Pre-launch QA checklist

- Verify the Tacoma hero image and secondary photography load over HTTPS.
- Check desktop, tablet, and mobile layouts.
- Verify mobile navigation and keyboard Escape behavior.
- Verify all in-page anchors and `home.html` links.
- Check contrast, focus visibility, and reduced-motion behavior.
- Confirm GitHub Pages serves the landing page at the repository root.
- Reconfirm launch date and channel lineup before public launch.
