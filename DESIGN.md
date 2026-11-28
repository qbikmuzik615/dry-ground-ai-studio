---
version: alpha
name: Dry Ground Recovery — Haven, Waypoint and Solace
description: Accessible, recovery-centered resident and housing operations workspace
colors:
  primary: "#193D35"
  on-primary: "#FFFFFF"
  secondary: "#38684F"
  tertiary: "#AD733C"
  neutral: "#F6F4EE"
  surface: "#FFFDF8"
  on-surface: "#1A2420"
  error: "#A12632"
  haven-light-canvas: "#F6F4EE"
  haven-light-surface: "#FFFDF8"
  haven-light-surface-subtle: "#E7EFE9"
  haven-light-on-surface: "#1A2420"
  haven-light-muted: "#4E5D56"
  haven-light-primary: "#193D35"
  haven-light-on-primary: "#FFFFFF"
  haven-light-primary-soft: "#E3EDE6"
  haven-light-outline: "#E4DFD3"
  haven-light-accent: "#AD733C"
  haven-dark-canvas: "#101916"
  haven-dark-surface: "#17231F"
  haven-dark-surface-subtle: "#1F2E29"
  haven-dark-on-surface: "#EDF3EF"
  haven-dark-muted: "#B1C2BA"
  haven-dark-primary: "#9CD9BD"
  haven-dark-on-primary: "#14251D"
  haven-dark-primary-soft: "#25473E"
  haven-dark-outline: "#52685D"
  haven-dark-accent: "#D4965B"
  waypoint-light-canvas: "#F6F4FB"
  waypoint-light-surface: "#FFFFFF"
  waypoint-light-surface-subtle: "#F0EDF9"
  waypoint-light-on-surface: "#29213E"
  waypoint-light-muted: "#615774"
  waypoint-light-primary: "#5946A2"
  waypoint-light-on-primary: "#FFFFFF"
  waypoint-light-primary-soft: "#E9E3FA"
  waypoint-light-outline: "#DED9EC"
  waypoint-light-accent: "#7659B6"
  waypoint-dark-canvas: "#201B32"
  waypoint-dark-surface: "#2A2440"
  waypoint-dark-surface-subtle: "#2E2945"
  waypoint-dark-on-surface: "#F3EEFC"
  waypoint-dark-muted: "#C5BDD8"
  waypoint-dark-primary: "#C6B5FF"
  waypoint-dark-on-primary: "#241A42"
  waypoint-dark-primary-soft: "#41365F"
  waypoint-dark-outline: "#665B81"
  waypoint-dark-accent: "#C6B5FF"
  solace-light-canvas: "#EFF5F4"
  solace-light-surface: "#FBFDFD"
  solace-light-surface-subtle: "#EAF2F2"
  solace-light-on-surface: "#17383B"
  solace-light-muted: "#49666A"
  solace-light-primary: "#28696E"
  solace-light-on-primary: "#FFFFFF"
  solace-light-primary-soft: "#DCEEED"
  solace-light-outline: "#D1E1E0"
  solace-light-accent: "#3C7B80"
  solace-dark-canvas: "#0E2029"
  solace-dark-surface: "#172E38"
  solace-dark-surface-subtle: "#152F3B"
  solace-dark-on-surface: "#EAF6F4"
  solace-dark-muted: "#B1CCCD"
  solace-dark-primary: "#9BE0DF"
  solace-dark-on-primary: "#102B36"
  solace-dark-primary-soft: "#1C414C"
  solace-dark-outline: "#52747C"
  solace-dark-accent: "#9BE0DF"
typography:
  headline-display:
    fontFamily: Newsreader
    fontSize: 40px
    fontWeight: 500
    lineHeight: 1.08
    letterSpacing: -0.035em
  headline-lg:
    fontFamily: Newsreader
    fontSize: 32px
    fontWeight: 500
    lineHeight: 1.15
  headline-md:
    fontFamily: DM Sans
    fontSize: 22px
    fontWeight: 650
    lineHeight: 1.3
  body-md:
    fontFamily: DM Sans
    fontSize: 16px
    fontWeight: 450
    lineHeight: 1.5
  body-sm:
    fontFamily: DM Sans
    fontSize: 14px
    fontWeight: 450
    lineHeight: 1.5
  label-md:
    fontFamily: DM Sans
    fontSize: 13px
    fontWeight: 650
    lineHeight: 1.4
