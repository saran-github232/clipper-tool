# Clipper Studio Android (`Kotlin` + `XML`) — Complete App Specification & Blueprint

> **Purpose of this file:** This is a **standalone, self-contained specification** derived from the **Clipper Studio v2** web application (`GenZ Labs`). Hand this `app.md` directly to an AI coding agent in a **new repository / folder** to design, scaffold, and build the native Android app using **Kotlin + XML Views** (no Jetpack Compose) with **Google AdMob** monetization and full feature parity adapted for mobile.
>
> **Owner & Brand:** **GenZ Labs** · Support & Privacy: `genzlabs2599@gmail.com`  
> **Web Reference Repo:** `https://github.com/saran-github232/clipper-tool` (`v2.0.0`, MIT License for original code)  
> **Target Platform:** Android (Phone first, Tablet/Landscape editor friendly)  
> **UI Stack:** **Kotlin + XML Layouts + ViewBinding + Material Components** *(Strictly XML Views — do NOT convert screens to Jetpack Compose unless explicitly requested)*

---

## Table of Contents

1. [Product Overview & Core Principles](#1-product-overview--core-principles)
2. [Requirements, Prerequisites & Android Stack](#2-requirements-prerequisites--android-stack)
3. [Important Media Engine Decision (Media3 vs. FFmpeg)](#3-important-media-engine-decision-media3-vs-ffmpeg)
4. [Architecture & Package Structure](#4-architecture--package-structure)
5. [Design System & XML Theme Tokens](#5-design-system--xml-theme-tokens)
6. [Navigation Flow & App Shell](#6-navigation-flow--app-shell)
7. [Screen-by-Screen Designs & XML Layout Specifications](#7-screen-by-screen-designs--xml-layout-specifications)
8. [Exact Domain Rules, Presets & Logic (Ported from Web v2)](#8-exact-domain-rules-presets--logic-ported-from-web-v2)
9. [Room Database Schema & Local Storage Layout](#9-room-database-schema--local-storage-layout)
10. [Web-to-Android Feature Mapping](#10-web-to-android-feature-mapping)
11. [Ads & Monetization Architecture (AdMob + UMP + Billing)](#11-ads--monetization-architecture-admob--ump--billing)
12. [Security, Privacy, Consent & Google Play Compliance](#12-security-privacy-consent--google-play-compliance)
13. [Optional Cloud Integrations (BYOK Gemini, Drive, Instagram)](#13-optional-cloud-integrations-byok-gemini-drive-instagram)
14. [Phased Build Roadmap for the Agent](#14-phased-build-roadmap-for-the-agent)
15. [Testing & Release Verification Checklist](#15-testing--release-verification-checklist)
16. [Ready-to-Use Starter Prompt for the New Conversation](#16-ready-to-use-starter-prompt-for-the-new-conversation)

---

## 1. Product Overview & Core Principles

**Clipper Studio Android** is a **local-first, privacy-first mobile AI creative video studio** that brings Clipper Studio v2's desktop workflows to Android phones and tablets:

- **Multitrack Timeline Editor** — cut, speed-adjust, fade, keyframe zoom/rise, title cards, and export projects.
- **Batch Clips Studio** — **Trim ranges**, **Merge clips** (≤ 3 min per range), and exact **`From → To` Auto Split** for long videos (up to 3 hours), with continuous **`Part 1`, `Part 2`, `Part 3`…** labels above the frame, **Instagram/YouTube platform presets**, **Fit vs. Fill**, burned SRT captions, and live import/render progress.
- **Finished-Clip Overlay & Ratio Editor** — up to 20 timed text/emoji layers, 8 fonts, 10 color swatches + custom picker, offline emoji picker, and 10 aspect-ratio presets.
- **Script to Video Studio** — paste a script or topic, generate storyboard scenes (Gemini BYOK or offline heuristic fallback), edit/regenerate individual scenes, apply Ken Burns camera motion, and assemble `Final.mp4 + Final.srt` with `G0–G5` QA.
- **Voice Studio (1–50 Batch Voice Changer)** — batch-transform audio across **1 to 50 videos** using **6 voice presets** + custom pitch multiplier (`0.65×–1.50×`), keeping video streams untouched where possible, with mandatory consent, `ai_voice_replaced:true` metadata, and `.zip` export.
- **Motion & Frames Lab** — preview **7 distilled motion & visual grammars**, score 3-second opening hooks (`0–100`), and inspect the **5 trained sub-agent rulesets**.
- **Agents & QA Pipelines** — windowed `PART N` above-frame Reels encoder, `G0–G5` automated quality gatekeeper, review-first/dry-run safety, and secret-redacted audit log CSV export.
- **Photo Studio** — original-resolution Brightness, Contrast, Saturation, Rotate 90° L/R, Flip Horizontal, Text Overlay, and PNG export.

### Non-Negotiable Product Principles
1. **Local & private by default:** Processing, projects, and media stay on-device in app-private storage unless the user explicitly exports to Gallery/SAF, enables cloud AI (Gemini/NVIDIA), or uploads to Google Drive.
2. **Review-first exports:** Never silently publish or spam-save finished videos to Gallery without user preview/action.
3. **Resilient long-video handling:** Never load entire videos into RAM. Use streaming URIs, `MediaCodec`/Media3 hardware decoding, bounded cache dirs, ≥ 512 MB free-space checks, and `WorkManager` foreground workers.
4. **Non-intrusive ads:** Ads fund the free tier but **never** block active scrubbing, timeline editing, emergency cancel/save actions, or error/consent dialogs.
5. **Dark Editorial aesthetic:** Deep obsidian surfaces, subtle 1dp hairline borders, electric-emerald accents (`#34D399`), crisp tabular-numeral monospace timecodes.

---

## 2. Requirements, Prerequisites & Android Stack

### Build Environment & SDK Targets
| Setting | Recommended Value | Notes |
| :--- | :--- | :--- |
| **App Name** | `Clipper Studio` | Branded by `GenZ Labs` |
| **Package / Application ID** | `com.genzlabs.clipperstudio` | Change if publishing under a different ID |
| **Language** | Kotlin `2.0.x` | Coroutines + `StateFlow` / `SharedFlow` |
| **UI System** | **XML Layouts + ViewBinding** | Material 3 XML (`Theme.Material3.Dark.NoActionBar`) |
| **Min SDK** | `26` (Android 8.0) | Covers modern `MediaCodec`, adaptive icons, notification channels |
| **Compile / Target SDK** | `35` (Android 15) | Required for modern Play Store compliance & foreground service types |
| **JDK / Gradle** | JDK `17` / AGP `8.7+` | Use Gradle Version Catalog (`gradle/libs.versions.toml`) |
| **Architecture** | MVVM + Clean Domain/Data Layers | Single Main Hub Activity + Dedicated Landscape Editor Activity |

### Core Android Dependencies (`libs.versions.toml`)
| Category | Library | Purpose |
| :--- | :--- | :--- |
| **UI & Layout** | `androidx.appcompat`, `com.google.android.material`, `androidx.constraintlayout`, `androidx.recyclerview`, `androidx.viewpager2`, `androidx.swiperefreshlayout`, `androidx.core:core-splashscreen` | XML UI, Bottom Nav, BottomSheets, Splash |
| **Navigation** | `androidx.navigation:navigation-fragment-ktx`, `navigation-ui-ktx` (with SafeArgs) | XML nav graph & typed arguments |
| **Lifecycle / Async** | `androidx.lifecycle:lifecycle-viewmodel-ktx`, `lifecycle-runtime-ktx`, `kotlinx-coroutines-android` | Reactive UI state via `repeatOnLifecycle` |
| **DI** | **Hilt** (`com.google.dagger:hilt-android`) | Dependency injection across ViewModels, Repos & Workers |
| **Storage / DB** | **Room** (`room-runtime`, `room-ktx`, `ksp`) + **DataStore Preferences** | Projects, jobs, pipelines, batches, audit logs, prefs |
| **Background Jobs** | `androidx.work:work-runtime-ktx` (+ `hilt-work`) | Resilient batch renders, voice studio, S2V, Drive uploads |
| **Playback & Media** | **AndroidX Media3** (`media3-exoplayer`, `media3-ui`, `media3-transformer`, `media3-effect`, `media3-common`) | Hardware-accelerated playback, scrubbing, trim, scale, overlays, pitch/speed |
| **Images** | **Coil** (`io.coil-kt:coil`) | Video frame thumbnails & project/scene image previews |
| **Networking (Optional Cloud)** | `okhttp3`, `retrofit2`, `kotlinx-serialization-json` | Gemini API, Google Drive resumable upload, optional Instagram Graph API |
| **Security** | `androidx.security:security-crypto` or **Google Tink + Android Keystore** | Encrypted API keys & OAuth tokens (never plaintext `SharedPreferences`) |
| **Ads & Privacy** | `com.google.android.gms:play-services-ads`, `com.google.android.ump:user-messaging-platform` | AdMob + GDPR/EEA/UK/US consent |
| **Optional Billing** | `com.android.billingclient:billing-ktx` | One-time "Remove Ads" / "Clipper Pro" unlock |
| **Testing** | `junit`, `kotlinx-coroutines-test`, `mockk`, `androidx.room:room-testing`, `androidx.test.ext:junit`, `espresso-core` | Unit, DB, and UI tests |

### Required Android Permissions (`AndroidManifest.xml`)
Use **Android Photo Picker** (`ActivityResultContracts.PickVisualMedia` / `PickMultipleVisualMedia`) as the primary media importer so you don't need broad storage permissions where unnecessary. Add only what features truly require:

```xml
<!-- Network only for AdMob + optional user-triggered Gemini/Drive/Instagram -->
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />

<!-- Notifications for batch render progress & completion -->
<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />

<!-- Foreground service for long-running video/audio exports (Android 14+) -->
<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
<uses-permission android:name="android.permission.FOREGROUND_SERVICE_DATA_SYNC" />

<!-- Legacy storage write only on Android 9 and below (API <= 28) -->
<uses-permission
    android:name="android.permission.WRITE_EXTERNAL_STORAGE"
    android:maxSdkVersion="28" />

<!-- Optional: only needed if browsing device folders outside Photo Picker -->
<uses-permission android:name="android.permission.READ_MEDIA_VIDEO" />
<uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />
<uses-permission
    android:name="android.permission.READ_EXTERNAL_STORAGE"
    android:maxSdkVersion="32" />

<!-- Optional: AdMob Advertising ID declaration (Android 13+) -->
<uses-permission android:name="com.google.android.gms.permission.AD_ID" />
```

> **Note for Play Store:** When using `PickVisualMedia` / `OpenDocument` (SAF), document why any `READ_MEDIA_*` permission is declared, or omit `READ_MEDIA_VIDEO`/`READ_MEDIA_IMAGES` entirely if you import exclusively via Photo Picker + SAF (strictly preferred by Google Play policy in 2025–2026!).

---

## 3. Important Media Engine Decision (Media3 vs. FFmpeg)

> [!IMPORTANT]
> **Critical Android reality check:** The original `com.arthenica:ffmpeg-kit-*` Maven Central artifacts were **retired in early 2025**. Do **NOT** blindly add `com.arthenica:ffmpeg-kit-full-gpl` and fail Gradle sync.

Design a clean **`MediaEngine` interface** (`domain/media/MediaEngine.kt`) so the app can compile and run cleanly from Day 1:

### Recommended Strategy: Hybrid `Media3 Transformer` First
1. **Primary On-Device Engine — AndroidX Media3 `Transformer` + `MediaMuxer` / `MediaExtractor`** *(Apache 2.0, actively maintained by Google, hardware-accelerated)*:
   - **Trim & Exact Cuts / Auto Split:** `MediaItem.ClippingConfiguration` (`setStartPositionMs`, `setEndPositionMs`) + `Transformer`.
   - **Original Copy (`-c copy` equivalent):** `MediaExtractor` + `MediaMuxer` keyframe-aligned packet copier (ultra-fast, zero re-encode, battery friendly).
   - **Merge Clips:** `EditedMediaItemSequence` concatenating multiple `EditedMediaItem`s in order.
   - **Platform Framing (`Fit` vs. `Fill`):** `Presentation.createForWidthAndHeight(width, height, LAYOUT_SCALE_TO_FIT)` or `LAYOUT_SCALE_TO_FIT_WITH_CROP`.
   - **Text, `PART N` Header Above Frame, Emojis & Timed Layers:** `OverlayEffect` with `BitmapOverlay` / `TextOverlay` (rendered onto transparent Android `Canvas` bitmaps using any font & native color emoji — handles Unicode/Hindi/emojis cleanly!).
   - **Burned Subtitles (SRT):** Custom `Canvas` cue renderer via `BitmapOverlay` (time-checked per frame) or `SubtitleOverlay`.
   - **Voice Studio (Pitch / Speed / EQ):** `SonicAudioProcessor` (built into Media3) for pitch multiplier (`0.65f–1.50f`) with duration preserved + custom `AudioProcessor` for bass/treble/highpass/echo EQ + peak/RMS loudness normalization (`-14 LUFS` target approximation), while avoiding unnecessary video re-encode via `MediaExtractor`/`MediaMuxer` remuxing when possible!
   - **Photo/Image → Video (Ken Burns for Script-to-Video):** `EditedMediaItem.Builder(imageItem).setDurationUs(...)` + animated `MatrixTransformation` (`zoom-in`, `zoom-out`, `pan-left`, `pan-right`).
   - **HDR Safety Check:** Detect HDR `ColorInfo` (`ST2084` / `HLG`) via `MediaFormat` / `MediaMetadataRetriever` and either use Media3's `HDR_MODE_TONE_MAP_HDR_TO_SDR_USING_OPEN_GL` or prompt the user to choose Original Copy.
2. **Optional Secondary Engine — Self-hosted / Forked FFmpeg AAR:**
   - Only add if you specifically need advanced FFmpeg filters (`loudnorm` two-pass, `aecho`, MKV demuxing, or `boxblur` backdrop) and host/verify the `.aar` locally in `app/libs/` (keeping `Media3` as the zero-setup default).

---

## 4. Architecture & Package Structure

Use **Single-Module Clean MVVM** (upgradeable to multi-module later) with **XML Views + ViewBinding + Hilt + Room + WorkManager**.

```text
clipper-studio-android/
├── gradle/libs.versions.toml
├── app/
│   ├── build.gradle.kts                    # viewBinding = true, safeargs, hilt, ksp
│   └── src/main/
│       ├── AndroidManifest.xml             # App ID, AdMob META-DATA, FileProvider, FGS types
│       ├── java/com/genzlabs/clipperstudio/
│       │   ├── ClipperApp.kt               # @HiltAndroidApp, WorkManager config, AdMob init
│       │   ├── ads/
│       │   │   ├── AdManager.kt            # Centralized Banner, Interstitial, Rewarded, AppOpen
│       │   │   ├── AdConsentManager.kt     # Google UMP consent flow & privacy options
│       │   │   └── AdPlacementConfig.kt    # Frequency caps, cooldowns, test/prod IDs
│       │   ├── billing/
│       │   │   └── BillingManager.kt       # Optional Google Play Billing (Remove Ads / Pro)
│       │   ├── security/
│       │   │   ├── KeyVault.kt             # Android Keystore / EncryptedSharedPreferences
│       │   │   ├── SecretRedactor.kt       # Scrubs Bearer, AIza, nvapi-, EAA, tokens
│       │   │   ├── UrlGuard.kt             # SSRF allowlist & HTTPS-only validation
│       │   │   └── AuditLogger.kt          # Append-only Room table + CSV exporter
│       │   ├── data/
│       │   │   ├── db/
│       │   │   │   ├── ClipperDatabase.kt
│       │   │   │   ├── dao/                # ProjectDao, MediaDao, JobDao, ScriptDao, VoiceDao, PipelineDao, AuditDao
│       │   │   │   └── entity/             # Room @Entity classes
│       │   │   ├── prefs/
│       │   │   │   └── UserPreferences.kt  # DataStore Preferences wrapper
│       │   │   ├── remote/
│       │   │   │   ├── GeminiClient.kt     # BYOK gemini-2.5-flash & image generation
│       │   │   │   ├── DriveClient.kt      # Resumable Google Drive OAuth upload
│       │   │   │   └── InstagramClient.kt  # Deferred optional Meta Graph API client
│       │   │   └── repository/             # Concrete repository implementations
│       │   ├── domain/
│       │   │   ├── model/                  # FramePreset, PlatformTarget, VoicePreset, MotionTemplate, QaResult, HookScore
│       │   │   ├── logic/
│       │   │   │   ├── ClipPlanner.kt      # planClips, planRanges, planWindowedClips
│       │   │   │   ├── LabelSeries.kt      # Part 1/2/3, fixed, custom, {n}, zero-pad
│       │   │   │   ├── SrtParser.kt        # parseSrt, clipSrt, stamp, sanitizeCaption
│       │   │   │   ├── HookScorer.kt       # Exact 0-100 deterministic hook scorer
│       │   │   │   ├── QaGatekeeper.kt     # Exact G0-G5 automated quality gates
│       │   │   │   └── ReelsSpecValidator.kt
│       │   │   └── media/
│       │   │       ├── MediaEngine.kt      # Interface for trim/merge/split/copy/voice/overlay
│       │   │       └── MediaProbe.kt       # Width, height, duration, fps, codec, HDR, audio
│       │   ├── media/
│       │   │   ├── Media3Engine.kt         # Hardware-accelerated Media3 Transformer impl
│       │   │   ├── KeyframeCopier.kt       # Fast -c copy packet muxer (MediaExtractor/Muxer)
│       │   │   ├── OverlayRenderer.kt      # Canvas -> Bitmap for PART N, SRT, text/emoji layers
│       │   │   ├── VoiceAudioProcessor.kt  # Pitch/EQ/loudness chain (Sonic + EQ)
│       │   │   ├── MotionFrameRenderer.kt  # Native Canvas/WebView render of 7 motion grammars
│       │   │   └── ZipBundler.kt           # Streaming ZipOutputStream for MP4+SRT / 1-50 voice
│       │   ├── worker/
│       │   │   ├── BatchClipWorker.kt      # Trim / Merge / Auto Split foreground worker
│       │   │   ├── ClipEditWorker.kt       # Finished-clip overlay & reframe worker
│       │   │   ├── VoiceBatchWorker.kt     # 1-50 sequential video voice changer
│       │   │   ├── ScriptRenderWorker.kt   # Storyboard asset gen + concat + QA
│       │   │   ├── AgentPipelineWorker.kt  # Agent 1 analysis -> PART N -> G0-G5 QA
│       │   │   ├── DriveUploadWorker.kt    # Resumable upload worker
│       │   │   └── CacheCleanupWorker.kt   # Periodic 24h temporary preview expiry
│       │   └── ui/
│       │       ├── main/                   # MainActivity (BottomNav + TopBar + Queue/Search)
│       │       ├── onboarding/             # OnboardingActivity + Consent slides
│       │       ├── home/                   # HomeFragment + ProjectAdapter
│       │       ├── batch/                  # BatchFragment + RangeAdapter + JobAdapter
│       │       ├── review/                 # ReviewClipDialogFragment
│       │       ├── clipeditor/             # ClipEditorActivity + OverlayCanvasView + EmojiBottomSheet
│       │       ├── timeline/               # TimelineEditorActivity (Landscape-friendly) + TimelineView
│       │       ├── scripttovideo/          # ScriptToVideoFragment + SceneAdapter
│       │       ├── voicestudio/            # VoiceStudioFragment + VoiceItemAdapter
│       │       ├── motionlab/              # MotionLabFragment + TemplateAdapter + AgentAdapter
│       │       ├── agents/                 # AgentsFragment + PipelineAdapter + QaScorecardView
│       │       ├── photo/                  # PhotoStudioFragment + PhotoCanvasView
│       │       ├── settings/               # SettingsFragment + ConnectionsDialog + LegalFragment
│       │       ├── queue/                  # JobQueueBottomSheetFragment
│       │       ├── search/                 # QuickJumpDialogFragment (mobile Ctrl+K)
│       │       └── common/
│       │           ├── PrecisionScrubberView.kt  # Custom dual-bar scrubber (full + zoomed fine)
│       │           ├── UploadProgressCardView.kt # Live %, MB/GB, MB/s, ETA, Cancel
│       │           └── TimecodeFormatter.kt      # HH:MM:SS.mmm & validation
│       └── res/
│           ├── layout/                     # All XML layouts (listed in Section 7)
│           ├── navigation/nav_graph.xml    # Main BottomNav + studio destinations
│           ├── menu/bottom_nav_menu.xml    # 5 primary tabs
│           ├── values/colors.xml           # Exact Dark Editorial palette
│           ├── values/dimens.xml           # Radii, spacing, touch targets
│           ├── values/strings.xml          # All UI copy & disclaimers
│           ├── values/themes.xml           # Material 3 Dark Editorial theme
│           ├── font/                       # Inter + JetBrains Mono (optional downloadable)
│           ├── drawable/                   # Vector icons, emerald pill, rounded cards
│           ├── xml/file_paths.xml          # FileProvider paths for share sheets
│           └── raw/emojis.json             # Offline Unicode Emoji 16.0 catalog (3,781 entries)
```

---

## 5. Design System & XML Theme Tokens

Ported directly from Clipper Studio v2's `src/theme.css` (**Dark Editorial Creative Studio**).

### `res/values/colors.xml`
```xml
<?xml version="1.0" encoding="utf-8"?>
<resources>
    <!-- Core Surfaces -->
    <color name="cs_bg_canvas">#07080B</color>
    <color name="cs_bg_sidebar">#0B0D12</color>
    <color name="cs_bg_surface">#0F1218</color>
    <color name="cs_bg_card">#131720</color>
    <color name="cs_bg_card_hover">#181D28</color>

    <!-- Borders -->
    <color name="cs_border_subtle">#14FFFFFF</color> <!-- rgba(255,255,255,0.075) -->
    <color name="cs_border_strong">#29FFFFFF</color> <!-- rgba(255,255,255,0.16) -->

    <!-- Text Hierarchy -->
    <color name="cs_text_primary">#F4F6FA</color>
    <color name="cs_text_secondary">#98A2B3</color>
    <color name="cs_text_muted">#667085</color>

    <!-- Brand & Semantic Accents -->
    <color name="cs_accent">#34D399</color>           <!-- Electric Emerald -->
    <color name="cs_accent_dark">#059669</color>
    <color name="cs_accent_hover">#6EE7B7</color>
    <color name="cs_accent_soft">#1F34D399</color>      <!-- 12% alpha -->
    <color name="cs_on_accent">#03150E</color>

    <color name="cs_fine_scrub">#38BDF8</color>       <!-- Sky blue thumb for fine bar -->
    <color name="cs_amber">#F59E0B</color>
    <color name="cs_amber_soft">#21F59E0B</color>
    <color name="cs_danger">#FB7185</color>
    <color name="cs_danger_soft">#21FB7185</color>
    <color name="cs_black_scrim">#9E000000</color>
</resources>
```

### `res/values/dimens.xml`
```xml
<?xml version="1.0" encoding="utf-8"?>
<resources>
    <dimen name="cs_radius_sm">8dp</dimen>
    <dimen name="cs_radius_md">12dp</dimen>
    <dimen name="cs_radius_lg">16dp</dimen>
    <dimen name="cs_radius_pill">999dp</dimen>

    <dimen name="cs_space_xs">4dp</dimen>
    <dimen name="cs_space_sm">8dp</dimen>
    <dimen name="cs_space_md">12dp</dimen>
    <dimen name="cs_space_lg">16dp</dimen>
    <dimen name="cs_space_xl">24dp</dimen>

    <dimen name="cs_touch_min">48dp</dimen>
    <dimen name="cs_stroke_subtle">1dp</dimen>
    <dimen name="cs_topbar_height">56dp</dimen>
    <dimen name="cs_bottom_nav_height">68dp</dimen>
    <dimen name="cs_banner_height">50dp</dimen>
</resources>
```

### Typography & Component Rules
- **Body/Headings:** `Inter` (or system sans fallback), tight tracking (`-0.02em`) on headings, eyebrow labels uppercase `11sp` bold with `0.14em` letter spacing in `#34D399`.
- **Timecodes, Counters, Percentages:** Monospace (`JetBrains Mono` / `monospace`) with `android:fontFeatureSettings="tnum"` (tabular numerals) so values never jitter while scrubbing or uploading.
- **Primary Button:** Emerald solid `#34D399`, text `#03150E`, corner radius `8dp`, min height `48dp`, disabled opacity `0.45`.
- **Secondary Button:** Translucent `#08FFFFFF`, `1dp` border `#14FFFFFF`, text `#F4F6FA`, corner radius `8dp`.
- **Card Container:** `#131720`, `1dp` border `#14FFFFFF`, corner radius `16dp` (nested items `#0F1218`, radius `12dp`).
- **Status Pills:** Rounded `999dp` chip with `12%` tinted background + matching text (`emerald` = Pass/Completed, `amber` = Warning/Paused/Deferred, `danger` = Fail/Error).

---

## 6. Navigation Flow & App Shell

On desktop web, Clipper uses a left sidebar with `CREATE`, `TRANSFORM`, and `AUTOMATE` groups. On Android phones, adapt cleanly to a **5-tab `BottomNavigationView`** + **Top App Bar** (Quick Jump Search + Live Queue Badge) + **dedicated full-screen Activities** for editors. On tablets (`sw600dp`), optionally switch `BottomNavigationView` to a `NavigationRailView`.

```mermaid
flowchart TD
    Splash["Splash Screen (1.0s max)"] --> Onboard{"First Launch?"}
    Onboard -- Yes --> Slides["Onboarding + UMP Ad Consent"]
    Onboard -- No --> Main["MainActivity (TopBar + BottomNav)"]
    Slides --> Main

    Main --> T1["Tab 1: Home (Projects)"]
    Main --> T2["Tab 2: Batch Clips"]
    Main --> T3["Tab 3: Create (Script to Video / New Sequence)"]
    Main --> T4["Tab 4: Studios Hub (Voice · Motion · Photo · Agents)"]
    Main --> T5["Tab 5: Settings & Legal"]

    TopBar["TopBar Actions"] --> Search["QuickJumpDialog (Mobile Ctrl+K)"]
    TopBar --> Queue["JobQueueBottomSheet (Live Jobs)"]

    T1 --> Timeline["TimelineEditorActivity (Landscape)"]
    T2 --> Review["ReviewClipDialogFragment"]
    Review --> ClipEdit["ClipEditorActivity (Overlays & Ratio)"]
    T3 --> S2V["ScriptToVideoFragment"]
    T4 --> Voice["VoiceStudioFragment"]
    T4 --> Motion["MotionLabFragment"]
    T4 --> Agents["AgentsFragment"]
    T4 --> Photo["PhotoStudioFragment"]
    T5 --> Legal["LegalFragment (MIT, Terms, Privacy)"]
```

### Bottom Navigation Tabs (`res/menu/bottom_nav_menu.xml`)
1. **Home** (`ic_folder`) — Dashboard, Recent Projects, 4 Studio shortcut tiles.
2. **Batch** (`ic_scissors`) — Trim / Merge / Auto Split + `From → To` + Add Text + Platform Presets.
3. **Create** (`ic_clapperboard`) — Script-to-Video Studio + quick "New Sequence" button.
4. **Studios** (`ic_sparkles`) — Hub grid opening **Voice Studio (1–50)**, **Motion & Frames Lab**, **Agents & QA**, and **Photo Studio**.
5. **Settings** (`ic_settings`) — Defaults, Cloud Keys, Drive, Instagram (Deferred), Ad Privacy, Legal.

---

## 7. Screen-by-Screen Designs & XML Layout Specifications

Every screen below includes a **mobile wireframe**, **exact components**, **XML layout skeleton**, **key states**, and **AdMob placement rule**.

---

### Screen 1: Onboarding & Privacy Consent (`activity_onboarding.xml`)
- **ViewPager2** with 3 dark-editorial slides:
  1. *Local-First Studio* — "Your footage stays on your phone. Cut up to 3-hour videos privately."
  2. *Batch, Voice & Storyboards* — "Auto split with `Part 1`, `Part 2` above the frame, 1–50 batch voice changes, and AI storyboards."
  3. *Review First, Smart Privacy* — "Nothing downloads or posts automatically. Manage ad & cloud privacy anytime in Settings."
- Dot indicator (`TabLayout`), **Skip** / **Next** / **Get Started** buttons.
- Triggers **Google UMP Consent Form** before entering `MainActivity` if required in the user's region.
- **Ads:** NONE on onboarding.

---

### Screen 2: Home / Projects Dashboard (`fragment_home.xml`)
```text
┌──────────────────────────────────────┐
│ [✂] clipper          [🔍] [⚡2]      │  ← TopBar (QuickJump + Queue badge)
├──────────────────────────────────────┤
│ YOUR EDITING ROOM                    │  ← Eyebrow (#34D399)
│ Make the next cut.                   │  ← 28sp Bold
│ Sequences, script-to-video, batch…   │
│                                      │
│ ┌──────────────────────────────────┐ │
│ │ [⧉] Start a sequence             │ │  ← Card #131720
│ │ [ Name your project     ][+New ] │ │
│ └──────────────────────────────────┘ │
│                                      │
│ ┌──────────────────────────────────┐ │
│ │ [🎬] Script to Video          ↗  │ │  ← Quick Card
│ └──────────────────────────────────┘ │
│                                      │
│ ┌──────────────┐  ┌──────────────┐   │  ← 2x2 Feature Tile Grid
│ │ ✂ Batch Clips│  │ 🔊 Voice     │   │
│ │ Trim / Split │  │ 1–50 Videos  │   │
│ ├──────────────┤  ├──────────────┤   │
│ │ ✨ Motion &  │  │ 🤖 Agents &  │   │
│ │ Frames Lab   │  │ G0–G5 QA     │   │
│ └──────────────┘  └──────────────┘   │
│                                      │
│ [   Adaptive Banner Ad (50dp)    ]   │  ← Clean margin, never floating
│                                      │
│ Recent projects (3)     [Search...]  │
│ ┌──────────────┐  ┌──────────────┐   │  ← 2-col RecyclerView
│ │ [Thumbnail]  │  │ [Thumbnail]  │   │
│ │ Movie Cuts   │  │ Podcast Ep 4 │   │
│ │ 2h ago       │  │ Yesterday    │   │
│ └──────────────┘  └──────────────┘   │
│ Storage: 18.4 GB free                │
├──────────────────────────────────────┤
│  Home   Batch  Create Studios Set..  │  ← BottomNavigationView
└──────────────────────────────────────┘
```
- **XML:** `CoordinatorLayout` → `NestedScrollView` → vertical `LinearLayout` + `GridLayout` (2×2 tiles) + `RecyclerView` (`GridLayoutManager(2)`, `item_project_card.xml`).
- **States:** Empty state ("Your first frame starts here"), Filtered search empty state, Storage warning banner if `< 512 MB` free.
- **Ads:** **1 Adaptive Banner** anchored between studio tiles and Recent Projects (or pinned cleanly above `BottomNavigationView`, hidden when Pro/Ad-Free).

---

### Screen 3: Batch Clips Studio (`fragment_batch.xml`)
The flagship mobile workflow matching `src/batch.tsx`.

```text
┌──────────────────────────────────────┐
│ ← Batch Clips        [+ Import]      │
├──────────────────────────────────────┤
│ (Only during import:)                │
│ ┌──────────────────────────────────┐ │
│ │ Importing movie.mp4        64% [×]│ │  ← UploadProgressCardView
│ │ ████████████████░░░░░░░░░░        │ │
│ │ 312 MB / 488 MB · 42 MB/s · 4s   │ │
│ └──────────────────────────────────┘ │
│                                      │
│ ┌──────────────────────────────────┐ │
│ │       [ ExoPlayer Video ]        │ │  ← 16:9 / adaptive container
│ └──────────────────────────────────┘ │
│ ┌──────────────────────────────────┐ │
│ │ Full 00:26:30.683 / 02:57:02.549 │ │  ← PrecisionScrubberView
│ │ [======●───────────────────────] │ │
│ │ Fine [±30s][±2m*][±5m]           │ │
│ │ [───────────●──────────────────] │ │  ← Sky-blue thumb (#38BDF8)
│ │ [«1m][‹5s][-1s][ ▶ ][+1s][5s›][1m»]│
│ └──────────────────────────────────┘ │
│                                      │
│ [Trim ranges][Merge clips][Auto split*] ← Segmented Toggle Group
│                                      │
│ ┌─ Auto split timeframe ───────────┐ │
│ │ From [00:02:15.000] To [02:52:40]│ │
│ │ [Mark start][Mark end][Start][End]│ │
│ │ Will create 85 clips of 2 min    │ │
│ │ Clip length: [1m][1.5][2*][2.5][3]│ │
│ └──────────────────────────────────┘ │
│                                      │
│ ┌─ ☑ Add text (Above frame) ───────┐ │
│ │ Label: [Part 1   ] Mode:[Series▾]│ │
│ │ Start #: [Auto] Pos:[Above frame▾]│ │
│ │ Preview: Part 1 · Part 2 · Part 3│ │
│ └──────────────────────────────────┘ │
│                                      │
│ ┌─ Platform & Dimensions ──────────┐ │
│ │ [Instagram Reels · 9:16 1080×1920]│ │
│ │ Fit: (●) Fit entire  ( ) Fill    │ │
│ │ Note: Exceeds 90s Reels target!  │ │  ← Live amber warning
│ └──────────────────────────────────┘ │
│                                      │
│ ┌─ Quality & Captions ─────────────┐ │
│ │ (●) Precise cuts  ( ) Orig. copy │ │
│ │ [Edit SRT / Generate Captions ▸] │ │  ← Opens CaptionsBottomSheet
│ └──────────────────────────────────┘ │
│                                      │
│ [     ✂ Render preview clips     ]   │  ← Primary Emerald Button
│                                      │
│ Review & download (2)                │
│ ┌──────────────────────────────────┐ │
│ │ movie.mp4 · IG Reels (9:16) [OK] │ │
│ │ ██████████████████████████ 100%  │ │
│ │ Part-0001.mp4 · Part 1  [Review] │ │
│ │ Part-0002.mp4 · Part 2  [Review] │ │
│ └──────────────────────────────────┘ │
└──────────────────────────────────────┘
```
- **Trim ranges mode:** Dynamic `RecyclerView` of range rows (`item_range_row.xml`: `#01`, Start, End, optional custom label, Preview ▶, Move ↑, Delete 🗑) + `Add range` / `Mark start` / `Mark end`.
- **Merge clips mode:** Same row UI with validation: **≥ 2 ranges, each ≤ 3 min**. Automatically switches quality to **Precise cuts**.
- **Auto split mode:** Exact `From` & `To` (`HH:MM:SS` or `HH:MM:SS.mmm`), `Mark start`, `Mark end`, `Preview start` (plays 10s from `From`), `Preview last 10s` (plays 10s ending at `To`), `Full video`, and clip length chips (`60`, `90`, `120`, `150`, `180` s).
- **Captions BottomSheet (`bottom_sheet_captions.xml`):** Editable SRT box (source timestamps), Import `.srt` (SAF, ≤ 2 MB), Cloud ASR button (Gemini/NVIDIA BYOK), Offline ASR button (Vosk `en`/`hi`).
- **Ads:** **NO banner inside the scrubber/form scroll zone** so dragging never accidentally taps an ad. Show an **optional Interstitial** *after* the user finishes a render batch and closes Review (capped), or a **Rewarded Ad** option when choosing 4K export / watermark removal / >10 clips batch (only if free tier limits are enabled).

---

### Screen 4: Review Clip Modal & Overlay Editor (`dialog_review_clip.xml`, `activity_clip_editor.xml`)
**Review Dialog:**
- `PlayerView` + compact `PrecisionScrubberView`.
- Finished part `Spinner` dropdown (`Part-0001.mp4`, `Part-0002.mp4`…).
- Actions: `Preview last 10s`, `Edit this clip`, `Change trim ranges`, `Download MP4` (saves to `Movies/ClipperStudio/` via MediaStore), `Download SRT`, `Share / Save ZIP (MP4+SRT)`, `Upload to Drive`.
- Error recovery: Missing/expired 24h preview shows **`Rebuild playable preview`**.

**Finished-Clip Overlay & Aspect Ratio Editor (`activity_clip_editor.xml`):**
- Full preview canvas with draggable/selectable timed overlay preview.
- Bottom editing sheet with tabs:
  - **Aspect Ratio:** All 10 presets (`16:9`, `9:16`, `1:1`, `4:5`, `3:4`, `4:3`, `3:2`, `2:3`, `21:9`, `1.91:1`) + **Fit** vs **Fill** visual diagram cards.
  - **Text & Emoji Layers (max 20):** Add/delete layer, `Start`/`End` timestamps, text (≤ 300 chars), **8 fonts** (`Segoe UI`/Sans, `Arial`, `Verdana`, `Georgia`, `Times New Roman`, `Courier New`, `Trebuchet MS`, `Impact` — mapped to bundled/system TTFs), Bold/Italic toggles, **10 color swatches + custom color wheel**, dark readability box toggle, **Emoji Picker BottomSheet** loading offline `res/raw/emojis.json` (3,781 Unicode 16.0 entries, search + category filter + cursor insertion).
  - **Render Edited Clip** button → queues `ClipEditWorker` → outputs `Final.mp4`.
- **Ads:** NONE inside the active canvas editor.

---

### Screen 5: Multitrack Timeline Editor (`activity_timeline_editor.xml`)
Dedicated **landscape-locked (or responsive portrait-top / landscape-split)** Activity inspired by the vendored Artcraft editor + Pro Tools panel:
- **Top Bar:** Back, Project Title, Unsaved dot, `Undo`/`Redo`, `Save`, `Export`.
- **Preview Monitor:** `ExoPlayer` / composited surface preview (`Fit` / `Fill`), aspect ratio badge.
- **Transport Strip:** Play/Pause, `-1 frame`, `+1 frame`, Timecode `00:00:00.000`, Zoom In/Out.
- **Multitrack Timeline (`TimelineView`):** Pinch-to-zoom time ruler, video track thumbnails, audio waveform bar, text/title track, draggable trim handles, playhead line.
- **Bottom Pro Tools Horizontal Bar:**
  - `Import clip` · `Split at playhead` · `Delete`
  - `Speed` (`0.25×` – `4.0×`, pitch-preserved via Sonic)
  - `Volume / Gain` (`-60 dB` to `+12 dB`) & `Mute`
  - **One-Click Keyframed Motion Presets** (exact port of `src/pro-presets.ts`):
    - `Fade in/out` (opacity `0 → 1 → 0`)
    - `Audio fade in/out` (volume `-60 dB → 0 dB → -60 dB`)
    - `Slide-up rise` (bezier `positionY +12% height → 0`)
    - `Slow zoom` (bezier `scale 1.0 → 1.12`)
    - `Clear animations`
  - `Title card / Lower third`
- **Unsaved-changes guard:** Back press prompts `Save / Discard / Keep Editing`.
- **Ads:** **NONE inside the Timeline Editor.** (Optional Rewarded Ad only at final Export screen if exporting 4K/pro options on free tier.)

---

### Screen 6: Script to Video Studio (`fragment_script_to_video.xml`)
Google Flow–style storyboard studio:
```text
┌──────────────────────────────────────┐
│ ← Script to Video                    │
├──────────────────────────────────────┤
│ Project Title: [Why Sleep Matters  ] │
│ Script / Topic:                      │
│ ┌──────────────────────────────────┐ │
│ │ Most people think 6 hours is...  │ │
│ └──────────────────────────────────┘ │
│ Template: [Editorial Vox ▾]          │
│ Style lock: [Clean cinematic edit.]  │
│ [   ✨ Plan Storyboard Scenes   ]    │
│ ──────────────────────────────────── │
│ Scenes (4) · Provider: Gemini / Local│
│ ┌──────────────────────────────────┐ │
│ │ #1 Opening Hook     [zoom-in ▾]  │ │
│ │ [ Scene Image / Motion Preview ] │ │
│ │ Narration: [Most people think…]  │ │
│ │ Visual:    [Dark bedroom clock…] │ │
│ │ Duration:  [5s]  [↻ Regen Scene] │ │
│ └──────────────────────────────────┘ │
│ ...                                  │
│ [    🎬 Assemble Final MP4 + SRT  ]  │
│ Output: Final.mp4 · QA: 6/6 Pass     │
└──────────────────────────────────────┘
```
- **Offline fallback:** Always works without a Gemini key using `splitScriptLocally()` (sentence/24-word chunking, 3–12s duration estimate) + native **Motion Frame Cards** (7 templates).
- **Gemini mode:** Calls `gemini-2.5-flash` for JSON storyboard (3–16 scenes, 3–10s each) and `gemini-2.5-flash-image` for stills.
- **Camera motions:** `zoom-in`, `zoom-out`, `pan-left`, `pan-right` (Ken Burns via Media3 `MatrixTransformation`).
- **Ads:** Adaptive Banner at bottom of project list; optional **Rewarded Ad** to unlock extra AI scenes when using any hosted proxy in future.

---

### Screen 7: Voice Studio — Batch 1–50 Videos (`fragment_voice_studio.xml`)
- **Multi-video selector:** Pick **1 to 50 videos** via `PickMultipleVisualMedia`. Displays count pill (`12 / 50 videos`).
- **Lossless badge:** *"Video frames kept intact — audio-only transform with pitch preservation."*
- **6 Voice Presets** (horizontal selectable cards / radio chips) + **Custom Pitch Slider** (`0.65×` – `1.50×`, live preview tone/sample):
  - `Deep Narrator` · `Warm Radio Host` · `Crisp Studio Host` · `Bright Creator` · `Soft Documentary` · `Sci-Fi Synthetic`
- **Mandatory Consent Checkbox** *(blocks Start button until checked)*:
  - *"I own or have permission to modify these voices. Output files include `ai_voice_replaced:true` metadata."*
- **Batch Progress List (`item_voice_file_row.xml`):** Filename, status pill (`Queued`, `Processing`, `Done`, `Failed`), progress, Preview ▶, Retry button.
- **Export:** Per-video save/share + **`Download All (.zip)`** via `ZipBundler`.
- **Ads:** Adaptive Banner on top/bottom of list; optional **Rewarded Ad** for batches > 5 videos if monetizing free tier (with Pro unlocking 50-video unlimited).

---

### Screen 8: Motion & Frames Lab (`fragment_motion_lab.xml`)
Three clean tabs (`TabLayout` + `ViewPager2`):
1. **Motion Templates (7):** Live animated preview cards using native Android `ValueAnimator`/Canvas mirroring all 7 templates (exact colors, fonts, easings — see Section 8).
2. **Hook Scorer:** Input opening 3-second line → live deterministic **`0–100` circular score gauge** (`Strong` ≥ 80, `Good` ≥ 60, `Average` ≥ 40, `Weak` < 40) + bulleted rewrite tips.
3. **Sub-Agents (5):** Read-only cards showcasing the 5 distilled `SKILL.md` agents (`video-analyst-hook`, `motion-frame-director`, `script-to-video-producer`, `batch-voice-engineer`, `qa-gatekeeper`) and their rules.
- **Ads:** Native Ad card cleanly slotted after the 4th template or at bottom of Hook Scorer.

---

### Screen 9: Agents & QA Pipelines (`fragment_agents.xml`)
- **Step 1 — Pick Video & Window:** Source picker, `PrecisionScrubberView`, `From → To`, Clip Length (`60/90/120/150/180` or custom `15–900 s`), Remainder handling (`Keep`, `Merge into previous`, `Drop`), Sentence-boundary snap (`±5 s`).
- **Step 2 — `PART N` Above-Frame Style:** `9:16` Fit/Fill, Backdrop (`Black` vs `Blur`), Show Series Title, Series Title input (≤ 80 chars), Show `Next: Part N+1` footer, Burn SRT Captions, Normalize Audio (`-14 LUFS`), Badge Text/BG hex color pickers.
- **Step 3 — Agent 1 Analysis (Review & Edit):** Detects video type (`movie`, `podcast`, `broadcast`, `tutorial`, `interview`, `vlog`, `sports`, `gaming`, `documentary`, `event`, `other`), summarizes context, drafts grounded sequential captions + hashtags (editable before render).
- **Step 4 — Agent 2 Render & `G0–G5` QA Scorecard:** Shows each part's **6-gate pill grid** (`G0 Integrity`, `G1 Reels Spec`, `G2 Audio`, `G3 Safe Zone`, `G4 Pacing`, `G5 Captions`) with overall `X/6` score, Dry-Run badge (default), Review/Approve actions, and **Audit Log CSV Export**.
- **Ads:** Banner at bottom of pipelines list; none during QA inspection modal.

---

### Screen 10: Photo Studio (`fragment_photo_studio.xml`)
- Open PNG / JPEG / WebP (≤ 50 MB) via Photo Picker.
- Live hardware-accelerated preview (`ColorMatrixColorFilter` + rotation/flip matrix + caption canvas).
- Controls:
  - **Brightness** slider (`0%–200%`, default `100%`)
  - **Contrast** slider (`0%–200%`, default `100%`)
  - **Saturation** slider (`0%–200%`, default `100%`)
  - **Rotate Left (-90°)** / **Rotate Right (+90°)** / **Flip Horizontal**
  - **Text Overlay** (≤ 150 chars, centered bottom `90%` Y, white bold with black stroke)
  - **Reset Adjustments** · **Export PNG** (original pixel dimensions → `Pictures/ClipperStudio/`).
- **Ads:** Single Banner anchored cleanly at bottom below Export button.

---

### Screen 11: Settings, Connections, Privacy & Legal (`fragment_settings.xml`, `fragment_legal.xml`)
- **Editing Defaults:** New project frame (`Auto` or any of 10 presets), Starting FPS (`24/25/30/50/60`), Canvas background color (`#000000`).
- **Batch Export Defaults:** Clip length (`60/90/120/150/180` s), Cut quality (`Precise cuts` / `Original copy`), Resolution (`Original`, `720p`, `1080p`, `4K`).
- **Captions & Playback:** Default offline language (`English (US)`, `Hindi`), Preferred cloud provider (`NVIDIA`, `Gemini`), Autoplay finished previews (`Switch`).
- **Cloud Services (Optional BYOK):** Encrypted Gemini API Key, NVIDIA API Key, Gemini Model ID, Save / Clear Keys; Google Drive Connect/Disconnect; Instagram Reels (`Optional · Connect later` badge, deferred by default).
- **Storage & Cleanup:** Shows app storage used, free device space, temporary preview cache size, and **`Clean 24h Previews Now`** button.
- **Ads & Privacy:** **`Remove Ads (Pro)`** (if Billing enabled) + **`Manage Ad Privacy / Consent`** (re-opens UMP consent form where required).
- **Legal & About (`fragment_legal.xml`):** Owner **GenZ Labs**, Support `genzlabs2599@gmail.com`, Terms & Conditions, Privacy Policy (updated to disclose AdMob & Advertising ID!), MIT License, Third-Party Notices (Media3, Emoji Unicode license, etc.).
- **Ads:** NONE on Settings or Legal screens.

---

### Screen 12: Global Quick Jump Dialog & Job Queue Bottom Sheet
- **`dialog_quick_jump.xml`:** Search bar filtering all 8 studios + recent projects for instant navigation (mobile equivalent of `Ctrl+K`).
- **`bottom_sheet_job_queue.xml`:** Unified live list aggregating **Batch Clips**, **Agent Pipelines**, **Script-to-Video renders**, and **Voice Studio batches** with status pills, progress bars, Pause/Resume/Cancel, and tap-to-open.

---

## 8. Exact Domain Rules, Presets & Logic (Ported from Web v2)

Implement these **exact values** in `domain/model/` and `domain/logic/` with unit tests so the Android app behaves identically to Clipper Studio v2.

### 8.1 Ten `FRAME_PRESETS`
| ID | Pixels | Title | Typical Use |
| :--- | :--- | :--- | :--- |
| `16:9` | `1920 × 1080` | YouTube landscape | Widescreen, tutorials, standard YouTube |
| `9:16` | `1080 × 1920` | Reels, Shorts & Stories | Full-height vertical |
| `1:1` | `1080 × 1080` | Square posts | Square social feeds (same as `9:9`) |
| `4:5` | `1080 × 1350` | Portrait feed posts | Tall feed post |
| `3:4` | `1080 × 1440` | Tall portrait | Photo-style portrait |
| `4:3` | `1440 × 1080` | Classic landscape | Classic TV, lectures |
| `3:2` | `1620 × 1080` | Landscape photo | DSLR landscape |
| `2:3` | `1080 × 1620` | Portrait photo | Poster portrait |
| `21:9` | `2520 × 1080` | Ultrawide | Cinematic widescreen |
| `1.91:1` | `1910 × 1000` | Wide social layout | Wide feed/link layout |

### 8.2 Thirteen `PLATFORM_TARGETS`
| Key | Platform | Display Name | Frame | Pixels | Recommended Max (s) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `original` | Original | Keep source dimensions | `original` | source | `10800` |
| `ig-reels` | Instagram | Instagram Reels | `9:16` | `1080×1920` | `90` *(API max 900)* |
| `ig-stories` | Instagram | Instagram Stories | `9:16` | `1080×1920` | `60` |
| `ig-portrait` | Instagram | Instagram Portrait Feed | `4:5` | `1080×1350` | `180` |
| `ig-square` | Instagram | Instagram Square Post | `1:1` | `1080×1080` | `180` |
| `ig-landscape` | Instagram | Instagram Landscape Feed | `1.91:1` | `1910×1000` | `180` |
| `yt-video` | YouTube | YouTube Landscape (1080p) | `16:9` | `1920×1080` | `10800` |
| `yt-shorts` | YouTube | YouTube Shorts | `9:16` | `1080×1920` | `180` |
| `yt-cinema` | YouTube | YouTube Ultrawide / Cinema | `21:9` | `2520×1080` | `10800` |
| `social-4-3` | Other | Classic 4:3 Presentation | `4:3` | `1440×1080` | `10800` |
| `social-3-4` | Other | Tall 3:4 Portrait | `3:4` | `1080×1440` | `180` |
| `social-3-2` | Other | Photo Landscape (3:2) | `3:2` | `1620×1080` | `10800` |
| `social-2-3` | Other | Photo Portrait (2:3) | `2:3` | `1080×1620` | `180` |

### 8.3 Label Series Numbering Rules (`LabelSeries.kt`)
- **Modes:** `series` (default), `fixed`, `custom`.
- **Positions:** `above` (default — sits in clean top black bar, adds pad height only if Fit mode doesn't already have ≥ `9%` or `48px` top space), `top`, `bottom`.
- **Template parsing (`series` mode, 0-based `index`, max 100 chars):**
  - Placeholder `{part}` or `{n}` (case-insensitive) → replaces with `start + index`.
  - Trailing/last integer (e.g., `"Part 1"`, `"Part 05"`, `"Day 12 - Intro"`) → increments integer; preserves zero-padding width if `digits.length > 1 && digits.startsWith("0")`.
  - No number present (e.g., `"Episode"`) → appends `" ${start + index}"`.
- **Explicit `startNumber`:** overrides detected start number if provided (`>= 0`).

### 8.4 Windowed Clip Planner & Bounds (`ClipPlanner.kt`)
- Max source duration: **3 hours (`10,800 s`)**.
- Batch Auto Split lengths: `60`, `90`, `120`, `150`, `180` s (Agents custom range: `15–900 s`).
- Trim/Merge ranges: `1..100` ranges (`merge` requires `≥ 2` ranges, each `≤ 180 s`).
- Sentence-boundary snap (`Agents`): optional `snapTolerance` (default `5 s`, max `15 s`), ensuring each clip stays `15–900 s`.
- Remainder handling (when last clip `< 15 s`): `keep`, `merge_prev` (if combined `≤ 900 s`), or `drop`.
- Free-space guard: require **≥ 512 MB** available before starting any export.

### 8.5 Six `VOICE_PRESETS` (Custom pitch clamped `0.65f..1.50f`)
| ID | Label | Description | Pitch Ratio | EQ Character |
| :--- | :--- | :--- | :--- | :--- |
| `deep-narrator` | Deep Narrator | Warm, lower-register documentary tone | `0.84` | Bass +4 dB, Treble -1 dB |
| `warm-radio` | Warm Radio Host | Smooth broadcast fullness, crisp mids | `0.92` | Bass +3 dB, 2.2 kHz +2 dB |
| `crisp-host` | Crisp Studio Host | Balanced clarity for tutorials | `1.00` | Highpass 80 Hz, 3.2 kHz +3 dB |
| `bright-creator` | Bright Creator | Energetic, slightly higher short-form voice | `1.14` | Highpass 100 Hz, Treble +3 dB |
| `soft-documentary` | Soft Documentary | Gentle, intimate storytelling character | `0.89` | Lowpass 7.5 kHz, Bass +2 dB |
| `sci-fi-synth` | Sci-Fi Synthetic | Subtle metallic modulated tone | `0.96` | Short echo + Highpass 160 Hz |

### 8.6 Seven `MOTION_TEMPLATES`
| ID | Name | Category | Accent | Bg | Fg | Easing |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `minimal-part-header` | Minimal Part Header | PART N Badge | `#34D399` | `#090B0F` | `#F4F6F8` | `power3.out` |
| `editorial-vox` | Editorial Vox Explainer | Explainer Card | `#FACC15` | `#141310` | `#F7F4EC` | `power4.out` |
| `cinetic-dark` | Cinetic Dark Opener | Title / Opener | `#F59E0B` | `#06070A` | `#FFFFFF` | `expo.out` |
| `bang-kinetic` | Bang Kinetic Typography | Kinetic Captions | `#38BDF8` | `#0B1020` | `#F8FAFC` | `back.out(1.6)` |
| `watercolor-brush` | Watercolor Brush Canvas | Artistic Backdrop | `#FB7185` | `#171216` | `#FEF2F2` | `sine.inOut` |
| `bauhaus-grid` | Bauhaus Geometric Grid | Artistic Backdrop | `#EF4444` | `#0D0E12` | `#F3F4F6` | `power2.out` |
| `ink-wash` | Ink Wash Sketch | Artistic Backdrop | `#D4D4D8` | `#101012` | `#FAFAFA` | `power2.inOut` |

### 8.7 `G0–G5` Automated QA Gates (`QaGatekeeper.kt`)
- **G0 — Integrity:** File size `> 1024 B`, readable dimensions, duration `> 0`, matches expected duration within `±1.0 s`.
- **G1 — Spec (`Reels Spec` when target = `reels`):** `3–900.5 s` (warn >90s), width `≤ 1920 px`, codec `h264`/`hevc`, `yuv420p` recommended, audio `aac`, `23–60 fps`, size `≤ 300 MB`, `9:16` recommended (warn otherwise).
- **G2 — Audio:** Audio stream present & valid codec.
- **G3 — Safe Zone:** Header sits cleanly above frame (`aboveFrame == true`) or portrait frame (`height >= width`).
- **G4 — Pacing:** Duration `≥ 3.0 s`.
- **G5 — Captions:** Empty SRT passes; otherwise valid SRT, `0` overlaps (tolerance `0.05 s`), `0` cues past video end (tolerance `0.5 s`).
- Returns `{ ok: allPassed, score: "${passedCount}/6", gates }`.

### 8.8 Hook Scorer Formula (`HookScorer.kt`)
- Empty text → `{ score: 25, label: "Missing" }`.
- Base score = `50` evaluated on the **first sentence**:
  - `5..18` words → **`+12`**; `> 26` words → **`-10`** (tip: shorten).
  - Contains curiosity trigger (`why|how|secret|mistake|truth|stop|never|always|actually|nobody|wait|what if|here's`) → **`+14`**.
  - Contains a digit (`\d+`) → **`+8`**.
  - Contains `?` or `!` → **`+6`**.
  - Starts with generic greeting (`hey guys|welcome back|hello everyone|in this video|today we`) → **`-18`**.
- Clamp `0..100`. Labels: `≥ 80` **Strong**, `≥ 60` **Good**, `≥ 40` **Average**, `< 40` **Weak**.

### 8.9 Default User Preferences (`UserPreferences.kt`)
```kotlin
frame = "auto"
fps = 30                // 24, 25, 30, 50, 60
background = "#000000"
intervalSec = 180       // 60, 90, 120, 150, 180
resolution = "original" // original, 720, 1080, 2160
cutMode = "exact"       // exact, copy
offlineLanguage = "en"  // en, hi
cloudProvider = "nvidia"// nvidia, gemini
autoplayPreviews = true
```

### 8.10 Overlay Editor Text Rules
- Max **20 layers**, **300 chars** per layer, PNG dimensions `≤ 4096 × 4096`.
- **10 Color Swatches:** White `#FFFFFF`, Black `#000000`, Yellow `#FFFF00`, Red `#FF3333`, Pink `#FF66CC`, Purple `#AA66FF`, Blue `#3399FF`, Cyan `#00FFFF`, Green `#33FF66`, Orange `#FF9900` + custom picker.
- **Caption Sanitization (Instagram):** Strip control chars, max **30 hashtags**, max **2,200 chars**.

---

## 9. Room Database Schema & Local Storage Layout

### Core Room Entities (`data/db/entity/`)
1. **`ProjectEntity`**: `id (UUID)`, `name`, `frameId`, `fps`, `backgroundHex`, `timelineJson`, `thumbnailPath`, `createdAt`, `updatedAt`.
2. **`MediaAssetEntity`**: `id (UUID)`, `displayName`, `sourceUri`, `localPath?`, `ext`, `kind (video/audio/image)`, `mime`, `sizeBytes`, `durationMs`, `width`, `height`, `fps`, `codec`, `audioCodec`, `hasAudio`, `colorTransfer`, `createdAt`.
3. **`BatchJobEntity`**: `id (UUID)`, `mediaId`, `name`, `workflow (ranges/merge/batch/edited)`, `status (queued/running/paused/completed/failed/expired)`, `intervalSec`, `splitFromMs`, `splitToMs`, `resolution`, `frameId`, `frameFit`, `platformKey`, `platformLabel`, `mode (exact/copy)`, `labelText`, `labelMode`, `labelPosition`, `labelStart`, `clipLabelsJson`, `srtText`, `clipsJson`, `outputsJson`, `progress`, `message`, `isTemporary`, `createdAt`, `updatedAt`.
4. **`ScriptProjectEntity`**: `id (UUID)`, `title`, `scriptText`, `templateId`, `styleLock`, `frameId`, `provider`, `scenesJson`, `finalVideoPath`, `finalSrtPath`, `qaJson`, `status`, `updatedAt`.
5. **`VoiceBatchEntity`**: `id (UUID)`, `presetId`, `customPitchRatio`, `consentConfirmed`, `itemsJson`, `zipPath`, `status`, `progress`, `createdAt`, `updatedAt`.
6. **`AgentPipelineEntity`**: `id (UUID)`, `mediaId`, `fromMs`, `toMs`, `clipLengthSec`, `remainderMode`, `snapEnabled`, `labelStyleJson`, `analysisJson`, `partsJson`, `dryRun`, `status`, `updatedAt`.
7. **`AuditEventEntity`**: `id (autoInc)`, `timestamp`, `category`, `action`, `status`, `detailRedacted` (append-only, exportable as CSV).

### On-Device File Layout
- **`context.filesDir/projects/`** — Persistent project media copies & thumbnails (if imported locally).
- **`context.cacheDir/clipper-previews/`** — Temporary rendered clips, playback proxies, and ZIP caches (auto-deleted by `CacheCleanupWorker` after **24 hours**).
- **`MediaStore` (`Movies/ClipperStudio/`, `Pictures/ClipperStudio/`)** — Only written when the user explicitly taps **Download / Save to Gallery**.

---

## 10. Web-to-Android Feature Mapping

| Clipper Studio v2 (Web) | Clipper Studio Android (Kotlin + XML) |
| :--- | :--- |
| Express 5 Loopback Server (`server/index.mjs`) | In-process Repositories + `WorkManager` Foreground Workers |
| `.clipper-data/*.json` + `atomic-save.mjs` | **Room** SQLite DB + DataStore Preferences |
| `clipper-previews/` (24h expiry) | `context.cacheDir/clipper-previews/` + `CacheCleanupWorker` |
| `ffmpeg-static` / `ffprobe-static` | **Media3 `Transformer`** + `KeyframeCopier` + `MediaProbe` *(optional forked FFmpeg AAR)* |
| Artcraft Timeline Editor (`vendor/`) | Native `TimelineEditorActivity` (Landscape) + custom `TimelineView` + Media3 |
| HTML5 `<video>` + `PrecisionScrubber` | `ExoPlayer` + `PlayerView` + custom `PrecisionScrubberView` |
| XHR `UploadProgressCard` | SAF Copy / Media Import & Worker `setProgressAsync` → `UploadProgressCardView` |
| Playwright HTML→MP4 (`motion-capture.mjs`) | Native `Canvas` / `ValueAnimator` frame renderer *(or offscreen `WebView` fallback)* |
| `archiver` ZIP streaming | `java.util.zip.ZipOutputStream` (`ZipBundler.kt`) |
| `server/security/vault.mjs` (AES-256-GCM) | **Android Keystore** + `EncryptedSharedPreferences` / Tink |
| `src/data/emojis.json` (3,781 emojis) | `res/raw/emojis.json` lazy-loaded on `Dispatchers.IO` |
| `Ctrl+K` Command Palette | Top Bar Search Icon → `QuickJumpDialogFragment` |
| Global Job Queue Drawer | Top Bar Activity Icon → `JobQueueBottomSheetFragment` |
| Browser `localStorage` prefs | **DataStore Preferences** (`UserPreferences.kt`) |

---

## 11. Ads & Monetization Architecture (AdMob + UMP + Billing)

### Policy-Safe Ad Placement Matrix
| Screen / Moment | Ad Type | Placement & UX Rule |
| :--- | :--- | :--- |
| **Home Dashboard** | Adaptive Banner | Anchored cleanly above `BottomNavigationView` (never overlapping cards). |
| **Batch Clips** | *None in editor*; optional Interstitial | Never show banner next to `PrecisionScrubberView`. Show Interstitial **after** completing & dismissing Review (max **1 per 5 min**). |
| **Timeline / Clip Editor** | **NONE** | Active creative editing stays 100% distraction-free. |
| **Script to Video** | Adaptive Banner + optional Rewarded | Banner on list view. Rewarded optional for extra AI export/templates. |
| **Voice Studio (1–50)** | Adaptive Banner + optional Rewarded | Banner below preset list. Optional Rewarded unlocks `> 5` videos in one batch for free users. |
| **Motion Lab** | Native Ad (1 card) | Styled identically to `#131720` card with required **"Ad"** badge, after template #4. |
| **Photo Studio** | Adaptive Banner | Fixed below the Export PNG button with `8dp` separator. |
| **Settings / Legal / Onboarding** | **NONE** | Keep trust, consent, and legal screens ad-free. |
| **App Open** | App Open Ad | Optional; **disabled** on first-ever launch, **disabled** right after returning from Photo Picker / SAF / OAuth / Share Sheet, capped at max 1 per 4 hours. |

### Required Implementation Details
- **Official Google Test IDs during dev** (never click your own live ads; swap via `buildConfigField` before release):
  - App ID: `ca-app-pub-3940256099942544~3347511713`
  - Adaptive Banner: `ca-app-pub-3940256099942544/9214589741`
  - Interstitial: `ca-app-pub-3940256099942544/1033173712`
  - Rewarded: `ca-app-pub-3940256099942544/5224354917`
  - Native Advanced: `ca-app-pub-3940256099942544/2247696110`
- **Consent (mandatory for EEA/UK/CH/US states):** Run **Google UMP (`UserMessagingPlatform`)** inside `AdConsentManager` before calling `MobileAds.initialize()`. Expose **"Manage Ad Privacy"** in Settings whenever `privacyOptionsRequirementStatus == REQUIRED`.
- **Ad-Free Flag:** `AdManager` checks `billingManager.isPro.value` before loading/showing any ad. Preload interstitial/rewarded in background so UX never stalls.

---

## 12. Security, Privacy, Consent & Google Play Compliance

1. **Zero Hardcoded Secrets:** Never bake Gemini, NVIDIA, or Meta secrets into the APK or `BuildConfig`. Users supply optional BYOK keys inside Settings, stored exclusively via **Android Keystore** (`KeyVault.kt`).
2. **Secret Redaction:** Port `redactSecrets()` to `SecretRedactor.kt` — scrub `Bearer`/`OAuth`, `access_token=`, `AIza...`, `nvapi-...`, `EAA...`, `IG...` before writing to logs, UI error messages, or `AuditEventEntity`.
3. **SSRF / URL Safety:** Any future URL import validates `https://` only, rejects `localhost`, `.local`, `.internal`, loopback/private/link-local IPs, and requires explicit `rightsConfirmed = true`.
4. **Mandatory Consent & Transparency Gates:**
   - **Voice Studio:** Block processing until `consentConfirmed == true`; embed `ai_voice_replaced:true` comment/metadata and log to `AuditLogger`.
   - **Instagram Auto-Publish (deferred):** Default to **Dry-Run / Review-First**; SHA-256 idempotency key prevents duplicate posts; explicit rights checkbox required.
5. **Android 14+ Foreground Services:** Declare `android:foregroundServiceType="dataSync"` (or `mediaProcessing` on API 35+) on `SystemForegroundService` in `AndroidManifest.xml`, and display clear notification with Cancel action.
6. **Play Store Data Safety Disclosure:** Accurately declare:
   - *Device or other IDs (Advertising ID)* — collected/shared via Google AdMob for ads & analytics (if ads enabled).
   - *Photos/Videos/Audio* — processed locally on-device; only leaves device if user configures optional Gemini/NVIDIA/Drive/Instagram.
   - Include a hosted Privacy Policy URL matching `fragment_legal.xml`.

---

## 13. Optional Cloud Integrations (BYOK Gemini, Drive, Instagram)

All cloud features are **strictly optional**; the app must be fully usable offline.

- **Gemini API (`GeminiClient.kt`):**
  - Storyboard planning (`gemini-2.5-flash`, strict JSON schema, fallback to `splitScriptLocally()`).
  - Scene image generation (`gemini-2.5-flash-image`, fallback to native Motion Frame card).
  - Video analysis (`gemini-2.5-flash` with sampled 384px JPEG keyframes + transcript excerpt, fallback to local heuristic).
  - Cloud audio transcription fallback (30s chunks).
- **Google Drive (`DriveClient.kt`):** OAuth 2.0 (Android Auth / Custom Tabs + PKCE), explicit user-initiated resumable upload of `MP4` + `SRT`.
- **Instagram Reels (`InstagramClient.kt` — Deferred / "Optional · Connect later"):** Official Meta Graph API (`graph.facebook.com`, `rupload.facebook.com`) only, HTTPS host allowlist, AES/Keystore tokens, quota check, SHA-256 idempotency. Keep disabled/badge-marked until Meta App Review is complete.

---

## 14. Phased Build Roadmap for the Agent

Build in clean, compiling vertical slices. Do **not** skip ahead before the current phase compiles and passes tests.

1. **Phase 1 — Foundation & Theme Shell:** Create Gradle project (Kotlin + XML + ViewBinding + Hilt + Room + DataStore + Navigation), add `colors.xml`/`dimens.xml`/`themes.xml`, `OnboardingActivity`, `MainActivity` with 5-tab `BottomNavigationView`, TopBar, `QuickJumpDialog`, and `JobQueueBottomSheet`.
2. **Phase 2 — Domain Core + Unit Tests:** Port `ClipPlanner`, `LabelSeries`, `SrtParser`, `HookScorer`, `QaGatekeeper`, `ReelsSpecValidator`, `FramePreset`, `PlatformTarget`, `VoicePreset`, `MotionTemplate` with comprehensive JUnit tests.
3. **Phase 3 — Media Engine & Batch Clips Studio:** Implement `MediaProbe`, `Media3Engine`, `KeyframeCopier`, `OverlayRenderer`, `PrecisionScrubberView`, `UploadProgressCardView`, `BatchClipWorker`, `BatchFragment` (Trim/Merge/Auto Split + `From → To` + `Add text` + Platform presets + Fit/Fill), and `ReviewClipDialogFragment` + MediaStore Download & ZIP share.
4. **Phase 4 — Overlay Editor & Photo Studio:** Implement `ClipEditorActivity` (20 layers, 8 fonts, 10 swatches, offline `emojis.json`, 10 aspect ratios) and `PhotoStudioFragment` (brightness/contrast/saturation/rotate/flip/text/PNG export).
5. **Phase 5 — Voice Studio (1–50) & Motion Lab:** Implement `VoiceAudioProcessor`, `VoiceBatchWorker`, `ZipBundler`, `VoiceStudioFragment` (consent gate + `ai_voice_replaced:true`), and `MotionLabFragment` (7 animated previews, Hook Scorer, 5 sub-agents viewer).
6. **Phase 6 — Multitrack Timeline, Script-to-Video & Agents/QA:** Implement landscape `TimelineEditorActivity` (Pro Tools presets: fade, audio fade, rise, zoom, speed, title), `ScriptToVideoFragment` (local fallback + optional BYOK Gemini), `AgentsFragment` (`PART N` above-frame + `G0–G5` QA + Audit CSV export), `SettingsFragment`, and `LegalFragment`.
7. **Phase 7 — Ads, Consent, Polish & Release Readiness:** Integrate `AdConsentManager` (UMP), `AdManager` (test IDs + strict placement rules + frequency caps), optional `BillingManager` (Remove Ads), `CacheCleanupWorker` (24h expiry), accessibility (`contentDescription`, ≥ `48dp` targets, TalkBack), ProGuard/R8 rules, and full test pass.

---

## 15. Testing & Release Verification Checklist

- **Unit Tests (JVM):**
  - `ClipPlannerTest`: Auto Split `From → To` exactness, remainder modes (`keep`/`merge_prev`/`drop`), sentence snap ±5s, Trim/Merge bounds (≤ 3 min per merged range).
  - `LabelSeriesTest`: `Part 1`, `Part 05`, `Episode`, `Clip {n}`, `fixed`, `custom`, `startNumber`.
  - `SrtParserTest`: valid parse, overlap/truncation detection, rebase offset math, caption sanitization (≤ 2200 chars, ≤ 30 hashtags).
  - `HookScorerTest`: empty, generic intro penalty, curiosity triggers, digits, `?`/`!`, thresholds.
  - `QaGatekeeperTest`: G0–G5 pass/fail edge cases & Reels Spec limits.
  - `SecretRedactorTest` & `UrlGuardTest`: mask secrets, block `http://` & private IPs.
- **On-Device / Emulator Checks:**
  - Verify `PrecisionScrubberView` seeks smoothly on a long (10+ min) video with `±30s`/`±2m`/`±5m` fine bar and `5s` arrows.
  - Verify `Fit` vs `Fill` pixel dimensions on `9:16` (`1080×1920`) and `16:9` (`1920×1080`) exports.
  - Verify `Part 1` / `Part 2` badge sits **cleanly above the video** in `Fit` mode.
  - Verify Voice Studio 2+ video batch produces playable voiced MP4s + valid `.zip` and blocks start without consent.
  - Verify `MediaStore` exports appear in Gallery only after user taps Download.
  - Verify **no ads** appear in Timeline Editor, Clip Editor, Settings, Legal, or over `PrecisionScrubberView`.
  - Verify UMP consent dialog works with debug EEA geography and "Manage Ad Privacy" re-opens it.
  - Verify low-storage (`< 512 MB`) graceful error handling and `WorkManager` resume/cancel behavior.
  - Verify release R8/minified APK builds cleanly and all Google **test** ad IDs are replaced before Play Store submission.

---

## 16. Ready-to-Use Starter Prompt for the New Conversation

Copy and paste this into your new Android project conversation alongside `app.md`:

> Read `app.md` completely. Build **Clipper Studio Android** in this new repository using **Kotlin + XML Views + ViewBinding + Material 3 Dark Editorial theme** (NO Jetpack Compose), following the exact architecture, colors, domain rules, screen designs, Room schema, Media3-first media engine, AdMob + UMP placement rules, and security guidelines in `app.md`. Start with **Phase 1 (Foundation & Theme Shell)** and **Phase 2 (Domain Core + Unit Tests)**, verify everything compiles and tests pass, then report status before proceeding to Phase 3.
