# FINLAMMA ADMIN DASHBOARD
## MASTER UI/UX DESIGN SYSTEM & IMPLEMENTATION INSTRUCTIONS

### 1. PROJECT OVERVIEW

You are working on the FINLAMMA Admin Dashboard, a web-based content management and administrative platform for FINLAMMA, an Indian financial education and financial life-skills platform.

The frontend is being developed using Next.js.

Your responsibility is to implement a premium, professional, modern and consistent admin dashboard UI.

The uploaded reference screenshots represent the approved visual direction. Treat them as the primary design reference.

IMPORTANT:
- Do not independently invent a new design language.
- Do not change the existing application functionality.
- Do not modify API integrations, database schemas, business logic or existing permissions.
- Preserve existing routes, navigation and functional workflows.
- Focus on improving the frontend UI, component architecture, styling and user experience.
- Implement both Light Mode and Dark Mode throughout the entire website.

The final product should feel like a professional SaaS administration platform with the visual quality of modern fintech products.

---

### 2. DESIGN PHILOSOPHY

The overall design should follow these principles:

1. Minimal and professional.
2. Premium fintech/edtech appearance.
3. Purple should remain the primary brand colour.
4. Clean layouts with efficient use of screen space.
5. Consistent component sizing and alignment.
6. Clear visual hierarchy.
7. Minimal unnecessary borders, shadows and decorative elements.
8. Functional UI over decorative UI.
9. Consistent experience across all admin modules.
10. Fully functional Light and Dark themes.

Avoid:
- Excessive rounded containers.
- Unnecessary outer borders.
- Excessive padding and margins.
- Large empty spaces.
- Excessive gradients.
- Too many colours.
- Oversized headings.
- Childish or cartoonish dashboard elements.
- Unnecessary illustrations or mascot images.

The admin interface should look mature and enterprise-ready.

---

### 3. COLOUR SYSTEM

Create a centralised theme system using CSS variables.

Never hardcode different colours independently inside individual components.

#### DARK MODE

Primary background: #0B0719
Secondary background: #110B25
Sidebar background: #100A22
Card background: #17102D
Elevated surface: #1E153B
Primary purple: #7C3AED
Secondary purple: #9333EA
Active purple: #8B35F5
Purple highlight: #A78BFA
Primary text: #F8F7FF
Secondary text: #B9B2CE
Muted text: #89819F
Border: #30234B
Success: #22C55E
Warning: #FBBF24
Error: #EF4444
Information: #38BDF8

#### LIGHT MODE

Primary background: #FFFFFF
Secondary background: #F8F7FC
Sidebar background: #FFFFFF
Card background: #FFFFFF
Elevated surface: #F7F4FF
Primary purple: #7C3AED
Secondary purple: #9333EA
Active purple: #7C3AED
Purple highlight: #A78BFA
Primary text: #171329
Secondary text: #514A65
Muted text: #817A91
Border: #E9E4F2
Success: #16A34A
Warning: #D97706
Error: #DC2626
Information: #0284C7

#### Theme implementation

Use semantic CSS variables such as:

--background
--foreground
--surface
--surface-secondary
--surface-elevated
--primary
--primary-hover
--primary-foreground
--secondary-text
--muted
--border
--input-background
--focus-ring
--success
--warning
--danger
--info

Switch themes through a central theme provider.

Use next-themes or an equivalent reliable theme-management solution.

Requirements:
- Support system preference detection.
- Persist the user's selected theme.
- Prevent theme flashing during page load.
- Support theme switching without refreshing the page.
- Apply theme colours consistently to every component.
- Use CSS variables rather than duplicating component styles.

---

### 4. GLOBAL WEBSITE LAYOUT

The dashboard must consist of three primary sections:

A. Left sidebar
B. Top header
C. Main content area

#### A. LEFT SIDEBAR

Recommended desktop width: 225px.

The sidebar must remain fixed or sticky while the main content scrolls.

Design:

- FINLAMMA logo at the top.
- FINLAMMA Admin Dashboard subtitle.
- No mascot image or decorative character image.
- Navigation divided into logical groups.
- Compact vertical spacing.
- Simple outline icons.
- Purple active navigation background.
- Consistent icon alignment.

Navigation groups:

CONTENT
- Worlds
- Lessons
- Questions
- Mentors
- Avatars
- News Desk

