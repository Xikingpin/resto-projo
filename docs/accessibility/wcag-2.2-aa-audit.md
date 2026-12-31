# Resto Pro — WCAG 2.2 AA Accessibility Audit

**Audit date:** 31 December 2026\
**Audit type:** Exploratory accessibility audit (automated and manual)\
**Application:** Resto Pro Vue frontend, local development environment (`http://localhost:5173`)\
**Status:** Findings recorded; remediation and retesting remain outstanding.

## 1. Executive summary

The reviewed application has several positive accessibility foundations: semantic page headings, labelled native form controls, visible keyboard focus, readable text-based validation messages, named navigation, ARIA live regions for many asynchronous messages, and a keyboard-operable archive confirmation dialog.

The audit found one repeated, confirmed WCAG 2.2 AA failure: normal-sized secondary description text rendered at a contrast ratio of **4.43:1**, below the **4.5:1** minimum required by WCAG 2.2 Success Criterion (SC) 1.4.3. Lighthouse identified the same colour pair on the Manage Staff, Restaurants, Restaurant Details, and Profile pages.

The Sign Up page also lacks a `<main>` landmark in the inspected template and received a Lighthouse score of 98/100. This is recorded as a semantic-navigation improvement rather than automatically labelled a standalone WCAG failure. The login page uses a `<main>` element, while the Sign Up template root is a `<div>`.

The audit does **not** establish full WCAG 2.2 AA conformance. Automated checks cover only a subset of requirements, several Lighthouse manual-review prompts remain unverified, and assistive-technology testing was not performed.

## 2. Scope and page inventory

The review covered the principal frontend routes and their associated shared layout and form components:

| Page / route | Lighthouse Accessibility score | Automated result |
|---|---:|---|
| Dashboard — `/dashboard` | 100/100 | No automated accessibility failures reported |
| Sign In — `/login?loggedOut=1` | 100/100 | No automated accessibility failures reported |
| Sign Up — `/signup` | 98/100 | Main landmark finding |
| Manage Staff — `/restaurants/:id/staff` | 97/100 | Contrast failure |
| Restaurants — `/restaurants` | 96/100 | Contrast failure |
| Restaurant Details — `/restaurants/:id` | 96/100 | Contrast failure |
| Profile — `/profile` | 96/100 | Contrast failure |
| Not Found — `/profiles` (unmatched route) | 100/100 | No automated accessibility failures reported |

The `/profiles` URL is distinct from the valid `/profile` route and was used to exercise the unmatched-route/Not Found view.

The source inventory reviewed included:

- `src/layouts/AppLayout.vue`
- `src/components/Login.vue`
- `src/components/SignUp.vue`
- `src/components/UserProfile.vue`
- `src/views/DashboardView.vue`
- `src/views/RestaurantsView.vue`
- `src/views/RestaurantDetailsView.vue`
- `src/views/RestaurantStaffView.vue`
- `src/views/NotFoundView.vue`
- `src/assets/main.css`

## 3. Method and environment

### Automated checks

- Chrome DevTools Lighthouse **13.0.2**.
- Chromium **148.0.0.0**.
- Accessibility category only, Desktop form factor, Navigation mode.
- Lighthouse reports identify axe-core **4.11.0** as the accessibility rules engine in the run environment.
- Reports were run separately on each route listed above.
- `@axe-core/playwright` and standalone `axe-core` were checked in the project and were not installed. No project dependency was added for this audit.

Lighthouse scores are page-specific snapshots. They are not a whole-application WCAG conformance score and must not be averaged or presented as a certification result.

### Manual checks

Manual browser checks were performed with keyboard navigation and visual inspection, plus source inspection of relevant Vue templates and CSS. The user reported that interactive controls could be reached with Tab and displayed a visible focus indicator; the tab sequence followed the visual layout on the reviewed page. In a normal browser window, focus could move from the last application control into browser chrome; in fullscreen, it wrapped to the first application control. No unexpected application keyboard trap was observed.

The restaurant archive confirmation dialog was inspected. It uses `role="alertdialog"`, `aria-modal="true"`, `aria-labelledby`, and `aria-describedby`. Focus remains within the dialog while it is open, Escape closes it, and focus returns to the **Archive Restaurant** trigger. This containment is intentional modal-dialog behaviour, not an accidental keyboard trap.

Form behaviour was reviewed for Sign In, Sign Up, Create Restaurant, and Add Staff. The Create Restaurant field has a visible label, helper text, `required`, conditional `aria-invalid`, and conditional `aria-describedby` connecting the helper/error text. Its custom error is exposed with `role="alert"`. Sign In and Sign Up use visible labels and alert/status containers. The staff invitation form uses visible labels associated with a native email input and native role `<select>`; its feedback uses `role="alert"` and `role="status"`.

The user reported that the top navigation adapts responsively and that the application is responsive. This is recorded as user-observed evidence, not as a separately measured 320 px, 375 px, or 400% zoom test of every route.

## 4. Findings

### A11Y-01 — Secondary description text falls below minimum contrast

