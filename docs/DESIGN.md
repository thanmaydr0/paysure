# PayAssured Interface Design System

## 1. Design Direction & Personality

PayAssured is an internal finance and IT operations console built for analysts, IT managers, and administrators who review asset ledgers, software renewals, and budget variance throughout the day.

- **Visual temperament**: Calm, dense, structured, and ledger-like (adjacent to Linear and Stripe Dashboard). Warm off-white paper canvas, crisp white work surfaces, 1px hairline borders instead of heavy elevation, and high-legibility tabular numbers.
- **Anti-patterns**: Never use purple or blue-violet gradients, glassmorphism, oversized rounded cards with soft drop shadows, decorative illustrations, emojis as icons, count-up animations, or marketing hero copy.

---

## 2. Colour Tokens

All colours are defined as CSS custom properties in `frontend/src/styles/tokens.css` and mapped into Tailwind tokens in `frontend/tailwind.config.js`.

| Token | CSS Variable | Hex | Role |
| --- | --- | --- | --- |
| Canvas | `--color-canvas` | `#F6F5F1` | Application background behind panels and sidebar |
| Surface | `--color-surface` | `#FFFFFF` | Panels, tables, inputs, dialogs, dropdowns |
| Subtle surface | `--color-subtle` | `#FBFAF7` | Sticky table headers, zebra/hover states, well fills |
| Hairline border | `--color-border` | `#E4E1D8` | 1px panel, table row, and section dividers |
| Control border | `--color-border-control` | `#948F83` | Active input, checkbox, and switch outlines (meets 3:1 UI contrast) |
| Ink | `--color-ink` | `#1B1B18` | Primary body copy, headings, numeric figures |
| Secondary text | `--color-secondary` | `#5F5C53` | Labels, descriptions, table headers, hints, captions |
| Tertiary chrome | `--color-tertiary` | `#8A867B` | Non-text icons paired with labels, inactive indicators, disabled cues |
| Accent | `--color-accent` | `#0F5C54` | Primary actions, active navigation rule, focus ring |
| Accent hover | `--color-accent-hover` | `#0B4640` | Hover and active press state for primary actions |
| Accent tint | `--color-accent-tint` | `#E4F0EE` | Selected row/option tint, active focus surface |
| OK | `--color-ok` | `#2F6B3F` | Healthy status text & dot (Active, Available, Valid) |
| OK tint | `--color-ok-tint` | `#EAF3EC` | Subtle confirmation surface |
| Warn | `--color-warn` | `#9A6200` | Attention status text & dot (Due soon, Expiring soon, Under Maintenance) |
| Warn tint | `--color-warn-tint` | `#FBF5E8` | Cold-start banner & warning surface |
| Danger | `--color-danger` | `#A32C2C` | Destructive actions, errors, Overdue/Expired statuses |
| Danger hover | `--color-danger-hover` | `#862222` | Hover state for danger buttons |
| Danger tint | `--color-danger-tint` | `#F9EBEB` | Error banner & validation callout surface |
| Info | `--color-info` | `#2D5A7B` | Assigned state, neutral operational notices |
| Info tint | `--color-info-tint` | `#EAF1F6` | Informational callout surface |

### Verified WCAG 2.1 Contrast Ratios

Every foreground/background pair is mathematically verified against WCAG 2.1 relative luminance thresholds (`>= 4.5:1` for normal text AA, `>= 3.0:1` for large text and non-text UI components per SC 1.4.11).