PEOPLE & OPERATIONS
- Consent
- Doubt Zone
- Staff
- Roles
- Activity Log

Sidebar behaviour:

- Active navigation item must have a purple background.
- Active icon and text must be clearly visible.
- Hover state should have a subtle background transition.
- Inactive items should use secondary text colours.
- Group headings should use smaller uppercase typography.
- Navigation icons must have consistent dimensions.
- Support expandable and collapsible navigation groups.
- Support a collapsed sidebar for smaller screens.
- Display tooltips when the sidebar is collapsed.

Do not use individual cards around navigation items.

#### B. TOP HEADER

Recommended height: 52–58px.

The header should remain fixed or sticky at the top.

Left side:
- Current page title.
- Small purple vertical accent before the title.

Right side:
- Light/Dark theme toggle.
- Notification icon.
- Admin username.
- Admin role.
- Profile avatar.
- Account dropdown.

Theme toggle:

Use a compact two-state toggle with:
- Sun icon for Light Mode.
- Moon icon for Dark Mode.

The selected theme should have a purple background.

The theme toggle must:
- Work instantly.
- Persist the selected theme.
- Have accessible labels.
- Be available on all admin pages.

The header should have a subtle bottom divider, not a large outer border.

#### C. MAIN CONTENT AREA

The main content should use the available horizontal screen space efficiently.

Recommended desktop padding:
- Horizontal: 20–24px.
- Vertical: 16–20px.

Avoid unnecessarily large page margins.

Do not wrap the entire page inside one large bordered container.

The page should feel open, clean and spacious without wasting screen space.

---

### 5. PAGE HEADER DESIGN

Every admin module should follow a consistent page-header structure.

Example:

Breadcrumb:
Admin > Lessons

Page title:
Lessons

Description:
Video, story, quiz and Doubt Zone steps for every world's learning path.

Primary action:
+ New Lesson

Design rules:

- Breadcrumb should be small and muted.
- Page title should be prominent.
- Description should use secondary text colour.
- Primary action should be aligned to the right.
- Use an appropriate module icon.
- Do not place the breadcrumb and page heading inside an unnecessary bordered card.
- Avoid excessive vertical spacing.
- Use the approved purple mountain-and-castle artwork only where appropriate as a subtle page-header background.
- Ensure the background artwork never reduces text readability.

---

### 6. TYPOGRAPHY SYSTEM

Use a modern, professional sans-serif font.

Preferred fonts:
- Inter
- Geist
- Manrope

Use one primary font consistently throughout the website.

Typography hierarchy:

Page title: 24–28px, semibold/bold.
Section heading: 17–19px, semibold.
Card title: 14–16px, semibold.
Body text: 13–14px, regular.
Labels: 12–13px, medium.
Breadcrumb: 12px.
Helper text: 12px.
Table header: 12px, semibold.
Table content: 13–14px.

Rules:

- Maintain consistent line heights.
- Avoid oversized typography.
- Do not use excessive font weights.
- Ensure sufficient contrast in both themes.
- Avoid using pure grey text that becomes difficult to read.

---

### 7. BUTTON DESIGN SYSTEM

Create reusable button components.

All buttons must have consistent heights, typography, padding and interaction states.

#### Primary button

Used for:
- New Lesson
- Create
- Save
- Publish
- Submit

Appearance:
- Purple background.
- White text.
- Medium font weight.
- Subtle rounded corners.
- Small hover transition.

Recommended:
Height: 38–40px.
Horizontal padding: 14–18px.
Border radius: 8px.
Font size: 13–14px.

#### Secondary button

Used for:
- Cancel
- Back
- Close
- Secondary actions

Appearance:
- Transparent or surface background.
- Subtle border.
- Primary text colour.

#### Outline button

Used for:
- Filters
- Export
- Additional actions.

Appearance:
- Transparent background.
- Light border.
- Purple hover state.

#### Destructive button

Used for:
- Delete
- Remove
- Revoke

Appearance:
- Red icon/text.
- Subtle red background on hover.
- Confirmation required before destructive actions.

#### Icon button

Used for:
- View
- Edit
- Delete
- Notifications
- Settings
- More options

Rules:
- Consistent square dimensions.
- 16–18px icons.
- Subtle hover background.
- Tooltip on hover.
- Accessible button labels.

Every button must have:
- Default state.
- Hover state.
- Active state.
- Focus state.
- Disabled state.
- Loading state where applicable.