**Status:** Confirmed failure\
**Priority:** High\
**WCAG:** 2.2 SC 1.4.3 — Contrast (Minimum), Level AA\
**Affected pages:** Manage Staff, Restaurants, Restaurant Details, Profile

Lighthouse identified secondary description paragraphs using foreground colour `#64748b` against the page background `#f5f7fa`. The Profile report measured a contrast ratio of **4.43:1** for 16 px normal-weight text; the required minimum is **4.5:1**. Lighthouse separately identified corresponding description elements on Manage Staff (`p.staff-description`), Restaurants (`p.restaurants-description`, plus another paragraph reported by a generic `p` selector), and Restaurant Details (`p.details-description`).

**Recommendation:** Select a sufficiently darker secondary-text design token and use it consistently. Verify the actual foreground/background pair in every component and state, including cards, helper text, status labels, disabled controls, and feedback panels. Do not assume that changing only the page-description selector resolves all occurrences of `#64748b`.

### A11Y-02 — Sign Up page has no main landmark

**Status:** Confirmed structural observation; remediation recommended\
**Priority:** Medium\
**Related WCAG:** SC 1.3.1 — Info and Relationships; SC 2.4.1 — Bypass Blocks (criterion-level impact requires review)

The Sign Up template root is `<div class="signup-container">`, while the Sign In template uses `<main class="login-page">`. The Sign Up Lighthouse report scored 98/100 and identified the missing main landmark.

A main landmark improves navigation for screen-reader users, but the Lighthouse best-practice finding alone does not prove a standalone WCAG failure in every context. Record this as a clear semantic-navigation improvement.

**Recommendation:** Use one `<main>` landmark for the Sign Up page's primary content, preserving the existing heading and form structure. Retest to confirm exactly one main landmark is exposed.

### A11Y-03 — No skip link was observed in the shared authenticated layout

**Status:** Improvement opportunity; criterion-level determination remains open\
**Priority:** Medium\
**WCAG:** SC 2.4.1 — Bypass Blocks, Level A

During keyboard review, the first Tab focus went directly to the first primary-navigation control. A skip-to-main-content link was not observed. The authenticated layout does contain a `<main>` landmark, which is useful to landmark-navigation users; however, a visible-on-focus skip link would provide a direct keyboard bypass of repeated header/navigation content.

**Recommendation:** Consider adding a first-in-DOM skip link targeting the shared main content container (for example, `#main-content`). Ensure it becomes visible on keyboard focus and that its target can receive focus when needed. Verify the complete bypass mechanism before classifying this as a confirmed SC 2.4.1 failure.

### A11Y-04 — Disabled Add Staff action could communicate its state more clearly

**Status:** Usability recommendation from manual review\
**Priority:** Low to medium\
**Related Lighthouse prompt:** Interactive elements indicate their purpose and state (manual/unscored)

The Add member submit button is natively disabled until an email address is entered. Its disabled state is also exposed programmatically by the native `disabled` attribute. The visual distinction was considered insufficiently obvious during the manual review.

**Recommendation:** Review the disabled-state appearance so it is unmistakable without relying on colour alone. Preserve the native disabled semantics and visible text label. Check contrast of both enabled and disabled states.

### A11Y-05 — Dynamic password-match feedback needs assistive-technology verification

**Status:** Not verified; review recommended\
**Priority:** Low to medium\
**Related WCAG:** SC 4.1.3 — Status Messages, Level AA

The Sign Up page displays “Passwords match” or “Passwords do not match” dynamically as the confirmation field changes. The inspected markup did not show a live-region role on these individual feedback paragraphs. The page-level submission errors and success messages do use alert/status containers, but that does not establish that inline password-match changes are announced.

**Recommendation:** Test the password-match feedback with a screen reader. If the update is not announced when appropriate, expose the message through a suitable polite status/live region without causing repetitive announcements while the user types.

## 5. Positive evidence recorded

The following items passed automated checks on the pages where Lighthouse evaluated them, or were reported as successful in manual review. These are positive indicators, not universal guarantees for every state or assistive technology.

- **Form labels:** Lighthouse reported associated labels for Sign In and other tested forms. Source inspection confirmed explicit `label`/`for` and input `id` associations for Create Restaurant and Add Staff fields, including the native role select.
- **Validation feedback:** Empty Create Restaurant submission produced a clear text error. The field is connected to the error through `aria-describedby` while invalid and sets `aria-invalid`. Sign In and Sign Up submission errors are text-based and use alert containers.
- **Dynamic feedback:** Login and registration success messages use status containers. Several page loading, success, and error states use `role="status"` or `role="alert"`.
- **Accessible names and images:** Lighthouse passed applicable button-name, link-name, and image-alt checks on the audited pages.
- **Headings:** Lighthouse passed heading-order checks on the audited pages. Source inspection found page-level headings and nested section headings across the main views.
- **ARIA validity:** Applicable ARIA role and attribute checks passed in the supplied Lighthouse reports.
- **Keyboard access and focus visibility:** The user reported that application controls were keyboard reachable and that focused controls showed a visible highlight. The sequence followed the visual layout in the page tested.
- **Dialog focus management:** The archive confirmation dialog has a programmatic name and description, intentional modal focus containment, Escape handling, and focus restoration to its trigger.
- **Touch targets:** Lighthouse's target-size audit passed on the pages where it was applicable.
- **Zoom metadata:** Lighthouse passed the viewport audit; the page does not disable user scaling through a restrictive viewport setting.
- **Not Found page:** The unmatched `/profiles` route passed the Lighthouse checks, including contrast and main-landmark checks.

