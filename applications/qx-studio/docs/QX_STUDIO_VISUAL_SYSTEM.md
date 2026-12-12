# QX Studio visual system and delivery notes

## Intent
QX Studio is a focused project workspace with a coherent visual identity, clear hierarchy, and responsive navigation.

## Foundation
- Material 3 light theme.
- Primary identity: violet `#6658D3`; supporting action color: teal `#16A78A`.
- App canvas: `#F4F5FA`; surface: white; primary text: `#191B2A`; separators: `#E8EAF2`.
- Flat app bars and restrained surface elevation.

## Dashboard
- Mobile breakpoint: 700 logical pixels; the fixed side rail is hidden on compact layouts.
- Dashboard section heading wraps instead of forcing a single horizontal row.
- Feature cards use a consistent 22 px radius, subtle border/shadow, icon tile, two-line title/subtitle limits, and navigation affordance.
- Card extent is increased to protect Arabic/English content from clipping.

## Preservation
This pass changes presentation and responsive layout only. It does not intentionally alter project persistence, AI provider settings, Termux MCP bridge behavior, project creation, or navigation destinations.

## Verification status
Source changes and this document are committed to the feature branch. Flutter analyze, widget tests, Android build, on-device rendering, and APK installation have not yet been run for this change. Treat this as an implementation candidate, not a release-verified APK.