---

### 8. TEXTBOX AND INPUT DESIGN

Create a reusable input component.

Applies to:
- Text input
- Number input
- Email input
- Password input
- Search input
- URL input

Recommended dimensions:
Height: 38–40px.
Border radius: 8px.
Font size: 13–14px.

Appearance:

Light mode:
- White background.
- Light lavender/grey border.
- Dark text.

Dark mode:
- Dark elevated background.
- Subtle violet border.
- White text.

Input states:
- Default.
- Hover.
- Focus.
- Error.
- Disabled.
- Read-only.

Focus state:
- Purple border.
- Subtle purple focus ring.
- No excessive glowing effects.

Additional requirements:
- Clear placeholders.
- Consistent internal padding.
- Proper labels above fields.
- Validation messages below inputs.
- Required-field indicators.
- Password visibility toggle where applicable.

Never use placeholder text as a replacement for a proper field label.

---

### 9. LABELS AND FORM TYPOGRAPHY

Labels should always be visually associated with their inputs.

Design:
- Font size: 12–13px.
- Font weight: 500.
- Consistent spacing below labels.
- High readability.

Helper text:
- Smaller typography.
- Muted colour.
- Display below the relevant field.

Error messages:
- Red text.
- Small error icon when appropriate.
- Clear and understandable wording.

Success messages:
- Green text or subtle success indicators.

Do not use unnecessary uppercase labels everywhere.

---

### 10. DROPDOWN AND SELECT DESIGN

Dropdowns are important throughout the admin panel.

Examples:
- Select World.
- Select Status.
- Select Lesson Type.
- Select Mentor.
- Select Avatar.

Design rules:

- Height: 38–40px.
- Consistent typography with input fields.
- White background in light mode.
- Dark surface in dark mode.
- Small chevron icon.
- Purple focus state.
- Consistent internal padding.

IMPORTANT:

Do not put every dropdown inside an additional bordered container.

The dropdown itself should have its own subtle border. The surrounding filter section should remain visually open.

Dropdown menu:
- Floating surface.
- Subtle shadow.
- Rounded corners.
- Proper option spacing.
- Hover highlight.
- Selected option indicator.
- Scroll support for long lists.

Support:
- Searchable dropdowns.
- Multi-select.
- Clear selection.
- Disabled options.
- Empty state.

Use a consistent dropdown library or custom accessible implementation.

---

### 11. LINKS

All links should follow a consistent interaction pattern.

Default:
- Secondary or primary text colour depending on context.

Hover:
- Purple colour.
- Optional subtle underline.

Active:
- Clearly distinguishable.

External links:
- Display an external-link icon where useful.

Avoid:
- Bright blue links that conflict with the brand.
- Unnecessary underlines on every navigation item.
- Inconsistent link colours.

---

### 12. CARDS AND STATISTICS

Dashboard cards should be compact and informative.

Example statistics:
- Total Lessons.
- Published.
- Drafts.
- Worlds.

Recommended height: 72–90px.

Design:
- Consistent padding.
- Small icon container.
- Clear metric.
- Short label.
- Subtle border.
- Minimal shadow.

Use purple as the primary accent.

Use green, yellow and blue only for meaningful metric distinctions.

Avoid excessive gradients and oversized cards.

All cards must adapt to both themes.

---

### 13. TABLE DESIGN SYSTEM

Tables are one of the most important elements of the admin dashboard.

They should be compact, readable and professional.

Table structure:

- Header row.
- Data rows.
- Optional sorting.
- Optional pagination.
- Row actions.

Recommended dimensions:

Header height: 38–42px.
Data row height: 44–52px.
Cell horizontal padding: 12–16px.

Table header:
- Small uppercase or title-case labels.
- Medium/semi-bold font.
- Subtle background.
- Clear text contrast.

Table rows:
- Consistent height.
- Thin bottom divider.
- No unnecessary heavy borders.
- Subtle hover background.

Table functionality:
- Sorting.
- Pagination.
- Search.
- Filtering.
- Row selection where required.
- Empty state.
- Loading skeleton.
- Error state.

Actions:
- View.
- Edit.
- Delete.

Keep action icons aligned horizontally.

Do not use excessive colour in every cell.

For responsive layouts, use horizontal scrolling or an appropriate alternative layout without breaking data readability.

---

### 14. STATUS BADGES