## 6. Manual Lighthouse prompts — disposition

Lighthouse lists ten additional manual-review prompts. These are **unscored review items**, not ten failed tests.

| Manual prompt | Audit disposition |
|---|---|
| Interactive controls are keyboard focusable | Manually checked on the reviewed application page; no custom SVG control was identified |
| Interactive elements indicate purpose and state | Native text labels are present; disabled Add member visual treatment needs improvement |
| Logical tab order | Manually checked; sequence reported to follow visual order |
| Visual order follows DOM order | Appeared consistent in the reviewed flow; not exhaustively verified on every route |
| No accidental focus trap | No accidental application trap observed; archive dialog intentionally contains focus |
| Focus directed to new content | Archive dialog focus behaviour and restoration reviewed |
| HTML landmarks | Shared layout contains `main` and named primary `nav`; Sign Up page is missing its own main landmark in its inspected template/report |
| Offscreen content hidden from assistive technology | Not exhaustively verified across all conditional states |
| Custom controls have associated labels | No bespoke interactive control identified; the staff role dropdown is a native labelled `<select>` |
| Custom controls have ARIA roles | No bespoke interactive control identified; native controls rely on their built-in semantics |

## 7. Requested design enhancements (not audit failures)

The following requests came up during the review and should be tracked separately from WCAG defects:

1. **Clearer colour differentiation:** Use a more distinguishable palette for supporting text, statuses, and states. Keep visible text labels alongside colour so information is not communicated by colour alone (SC 1.4.1 — Use of Color).
2. **Dark mode with an Automatic option:** Add Light, Dark, and Automatic preferences. Automatic should follow the operating-system `prefers-color-scheme` setting unless the user explicitly chooses Light or Dark. Validate contrast, focus indicators, error/success/warning states, disabled controls, and form surfaces in both themes.

No dark-mode implementation or dark-theme contrast testing was part of this audit.

## 8. Items not fully verified / audit limitations

- No NVDA, JAWS, VoiceOver, TalkBack, or other screen-reader walkthrough was performed.
- No Playwright axe integration was installed or run; the project check found both `@axe-core/playwright` and standalone `axe-core` absent. Lighthouse used its bundled audit engine.
- Lighthouse's ten manual prompts remain partly unverified as shown above.
- The user reported responsive behaviour, but every route was not independently measured at 320 CSS px, 375 CSS px, 200% zoom, or 400% zoom.
- WCAG SC 1.4.4 Resize Text, SC 1.4.10 Reflow, SC 1.4.12 Text Spacing, and SC 2.4.11 Focus Not Obscured (Minimum) were not exhaustively tested at their required conditions.
- Contrast checks were limited to what Lighthouse detected in each page's initial-load state. Hover, focus, disabled, validation, loading, modal, and other dynamic states need a separate contrast review.
- The audit represents the local development state on 31 December 2026. A commit hash/build identifier was not captured with the Lighthouse reports.
- Lighthouse reported IndexedDB storage warnings on some runs. These were performance-context warnings, not accessibility findings. Browser-extension console errors seen during one run were not attributed to the application.
- Automated Lighthouse scores are not proof of WCAG conformance and do not replace a full expert audit.

## 9. Recommended remediation order

1. **Resolve A11Y-01:** Correct the shared secondary-text contrast token and audit every usage of `#64748b` against its actual background.
2. **Resolve A11Y-02:** Add the Sign Up page's main landmark and retest the route.
3. **Review A11Y-03:** Add and test a skip-to-main-content link in the shared authenticated layout; determine whether the existing bypass mechanisms are sufficient for SC 2.4.1.
4. **Improve A11Y-04:** Strengthen disabled-state visual communication without losing native disabled semantics or sufficient contrast.
5. **Verify A11Y-05:** Test inline password-match messages with a screen reader and add a polite announcement only if needed.
6. **Run follow-up tests:** Repeat Lighthouse on all eight routes; perform fixed-width/zoom checks and a screen-reader walkthrough; inspect error, success, warning, disabled, loading, and modal states.
7. **Track design enhancements separately:** Implement and test the requested colour system and Light/Dark/Automatic theme preference in a dedicated enhancement issue.

## 10. Audit conclusion

The application demonstrates several good accessibility foundations, and the audited pages scored between **96 and 100** in Lighthouse. However, the repeated 4.43:1 secondary-text contrast result is a confirmed WCAG 2.2 AA failure against SC 1.4.3. The Sign Up landmark gap and the remaining manual-review items also warrant attention.

**Conclusion: WCAG 2.2 AA conformance has not been established.** The confirmed contrast finding should be remediated and retested before making any conformance claim. The report records the state observed during this audit and deliberately distinguishes confirmed failures, improvement recommendations, and unverified areas.