rounded:
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  full: 9999px
spacing:
  base: 4px
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
  gutter: 16px
  touch-target: 44px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.md}"
    padding: 12px
    height: 44px
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.lg}"
    padding: "{spacing.md}"
  input:
    rounded: "{rounded.md}"
    padding: 12px
    height: 44px
---

# Dry Ground Recovery Design System

## Overview
One day at a time. The product supports recovery housing residents, house managers, administrators and finance staff. Resident experience leads with the person's next meaningful action, not scores. Staff experience leads with operational attention and exact scope. Original reference designs and current source jointly inform this specification; no claim of external brand approval.

Haven: warm editorial calm, sunrise landscape, evergreen sidebar, recovery ring and compact action rows. Waypoint: lavender, structured intake, explicit stages and clear services. Solace: reflective teal/indigo, optional private milestones and a restrained visual centerpiece. All three are different compositions over one set of authorized operations.

## Colors
Haven's cream, evergreen and subdued sage originate in Stitch and AI Studio palettes. Waypoint's lavender and Solace's teal retain the original staging concepts. Named light/dark token families are normative; status colors are semantic exceptions, never the sole indicator. Always pair primary with on-primary. Avoid pure black, bright neon and decorative gradients outside reference hero artwork.

## Typography
Newsreader for editorial greeting and prominent recovery headings, DM Sans for interface copy and staff tables; system fallback. Use tabular numbers for metrics, readable line height and explicit labels. No generic AI marketing copy; no fabricated performance numbers. Respect text zoom to 200%.

## Layout
4px base rhythm. Mobile bottom navigation and More; tablet/desktop sidebar and prioritized content. At 320px, stack rather than compress; at 768px, preserve clear touch targets; staff landscape cockpit shows roster, attention queue, intake and quick actions. 44px preferred interactive targets. Support keyboard, screen readers, safe-area insets and reduced motion.

## Elevation & Depth
Tonal surfaces, thin borders and restrained elevation. Reserve depth for overlays and key hero moments, not every card. No excessive glass or neon effects.

## Shapes
8/12/16/24px hierarchy; pill only for status or selection. Icons are consistent outline vectors with text labels where necessary. Chips are optional personal keepsakes and not fellowship-branded certification.

## Components
Primary CTA, outline action, inputs, segmented selection, status badges, progress ring, milestone chip collection, resident list/table, notification inbox, exact-version document assignment, payment review history and private journal. Every interaction must have loading, empty, error, disabled, success and authorization-denied states where applicable. Never show a settled payment based on an OCR receipt. Generic lock-screen notifications only. Public demo uses explicitly fictional data and no private identifiers. Preserve correct action routes; don't invent attendance, sponsor profiles, grants, credential awards or policies.

## Do's and Don'ts
- Do use existing route names, schema fields, approved handbook wording and real empty states.
- Do target WCAG 2.2 AA: normal text 4.5:1, large text 3:1; interactive non-text contrast 3:1. Test focus and screen readers. Token contrast checks are not full WCAG certification.
- Do retain staff and resident permission separation. Never treat theme or role picker as authorization.
- Do label mock data and disabled integrations; no clinical, legal or financial claims from a visual prototype.
- Don't copy public reference PDFs, real photos, generated mentor identities or private credentials into a demo without review.
- Don't make three equal generic dashboard cards the default composition or use auto-generated metrics.
- Don't expose real recovery dates, journals, payment references or grievances in analytics, AI prompts or notifications.
- Don't use external AI calls by default; scripted support remains available.

## Motion
Subtle 120–220ms feedback, restrained transitions, no compulsory animation, no motion-only state cues. Respect prefers-reduced-motion. A spring is optional for visual navigation after testing.

## Integration
Use semantic theme tokens consistently in React, CSS and Stitch exports. Preserve reviewed feature contracts; visual mock state must not be promoted to operational data. The supplied Google DESIGN.md alpha format is the schema basis; official CLI validation remains a release task.
