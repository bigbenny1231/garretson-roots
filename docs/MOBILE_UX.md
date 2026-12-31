# Mobile UX & Sims-Style Interaction Guide — Garretson Roots

Researched from *The Sims Mobile*, *The Sims FreePlay*, and *The Sims 4* touch/HUD conventions before redesigning the Kilmartin 1840–41 household chapter for portrait phones (360–430 CSS px wide).

## 1. Camera & Touch Controls (Adopted Convention)
- **Convention chosen:** *The Sims Mobile / The Sims FreePlay* **one-finger pan** primary gesture, paired with **two-finger pinch zoom** and **two-finger twist rotation (orbit)**, plus **double-tap to focus** on the selected person and a **Re-center** button.
- **Why:** In *The Sims FreePlay* and *The Sims Mobile*, one-finger drag pushes the lot smoothly under the player's thumb so scanning between rooms, garden, and yard feels natural and predictable. Earlier builds mapped one-finger drag to 360° orbit, which spun the croft unexpectedly when players tried to pan across the yard.
- **Desktop compatibility:** Left-drag pans, right-drag or Shift+drag orbits, scroll wheel zooms, and click/double-click work identically.
- **Tap reliability:** Increased tap-vs-drag threshold to **16 px** and **380 ms** so thumb taps on small phones never get swallowed as micro-drags. All touch targets are **≥ 44×44 CSS px**.

## 2. Mobile-First Portrait HUD Architecture (360–430 px)
- **Zero-overlap layout rule:** Every HUD region uses normal flex flow inside at most **two** anchored zones — a single top bar + collapsible goals row, and a single unified bottom dock — with `env(safe-area-inset-*)` padding and zero floating sibling bars that can collide.
- **Single Top Bar:** Season + countdown timer + 4 clearly labelled resource pills (`Food`, `Peat`, `Coins`, `Spirits`) with readable icons and tap/long-press tooltips explaining what each resource does.
- **Collapsible Goals Card:** One compact bar directly under the top bar showing goal progress and the `End Season →` button without crowding or overlapping the 3D view.
- **Unified Bottom Dock:**
  - **Selected-Person Strip:** Compact portrait (tap for verified historical records), quick person switch (`Annabella | Dugald`), **Action Queue** (up to 3 tappable icons to cancel), **Re-center**, and **Menu (`☰`)**.
  - **Contextual Action Tray:** Big single-line fallback chore buttons (`≥ 44 px`), no cramped multi-line stat clutter.
- **Menu Drawer (`☰`):** Consolidates secondary controls (Family Tree, GEDCOM import, Cutaway Walls, Time of Day, Sound, Share, Ontario 1850s switch, Replay). The Scotland/Ontario switch is hidden from the main HUD during an active chapter.

## 3. Sims-Style World Interaction & Feedback
- **Period Plumbob:** A gently bobbing, rotating faceted amber-gold diamond above the selected family member + soft glowing ground ring.
- **Interactable Object Highlights:** Subtle warm glow markers on all 7 croft stations (Spinning Wheel, Peat Hearth, Peat Stack, Kailyard, Sheep Brae, Water Burn, Mending Bench) that brighten on tap or hover.
- **Radial Pie Menu:** Tapping an interactable object opens a radial pie menu clamped inside viewport safe bounds, showing icons, 1-line chore names, and simple effect pills.
- **Walk-to Marker & Path:** Grounded pulsing destination ring and beaded path line showing where the selected person is walking.
- **Action Queue & Progress Ring:** Up to 3 queued actions displayed beside the selected person (tap to cancel), and a crisp SVG circular progress ring above a working character's head.
- **Non-Piling Floating Pop-ups & Haptics:** Resource changes float up with staggered offsets so they never stack on top of each other, paired with subtle `navigator.vibrate` pulses where supported.