| Foreground / UI Element | Background | Contrast Ratio | WCAG Status |
| --- | --- | --- | --- |
| Ink `#1B1B18` | Canvas `#F6F5F1` | `15.82:1` | Pass AAA (text) |
| Ink `#1B1B18` | Surface `#FFFFFF` | `17.26:1` | Pass AAA (text) |
| Ink `#1B1B18` | Subtle `#FBFAF7` | `16.54:1` | Pass AAA (text) |
| Secondary `#5F5C53` | Canvas `#F6F5F1` | `6.13:1` | Pass AA (text) |
| Secondary `#5F5C53` | Surface `#FFFFFF` | `6.68:1` | Pass AA (text) |
| Secondary `#5F5C53` | Subtle `#FBFAF7` | `6.40:1` | Pass AA (text) |
| Tertiary `#8A867B` | Surface `#FFFFFF` | `3.64:1` | Pass AA UI (non-text icons/boundaries only) |
| Tertiary `#8A867B` | Canvas `#F6F5F1` | `3.33:1` | Pass AA UI (non-text icons/boundaries only) |
| Control border `#948F83` | Surface `#FFFFFF` | `3.22:1` | Pass AA UI (SC 1.4.11 active form borders) |
| Accent `#0F5C54` | Canvas `#F6F5F1` | `7.18:1` | Pass AAA (text) |
| Accent `#0F5C54` | Surface `#FFFFFF` | `7.84:1` | Pass AAA (text) |
| Accent `#0F5C54` | Accent tint `#E4F0EE` | `6.72:1` | Pass AA (text) |
| White `#FFFFFF` | Accent `#0F5C54` | `7.84:1` | Pass AAA (button text) |
| White `#FFFFFF` | Accent hover `#0B4640` | `10.69:1` | Pass AAA (button hover) |
| OK `#2F6B3F` | Surface `#FFFFFF` | `6.37:1` | Pass AA (text) |
| OK `#2F6B3F` | OK tint `#EAF3EC` | `5.62:1` | Pass AA (text) |
| Warn `#9A6200` | Surface `#FFFFFF` | `5.10:1` | Pass AA (text) |
| Warn `#9A6200` | Warn tint `#FBF5E8` | `4.69:1` | Pass AA (text) |
| Danger `#A32C2C` | Surface `#FFFFFF` | `7.11:1` | Pass AAA (text) |
| Danger `#A32C2C` | Danger tint `#F9EBEB` | `6.13:1` | Pass AA (text) |
| White `#FFFFFF` | Danger `#A32C2C` | `7.11:1` | Pass AAA (danger button) |
| Info `#2D5A7B` | Surface `#FFFFFF` | `7.34:1` | Pass AAA (text) |
| Info `#2D5A7B` | Info tint `#EAF1F6` | `6.44:1` | Pass AA (text) |

> **Rule**: `#8A867B` (tertiary) must never be used for standalone readable copy, captions, placeholders, or form hints. All readable subdued text uses `#5F5C53` (`6.13:1+`).

---

## 3. Typography

Fonts are self-hosted via `@fontsource/ibm-plex-sans` (400, 500, 600) and `@fontsource/ibm-plex-mono` (400, 500, 600). External font CDNs are forbidden.

- **UI sans**: `'IBM Plex Sans', ui-sans-serif, system-ui, sans-serif`
- **Monospace**: `'IBM Plex Mono', ui-monospace, SFMono-Regular, monospace`
- **Tabular figures**: Apply `font-variant-numeric: tabular-nums` on every monetary amount, percentage, count, date/day indicator, and table numeric column.

| Role | Size / Line-Height | Weight | Tracking | Font |
| --- | --- | --- | --- | --- |
| KPI figure | `28px / 32px` | `600` | `-0.02em` | Mono / Sans tabular |
| Page title (`h1`) | `20px / 28px` | `600` | `-0.015em` | IBM Plex Sans |
| Panel title (`h2`) | `15px / 22px` | `600` | `-0.01em` | IBM Plex Sans |
| Base body | `14px / 20px` | `400` | `0` | IBM Plex Sans |
| Table cell / dense UI | `13px / 18px` | `400` | `0` | IBM Plex Sans (`IBM Plex Mono` for codes/money) |
| Caption / label / column head | `12px / 16px` | `500` | `0` | IBM Plex Sans |

---

## 4. Shape, Spacing, Borders & Focus

