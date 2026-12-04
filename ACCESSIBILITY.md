# Accessibility

Accessibility Checker helps WordPress site owners find and fix accessibility problems. Making the plugin itself usable by people with disabilities, including people who use keyboards and assistive technology, is central to that work. This page explains our goals, what we do to meet them, what we know isn't working yet, and how to tell us about a barrier.

This statement covers the Accessibility Checker plugin's own interface: the frontend highlighter, the WordPress admin reports and the settings screens. For the accessibility of the Equalize Digital website, documentation and support, see the [Equalize Digital Accessibility Statement](https://equalizedigital.com/about/accessibility-statement/).

## Our goals

- Make the plugin's interface usable with a keyboard, a screen reader, and other assistive technology.
- Target [WCAG 2.2](https://www.w3.org/TR/WCAG22/) Level AA for the plugin's interface. We also test against Revised Section 508 and EN 301 549.
- Publish what we find, including known issues, in Accessibility Conformance Reports (ACRs).

## Conformance status

We target WCAG 2.2 Level AA, but we don't claim the plugin fully conforms. Our [accessibility features and assistive technology compatibility page](https://equalizedigital.com/accessibility-checker/accessibility-features-and-assistive-technology-compatibility-for-accessibility-checker/) describes the plugin as substantially conformant with WCAG 2.2 AA, Section 508 and EN 301 549, and says some known issues remain. Those issues are documented in the ACRs.

Each ACR applies only to the product version and evaluation date it names. See [Accessibility Conformance Reports](#accessibility-conformance-reports) below.

## Accessibility Conformance Reports

**ACR for this repo**: [Accessibility Checker Free ACR](https://equalizedigital.com/about/accessibility-statement/accessibility-checker-free-accessibility-conformance-report/)

### Additional related ACRs

- [Accessibility Checker Pro ACR](https://equalizedigital.com/about/accessibility-statement/accessibility-checker-pro-accessibility-conformance-report/)
- [Accessibility Checker Audit History ACR](https://equalizedigital.com/about/accessibility-statement/accessibility-checker-audit-history-accessibility-conformance-report/)
- [Accessibility Checker CSV Export ACR](https://equalizedigital.com/about/accessibility-statement/accessibility-checker-csv-export-accessibility-conformance-report/)
- [Accessibility Checker Multisite ACR](https://equalizedigital.com/about/accessibility-statement/accessibility-checker-multisite-accessibility-conformance-report/)

## Built-in accessibility features

- Semantic HTML for headings, lists, links, buttons and form fields.
- Text labels for fields and icon buttons, including the tool launcher and close buttons, with help text where needed.
- Keyboard operation of all controls, including arrow keys for report tabs and the frontend options menu.
- A visible focus indicator.
- States that screen readers can announce, such as selected tabs and open or closed sections.
- Focus moves into dialogs when they open and returns to the report when they close.
- Spoken status updates for scans, dismissed or reopened issues, and display changes (added in 1.53.0).
- Results are provided as text (issue names, counts, help text and code), so color and highlights aren't needed to understand them.
- No special mode is needed to use any of these features.

For keyboard instructions covering the frontend highlighter, the block editor, the classic editor, the Issues Explorer and Full Site Scan, see the [features and compatibility page](https://equalizedigital.com/accessibility-checker/accessibility-features-and-assistive-technology-compatibility-for-accessibility-checker/).

### Settings that can help

- **Frontend outline color** can be changed with CSS, which may need a developer.
- **Always show screen reader text** in the sidebar makes Screen Reader Only text visible while you edit. It only affects your account, not site visitors.
- **WordPress editor preferences** such as "Show button text labels" and "Contain text cursor inside block" are WordPress settings, not Accessibility Checker settings, but they can make editing easier with some assistive technology.

## Supported environments

We test Accessibility Checker in these browsers and operating systems:

- **macOS:** Chrome, Brave, Firefox and Safari
- **Windows:** Chrome and Firefox
- **Linux:** Chrome

We test with these screen readers:

- [VoiceOver](https://www.apple.com/accessibility/vision/) on macOS
- [NVDA](https://www.nvaccess.org/) on Windows
- [Orca](https://orca.gnome.org/) on Linux

If you use Accessibility Checker with a combination that works well or doesn't, please tell us (see below).

## Known limitations

Known issues, their effects, and workarounds are listed in the [Accessibility Conformance Reports](#accessibility-conformance-reports). Open accessibility issues for the plugin are tracked in this repository's [issues](https://github.com/equalizedigital/accessibility-checker/issues).

Some issues need more investigation or development work. When that's the case, we'll explain what help and alternatives are available in the meantime.

## Report an accessibility barrier

If something in Accessibility Checker is hard or impossible to use, we want to know. Pick whichever route works for you:

- **Email:** [accessibilityhelp@equalizedigital.com](mailto:accessibilityhelp@equalizedigital.com) (for accessibility matters only)
- **Phone:** 512-942-5858
- **GitHub:** [open an issue in this repository](https://github.com/equalizedigital/accessibility-checker/issues)
- **Support:** use our standard support channels. The [Accessibility Assistance and Accommodations](https://equalizedigital.com/accessibility-checker/how-to-get-support-for-accessibility-checker/#accessible-support) section of the How to Get Support page lists more options.

You don't need a paid license or account to report a barrier or ask for help, and you don't need to explain or prove a disability. Screenshots and recordings are optional.

It helps if you can tell us:

- Where the problem is (screen, page or feature) and what you were trying to do
- What happened and what you expected
- Your browser, operating system and assistive technology, if any
- Any accommodation you need to communicate with us

Please don't send passwords, license keys or private account data.

If a channel isn't accessible to you, tell us and we'll find another way to help. That can include written instead of audio or video communication, text descriptions of images, smaller steps, alternative electronic formats, email when a form is inaccessible, or a video call.

## For contributors

If you contribute code to Accessibility Checker, please help keep the interface accessible:

- Use semantic HTML before adding ARIA, and give every control an accessible name.
- Make sure everything works with a keyboard alone, with a visible focus indicator and sensible focus management in dialogs and menus.
- Don't rely on color alone to convey information, and check text and UI contrast.
- Announce dynamic changes to screen readers where they would otherwise be missed.
- Test your change with the keyboard and at least one screen reader, and note what you tested in your pull request.
- If you find an accessibility problem while working on something else, open an issue and link it from your pull request.

## Ownership and updates

Equalize Digital maintains this statement and the related ACRs, and updates them as the plugin changes. If something here is out of date or unclear, please [open an issue](https://github.com/equalizedigital/accessibility-checker/issues) or email [accessibilityhelp@equalizedigital.com](mailto:accessibilityhelp@equalizedigital.com).

*Last updated: December 4, 2026*