Create a reusable status badge component.

Examples:
- Published.
- Draft.
- Pending.
- Approved.
- Rejected.
- Active.
- Inactive.

Design:
- Small pill-shaped badge.
- Compact padding.
- Small font size.
- Subtle background.
- High text contrast.

Suggested semantic colours:

Published: Green.
Draft: Grey.
Pending: Amber.
Approved: Green.
Rejected: Red.
Inactive: Grey.

Ensure the same semantic colours work in both themes.

---

### 15. IMAGES AND MEDIA

All images should be handled consistently.

For:
- Lesson thumbnails.
- Avatar images.
- News images.
- Video previews.
- Profile pictures.

Requirements:

- Use Next.js Image component wherever appropriate.
- Specify dimensions or aspect ratio.
- Prevent layout shifts.
- Use object-fit: cover for thumbnails.
- Use object-fit: contain for logos and icons.
- Maintain consistent corner radius.
- Provide fallback images.
- Optimise image loading.
- Use lazy loading for below-the-fold images.

Lesson thumbnail:
- Recommended ratio: 16:9.
- Consistent dimensions.
- Rounded corners.
- Optional play icon overlay for videos.

Profile image:
- Circular.
- Consistent dimensions.
- Fallback initials avatar.

Do not stretch images.

Do not introduce mascot illustrations into the admin sidebar.

---

### 16. MODALS AND DIALOGUES

Use consistent modal designs across the website.

Examples:
- Create Lesson.
- Edit Lesson.
- Delete Confirmation.
- Publish Confirmation.
- Add Mentor.

Modal design:
- White surface in light mode.
- Dark elevated surface in dark mode.
- Consistent padding.
- Rounded corners.
- Clear title.
- Optional description.
- Proper footer actions.

Modal requirements:
- Background overlay.
- Close button.
- Escape-key support.
- Appropriate focus management.
- Prevent accidental dismissal during critical operations.
- Responsive width.

Destructive confirmation dialogs should clearly explain the action.

---

### 17. TOOLTIPS AND POPOVERS

Use tooltips for icon-only buttons.

Examples:
- Edit.
- Delete.
- View.
- Notifications.
- Theme toggle.

Design:
- Small floating container.
- Dark or contrasting surface.
- Compact typography.
- Subtle shadow.
- Consistent positioning.

Popover menus should use the same surface and border tokens as dropdown menus.

---

### 18. NOTIFICATIONS AND TOASTS

Create a consistent notification system.

Types:
- Success.
- Error.
- Warning.
- Information.

Each notification should include:
- Appropriate icon.
- Short title.
- Clear message.
- Optional dismiss action.

Keep notifications compact.

Use consistent colours across both themes.

---

### 19. ICON SYSTEM

Use Lucide React icons throughout the dashboard.

Package:
lucide-react

Rules:
- Consistent icon sizes.
- Prefer 16–18px for buttons and form controls.
- Prefer 18–20px for sidebar navigation.
- Use outline icons.
- Keep stroke widths consistent.
- Use brand purple for selected navigation.
- Avoid mixing unrelated icon styles.

Do not use emojis as replacements for interface icons.

---

### 20. SPACING AND LAYOUT SYSTEM

Use a consistent spacing scale based on 4px.

4px: Minimal spacing.
8px: Small spacing.
12px: Compact spacing.
16px: Standard spacing.
20px: Section spacing.
24px: Large spacing.
32px: Major section spacing.

IMPORTANT:

Avoid unnecessary padding and margins.

Do not create large empty spaces between:
- Breadcrumb and page title.
- Page title and statistics.
- Statistics and filters.
- Filters and table.
- Table heading and table.

Maintain clear separation without adding unnecessary containers.

Use consistent alignment across every page.

---

### 21. RESPONSIVE DESIGN

The dashboard must work on:

- Large desktop.
- Standard desktop.
- Laptop.
- Tablet.
- Mobile.

Desktop:
- Full sidebar.
- Full table layout.
- Horizontal statistics cards.

Tablet:
- Collapsible sidebar.
- Responsive cards.
- Adaptive table width.

Mobile:
- Sidebar becomes a drawer.
- Compact header.
- Responsive statistics cards.
- Forms stack vertically.
- Tables support horizontal scrolling.
- Buttons remain touch-friendly.

Do not simply scale down the desktop interface.

Adapt the layout appropriately.

