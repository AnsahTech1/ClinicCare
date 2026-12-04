---
name: "Clinic Care — Santé Plus Polyclinic"
description: "Clean, airy, high-contrast medical dashboard and patient mobile book design system for Clinic Care (Santé Plus Polyclinic)."
---

## Overview

Clinic Care (Santé Plus Polyclinic) is an integrated Hospital Management System serving both clinical admission/ward staff on desktop and patients/visitors on mobile. The design system balances high-density clinical precision with calm, approachable clarity: crisp pure-white cards float over a soft ice-blue canvas (`#F0F5FF`), anchored by an electric brand blue (`#1668DC`) and disciplined semantic status hues for progression, emergency locks, wellness, and clearance.

## Colors

The palette pairs high-contrast navy typography (`#0B1B36`) and pure-white surfaces (`#FFFFFF`) on an ice-blue canvas (`#F0F5FF`) with unmistakable semantic accents:

- **Brand Blue (`#1668DC` / Hover `#1D74F5`):** Primary navigation sidebar, active tabs, and primary action buttons.
- **Flow Amber (`#F59E0B` / Bright `#FFA914`):** Stepper badges (`1 → 2 → 3 → 4`), workflow progression buttons, and pending/cleaning states.
- **Alert Coral Red (`#FF4D4F` / Soft `#FFF1F0`):** Emergency alerts, pediatric guardian-lock warnings, and billing-gated discharge blocks.
- **Wellness Aqua Cyan (`#00B8D9` / Soft `#E6FAFD`):** Digital Hospital Book highlights, ward/bed tags, and Visitor Room-Finder accents.
- **Cleared Emerald Green (`#16A34A` / Soft `#ECFDF3`):** Available beds, verified documents, paid billing clearance, and online sync status.

```yaml
colors:
  brand-blue: "#1668DC"
  brand-blue-hover: "#1D74F5"
  brand-blue-soft: "#EBF3FF"
  flow-amber: "#F59E0B"
  flow-amber-bright: "#FFA914"
  flow-amber-soft: "#FFFBEB"
  flow-amber-text: "#92400E"
  alert-red: "#FF4D4F"
  alert-red-soft: "#FFF1F0"
  alert-red-text: "#B91C1C"
  aqua-cyan: "#00B8D9"
  aqua-cyan-soft: "#E6FAFD"
  aqua-cyan-text: "#00687B"
  emerald-green: "#16A34A"
  emerald-green-soft: "#ECFDF3"
  emerald-green-text: "#15803D"
  light:
    primary: "#1668DC"
    on-primary: "#FFFFFF"
    primary-container: "#EBF3FF"
    on-primary-container: "#0B1B36"
    secondary: "#00687B"
    on-secondary: "#FFFFFF"
    secondary-container: "#E6FAFD"
    on-secondary-container: "#004E5D"
    tertiary: "#92400E"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#FFFBEB"
    on-tertiary-container: "#78350F"
    error: "#D92D20"
    on-error: "#FFFFFF"
    error-container: "#FFF1F0"
    on-error-container: "#991B1B"
    background: "#F0F5FF"
    on-background: "#0B1B36"
    surface: "#FFFFFF"
    surface-dim: "#E2ECFF"
    surface-bright: "#FFFFFF"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F5F8FF"
    surface-container: "#EBF1FF"
    surface-container-high: "#E1EAFF"
    surface-container-highest: "#D6E4FF"
    on-surface: "#0B1B36"
    on-surface-variant: "#526484"
    outline: "#8FA3C7"
    outline-variant: "#D6E4FF"
  dark:
    primary: "#4D94FF"
    on-primary: "#001A43"
    primary-container: "#0F2952"
    on-primary-container: "#D8E2FF"
    secondary: "#48D7F9"
    on-secondary: "#003641"
    secondary-container: "#08303B"
    on-secondary-container: "#AFECFF"
    tertiary: "#FFB95F"
    on-tertiary: "#472A00"
    tertiary-container: "#3B2404"
    on-tertiary-container: "#FFDDB8"
    error: "#FF897D"
    on-error: "#690005"
    error-container: "#4D1114"
    on-error-container: "#FFDAD6"
    background: "#0B1324"
    on-background: "#E6EEFF"
    surface: "#121C33"
    surface-dim: "#0B1324"
    surface-bright: "#1D2B4A"
    surface-container-lowest: "#080E1C"
    surface-container-low: "#16223D"
    surface-container: "#1B2947"
    surface-container-high: "#223254"
    surface-container-highest: "#2B3D63"
    on-surface: "#E6EEFF"
    on-surface-variant: "#9FB3D9"
    outline: "#4A5E85"
    outline-variant: "#263659"
```

## Typography

Clean geometric sans-serif typography pairs **Plus Jakarta Sans** for headings, metrics, and navigation with **Inter** for dense clinical tables, forms, and body copy, and **Fira Code** for MRN barcodes, timestamps, and dosage calculations.

```yaml
typography:
  display-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 44px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 32px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.15px
  title-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  title-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  title-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0.1px
  label-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.2px
  label-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.3px
  mono-md:
    fontFamily: "Fira Code"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "Fira Code"
    fontSize: 11px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

Desktop clinical workspaces use a fixed 220px electric-blue left sidebar, a 64px top utility header, and a 12-column fluid main grid on a 4px/8px spacing rhythm. Mobile screens use a single-column card layout with 16px horizontal padding and a fixed 68px bottom tab navigation bar.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 32px
  page-margin: 24px
```

## Elevation & Depth

Cards float cleanly above the `#F0F5FF` canvas using crisp `1px` `#D6E4FF` borders paired with subtle blue-tinted drop shadows (`0 4px 16px -2px rgba(22, 104, 220, 0.06)`). Interactive drawers, modals, and the Mobile Digital Medical ID card step up in elevation without heavy dark shadows.

## Shapes

Generous, friendly geometric rounding (`12px` to `16px`) keeps clinical workflows approachable while maintaining crisp structure. Pill badges (`9999px`) distinguish status indicators, allergies, and ward locks.

```yaml
rounded:
  sm: 6px
  DEFAULT: 10px
  md: 12px
  lg: 16px
  xl: 20px
  full: 9999px
```

## Motion & Micro-interaction

Interactions are crisp and immediate. Button presses, toggle switches, and tab selections transition within `120ms` using `ease-out`; drawers and modals enter smoothly over `220ms` with deceleration. No decorative looping animations.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

Clinical, calm, and unambiguous. Use title case for navigation and card headers, sentence case for helper text and alerts, and verb-first labels for actions (`Finalize Admission & Lock Bed`, `Print Thermal MRN Wristband`, `Complete Discharge & Print A4 Summary`). All clinical identifiers, vitals, and timestamps use tabular monospace numerals (`tabular-nums`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Alert** → `@components/alert.html` — `alert-info`
- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