- **Spacing grid**: Multiples of `4px` (`4, 8, 12, 16, 20, 24, 32, 40, 48`).
- **Border radius**:
  - `4px`: buttons, inputs, textareas, selects, checkboxes, badges, pagination buttons.
  - `6px`: panels, dialogs, dropdown menus, popovers, toasts, banners.
  - `0px`: tables, table headers, table rows, table cells.
- **Elevation**: Use `1px solid #E4E1D8` hairline borders for layout separation. Drop shadows are permitted **only** on floating layers (dialogs, menus, popovers, tooltips, toasts, mobile drawer): `0 8px 24px -4px rgba(27, 27, 24, 0.10), 0 2px 6px -1px rgba(27, 27, 24, 0.05)`.
- **Focus ring**: Every interactive element displays `outline: 2px solid #0F5C54; outline-offset: 2px;` on `:focus-visible`. Never suppress focus outlines.

---

## 5. Layout Architecture

- **Desktop shell (`>= 1024px`)**: Fixed `232px` left sidebar (`#FBFAF7` with `1px` right border `#E4E1D8`) and fluid main workspace (`#F6F5F1` canvas).
- **Compact shell (`< 1024px`)**: `56px` sticky top bar with menu button opening a left slide-over Radix Dialog drawer (`260px` wide) with Escape and backdrop dismissal.
- **Navigation links**: Text labels paired with `16px` `lucide-react` icons at `strokeWidth={1.5}`. Active route uses `#0F5C54` text/icon + a `2px` left vertical bar (`#0F5C54`). No filled background pills.
- **Main content container**: `max-width: 1360px`, centered within the workspace pane, padding `24px 32px` on desktop, `20px 24px` on tablet, `16px` on mobile.
- **PageHeader**: Left-aligned `h1` (`20px`, weight `600`) with optional single-line description in `#5F5C53`; primary action aligned right on desktop and wrapping cleanly on mobile.

---

## 6. Component Specifications

Radix UI provides accessible behaviour, keyboard navigation, and portal/focus management only; all visual styling is custom.

1. **Button & IconButton**: Variants `primary` (deep teal `#0F5C54`), `secondary` (white surface + border), `ghost` (transparent, `#FBFAF7` hover), `danger` (`#A32C2C`). Sizes `sm` (`28px`), `md` (`34px`), `lg` (`40px`). Loading state renders an inline spinner while preserving button width via invisible label sizing so triggers do not shift.
2. **Input, Textarea, Select, DatePicker, CurrencyInput**: Consistent `34px` height (`md`), `4px` radius, `#FFFFFF` fill, `1px solid #948F83` border, `#0F5C54` focus border/ring. `DatePicker` uses a styled native `<input type="date">`. `CurrencyInput` displays a `₹` prefix, formats integer part with `en-IN` grouping while typing, and emits a clean decimal string (e.g. `"120000.00"` or `"120000.5"`).
3. **Combobox**: Built on Radix Popover + keyboard-navigable listbox (`ArrowUp`/`ArrowDown`/`Enter`/`Escape`), inline search input, checkmark on active item, clear button when optional. Used for employee and provider pickers.
4. **Checkbox & Switch**: Built on Radix Checkbox / Switch with `4px` square checkbox (`16px`), compact pill switch (`32px x 18px`), crisp focus ring, and inline label wiring.
5. **FormField**: Renders `<label>`, optional required indicator, control slot, optional hint, and validation error message wired via `aria-describedby` and `aria-invalid`.
6. **Badge & StatusDot**: Status indicators use a `6px` semantic dot + plain label text on a clean surface or subtle tinted frame. Avoid saturated rainbow pills.
7. **DataTable**:
   - `40px` row height, sticky `#FBFAF7` header (`36px` height), `1px` `#E4E1D8` row rules.
   - Sortable column headers include `aria-sort` (`ascending` / `descending` / `none`) and sort direction icons.
   - Alignment: text left-aligned, numbers/currency/dates right-aligned in `IBM Plex Mono` with `tabular-nums`.
   - Horizontal scroll with the first column sticky-pinned on mid-width overflow; `< 640px` supports stacked record cards (bold primary field, up to 3 secondary fields below, status aligned right).
   - Built-in skeleton loading rows and pagination footer (`"Showing 1–25 of 143"` + page-size selector).