---

### 22. LIGHT AND DARK MODE CONSISTENCY

Both themes must have identical:

- Layout.
- Component dimensions.
- Typography.
- Spacing.
- Navigation hierarchy.
- Information structure.
- Functionality.

Only the visual colour treatment should change.

Dark mode should not simply be a black version of light mode.

It should use layered deep-purple surfaces and subtle violet separation.

Light mode should use white and soft lavender surfaces with clean purple accents.

Ensure:
- All dropdown menus change theme.
- All modals change theme.
- Tables change theme.
- Inputs change theme.
- Tooltips change theme.
- Notifications change theme.
- Charts and graphs change theme.
- Scrollbars remain appropriate.
- No component is left with hardcoded colours from the opposite theme.

---

### 23. NEXT.JS TECHNICAL IMPLEMENTATION

Use the existing Next.js architecture.

Recommended technologies:

- Next.js App Router, if already used.
- TypeScript.
- Tailwind CSS.
- CSS variables for themes.
- next-themes for theme management.
- lucide-react for icons.
- Reusable React components.
- React Hook Form for complex forms, if appropriate.
- Zod for validation, if already part of the project.
- Existing table or dropdown libraries where suitable.

Suggested component structure:

components/
  layout/
    Sidebar.tsx
    Header.tsx
    DashboardLayout.tsx
    ThemeToggle.tsx

  ui/
    Button.tsx
    Input.tsx
    Textarea.tsx
    Select.tsx
    Dropdown.tsx
    Badge.tsx
    Card.tsx
    Modal.tsx
    Tooltip.tsx
    Table.tsx
    SearchInput.tsx
    Checkbox.tsx
    RadioGroup.tsx
    Switch.tsx
    Pagination.tsx
    Tabs.tsx
    Skeleton.tsx

  dashboard/
    PageHeader.tsx
    StatCard.tsx
    FilterBar.tsx
    DataTable.tsx

  providers/
    ThemeProvider.tsx

styles/
  globals.css
  themes.css

This is a suggested structure. Follow the existing project structure if it already has an established component architecture.

Create reusable components rather than repeating the same styling on every page.

Use server components by default where possible.

Use client components only when browser interaction or state management is necessary.

Avoid unnecessary client-side rendering.

---

### 24. ACCESSIBILITY

Follow accessible UI practices.

Requirements:
- Semantic HTML.
- Keyboard navigation.
- Visible focus indicators.
- Proper input labels.
- Accessible dropdowns.
- Accessible modal focus management.
- ARIA labels for icon-only buttons.
- Sufficient colour contrast.
- Do not rely only on colour to communicate status.

---

### 25. PERFORMANCE

Maintain a fast and responsive admin experience.

Requirements:
- Avoid unnecessary re-renders.
- Optimise images.
- Avoid oversized component bundles.
- Lazy-load heavy components where appropriate.
- Prevent layout shifts.
- Avoid unnecessary animations.
- Use efficient table rendering.
- Avoid loading the entire application as a client component.

---

### 26. FINAL IMPLEMENTATION RULES

Before implementing any page:

1. Inspect the existing codebase.
2. Understand existing routes and components.
3. Identify existing functionality and API connections.
4. Identify reusable components.
5. Implement the global design system first.
6. Implement the sidebar and header.
7. Implement theme switching.
8. Implement common UI components.
9. Apply the design system to individual admin pages.
10. Verify the complete experience in both themes.

After implementation, test:

- Light mode.
- Dark mode.
- Theme persistence.
- Sidebar navigation.
- Dropdown interactions.
- Input states.
- Button states.
- Modal interactions.
- Table responsiveness.
- Search and filters.
- Desktop and mobile layouts.

Do not consider the task complete if only the Lessons page has been redesigned while other modules still use inconsistent styling.

### FINAL DESIGN OBJECTIVE

The FINLAMMA Admin Dashboard must look like a unified, premium SaaS product.

The approved visual direction is:

- Deep purple and white theme system.
- Minimal and professional sidebar.
- Compact top navigation.
- Borderless page headings.
- Compact filter controls without unnecessary outer containers.
- Clean tables.
- Consistent forms and buttons.
- Subtle shadows and borders.
- Proper typography.
- Fully functional theme switching.

Every admin module must follow this same design language.

Prioritise consistency, usability, maintainability and visual quality over decorative effects.