8. **Toolbar / FilterBar**: Debounced (`300ms`) search input, filter selects, `"Clear filters"` button rendered **only** when at least one filter or search term is active. Filter state syncs to URL query parameters (`useSearchParams`) so refresh and back/forward preserve state.
9. **EmptyState & ErrorState**: `EmptyState` shows a quiet `20px` outlined icon, specific sentence, and at most one primary action. `ErrorState` explains what failed, what to try next, and provides a `Retry` button.
10. **ConfirmDialog & Toast**: `ConfirmDialog` wraps Radix AlertDialog (`120ms` opacity/scale entrance). `Toast` wraps Radix Toast anchored bottom-right, `4000ms` auto-dismiss, `role="status"` (`aria-live="polite"`), supporting `success` and `error` tones.
11. **Tabs, Panel, KeyValue, Skeleton, Spinner, Pagination**:
    - `Tabs`: hairline bottom border with `2px` `#0F5C54` active bottom rule.
    - `Panel`: `#FFFFFF` surface, `1px solid #E4E1D8`, `6px` radius, hairline header with title and optional right action slot.
    - `KeyValue`: `<dl>` definition list with `13px` secondary keys and crisp ink/mono values for detail screens.

---

## 7. Voice, Copy & Formatting

- **Tone**: Direct, factual, unhurried.
  - Good: `"No assets match these filters."`, `"Asset AST-0042 assigned to Priya Nair."`, `"Enter a valid email address."`
  - Forbidden: `"Oops!"`, `"Awesome!"`, exclamation marks, emojis, `"Welcome back!"`, lorem ipsum.
- **Currency (INR)**: Always `Intl.NumberFormat('en-IN')` with `₹` prefix and two decimals (`₹2,64,000.00`). Compact shorthand (`₹2.64 L`) is permitted only in tight chart/KPI contexts and must always expose the exact INR amount in a `Tooltip` (`title` + Radix Tooltip).
- **Dates**: Display as `15 Jan 2027` (`dd MMM yyyy` in `Asia/Kolkata`); relative intervals as `"in 9 days"`, `"due today"`, or `"3 days overdue"`.

---

## 8. Motion

- Transitions are limited to `120ms ease-out` opacity and subtle transform (`translateY` / `scale`) on floating menus, popovers, drawers, and dialogs.
- Always honour `@media (prefers-reduced-motion: reduce)` by disabling keyframe animations and transitions.
- Never animate numbers, charts on loop, gradients, or bounce elements.

---

## 9. Charts (Recharts Standard)

- **Muted categorical palette**:
  - Teal `#0F5C54`
  - Slate `#2D5A7B`
  - Ochre `#9A6200`
  - Brick `#A32C2C`
  - Sage `#4D7C5B`
  - Sand `#8A795D`
- **Styling rules**: Thin `#E4E1D8` axis lines (or hidden axis line with clean ticks in `#5F5C53` `12px`), dashed `#E4E1D8` hairline gridlines (`strokeDasharray="3 3"`), no outer chart border, direct value labels where space permits, and custom tooltips styled identically to `Panel` (`#FFFFFF`, `1px solid #E4E1D8`, `6px` radius, `12px` mono values). Never use default Recharts rainbow colours.

---

## 10. Responsive Breakpoints

| Breakpoint | Width | Behaviour |
| --- | --- | --- |
| Mobile | `360px–639px` | Top bar + slide-over drawer; stacked record cards for list tables; single-column forms & stacked PageHeader actions |
| Large mobile / Small tablet | `640px–1023px` | Top bar + slide-over drawer; horizontal-scroll tables with pinned primary column |
| Small desktop | `1024px–1279px` | Fixed `232px` sidebar; full tabular layout; 2-column detail/chart grids |
| Wide desktop | `>= 1280px` (tested at `1440px`) | Fixed `232px` sidebar; content capped at `1360px`; optimal column density |
