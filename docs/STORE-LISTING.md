# Store listing: ASTRA Spaceflight

Facts come from README.md, privacy.html and support.html. Update this file if those change.

- Android app id: `com.astra.spaceflightbuilder`
- Website: https://astra-spaceflight.vercel.app
- Support: https://astra-spaceflight.vercel.app/support.html
- Privacy policy: https://astra-spaceflight.vercel.app/privacy.html
- Account deletion (Play account-deletion URL): https://astra-spaceflight.vercel.app/support.html#delete-account . Deletion works on the website (sign in at https://astra-spaceflight.vercel.app, Account button bottom-left > Delete account > type DELETE) and in the app (Account > Delete account). Rockets saved only on the device stay on the device after deletion.
- Support email: support@YOUR-DOMAIN (to be set). Never ask people to post their email publicly.

## 1. Google Play listing

**App name** (max 30): `ASTRA Spaceflight`

**Short description** (max 80):
```
Build a rocket, fly it in 3D with real physics, and read the flaw report.
```

**Full description** (max 4000):
```
ASTRA Spaceflight is a rocket builder and spaceflight simulator. Design a rocket, see it in 3D on a launch pad, fly it with a six-degree-of-freedom physics simulation, and get a report that shows where and when the design fails. Then change it and fly again.

BUILD
- Assemble a rocket from parts in the builder, or import an existing design from OpenRocket (.ork) or RockSim files.
- If an import looks wrong, correct it in the builder.
- Check stability before you fly: the flaw report explains problems such as a centre of pressure too close to the centre of gravity.

FLY
- A 6-DOF flight simulation with launch-site wind fetched from Open-Meteo weather data.
- Watch the flight in 3D.
- After each flight you get a flaw report that points to what failed and when, so you can fix the design and refly.

REAL MISSIONS
- Fly missions modelled on real vehicles: LVM3 (Chandrayaan-3), Falcon 9 (Starlink) and PSLV (EOS-09).

THE MOON
- Take a lunar module from the pad to a touchdown on the Moon, including the braking burn.

ACCOUNT OR GUEST
- Use the app as a guest with no account. Guest designs stay on your device.
- Sign in with email or Google to save rocket designs and get them on other devices.
- You can delete your account and all linked data in the app at any time.

PRIVACY
- No ads, no purchases, no selling of data, no third-party trackers.
- We never read your device location.
- Anonymous usage counts start only after the user answers the in-app Data & privacy dialog with counting left on. They can be turned off in Account > Data & privacy.

ASTRA Spaceflight was built for the ASTRA 2026 hackathon. The simulation is a learning and design tool. Its transonic drag is fitted to one OpenRocket flight, so results for other nose shapes are estimates and will differ from real flights and from other simulators. Do not use it to decide whether a real rocket is safe to launch.

Minimum age: 13.
```

**Category:** Education (secondary: Simulation). Play Console takes one category, so pick Education and add Simulation as a tag if offered.

**Tags (pick what the console offers):** Education, Simulation, Science, Space, Rocket, STEM.

**Contact:** support page https://astra-spaceflight.vercel.app/support.html (the Play contact email field is also required: support@YOUR-DOMAIN (to be set)).
**Privacy policy URL:** https://astra-spaceflight.vercel.app/privacy.html
**Website:** https://astra-spaceflight.vercel.app

**Target audience:** 13+ (not directed at children; do not join the Families programme).
**Ads:** No. **In-app purchases:** No.

## 2. Play Data safety form

Does the app collect or share required user data types: **Yes**. Is all data encrypted in transit: **Yes** (HTTPS to Supabase and Vercel). Can users request deletion: **Yes**, website and in-app; account-deletion URL https://astra-spaceflight.vercel.app/support.html#delete-account . Data shared with third parties: **No** for every type (Supabase and Vercel act as processors; Vercel processes web stress-test rockets without storing them; Open-Meteo receives only launch-site coordinates, ThrustCurve.org only motor designations, and GitHub is contacted only by the directly downloaded APK for update checks, not Play builds; none of these is user data). Rockets saved only on the device stay on the device after account deletion.

| Data type (Play category) | What it is in ASTRA | Collected | Shared | Required or optional | Purposes | Ephemeral | Encrypted in transit | Deletion |
|---|---|---|---|---|---|---|---|---|
| Personal info > Email address | Account email for sign-in (email/password or Google) | Yes | No | Optional (guest mode needs no account) | Account management, App functionality | No | Yes | Website or in-app Delete account |
| Personal info > Name | Name passed by Google (and Apple on iOS) sign-in; not collected for email/password | Yes | No | Optional (Google/Apple sign-in only) | Account management, App functionality | No | Yes | Deleted with account |
| Personal info > User IDs | Supabase account user id | Yes | No | Optional (account only) | Account management, App functionality | No | Yes | Deleted with account |
| Files and docs > Files and docs | ORIGINAL imported rocket files (.ork / RockSim), uploaded ONLY if research sharing is turned on; used with import corrections to improve importers and train the rocket-building model | Yes | No | Optional (research sharing only, off by default) | App functionality, Analytics | No | Yes | Deleted with account |
| App activity > Other user-generated content | Saved rocket designs synced to the account | Yes | No | Optional (account only) | App functionality | No | Yes | Deleted with account; device-only rockets stay on the device |
| App activity > Other actions | Stress-test (sim run) settings and results, plus import corrections, uploaded ONLY with research sharing | Yes | No | Optional (research sharing only) | App functionality, Analytics | No | Yes | Deleted with account |
| App activity > App interactions | Anonymous usage counts: random install id, UTC day, platform, app and native version, signed-in or guest, counts of opens, flights, missions and imports (also landing page visits on the web) | Yes | No | Optional. Collected only after the user answers the in-app Data & privacy dialog with "Count my app use anonymously" left on; can be turned off in Account > Data & privacy (DNT/GPC honoured on web) | Analytics | No (kept up to 400 days) | Yes | Opt-out stops collection |
| Device or other IDs | Random install ID, not an advertising ID | Yes | No | Optional. Created only after the user answers the Data & privacy dialog with usage counting left on; can be turned off | Analytics | No | Yes | Opt-out stops collection |

Declare NOT collected: location (we never read device location; weather uses launch-site coordinates chosen in the app), contacts, photos, audio, financial info, health, advertising ID (landing-page visits are counted as usage).

Security practices: data encrypted in transit: Yes. Users can request deletion: Yes. Committed to the Play Families policy: No.

## 3. IARC content rating questionnaire

| Question | Answer |
|---|---|
| Violence (any) | No. Rockets can fail or crash in a simulation; no people, animals or graphic harm |
| Blood, gore | No |
| Sexual content, nudity | No |
| Profanity or crude humour | No |
| Controlled substances (drugs, alcohol, tobacco) | No |
| Gambling or simulated gambling | No |
| Fear or horror themes | No |
| User-to-user communication, chat | No (designs can be shared by link; there is no chat or public feed) |
| Shares user's physical location with others | No |
| Digital purchases | No |
| Ads | No |

**Expected rating:** IARC 3+ / ESRB Everyone / PEGI 3. Target audience stays 13+ because accounts need that minimum age.

## 4. Apple App Store

**Name** (max 30): `ASTRA Spaceflight`
**Subtitle** (max 30): `Build and fly rockets in 3D`
**Promotional text** (max 170):
```
Build a rocket, fly it with a 6-DOF physics sim, and read the flaw report. Try LVM3, Falcon 9 and PSLV missions, then land on the Moon.
```
**Keywords** (max 100, comma separated, no spaces; "OpenRocket" replaced by the generic "rocketry", length checked below):
```
rocket,simulator,rocketry,physics,aerospace,Moon,launch,builder,STEM,orbit,LVM3,PSLV,space,satellite
```
Length: 100 characters (limit 100).
**Category:** Education.
**Support URL:** https://astra-spaceflight.vercel.app/support.html
**Privacy policy URL:** https://astra-spaceflight.vercel.app/privacy.html
**Marketing URL:** https://astra-spaceflight.vercel.app
**Description:** reuse the Play full description (limit 4000) but replace the ACCOUNT OR GUEST sign-in line with this iOS line:
```
- Sign in with Apple, Google or email to save rocket designs and get them on other devices.
```

**Age rating answers:** None for cartoon or fantasy violence, realistic violence, sexual content, profanity, alcohol/tobacco/drugs, horror, mature themes, gambling, contests. Unrestricted web access: No. User-generated content shared with others: No. Expected rating: 4+.

**App Privacy ("nutrition label") answers.** Data used to track you: **None**. No third-party advertising or tracking SDKs.

| Category | Data type | Linked to user | Used for tracking | Purpose |
|---|---|---|---|---|
| Contact Info | Email Address | Yes | No | App Functionality |
| Contact Info | Name (optional, from Google/Apple sign-in) | Yes | No | App Functionality |
| Identifiers | User ID (Supabase account id) | Yes | No | App Functionality |
| User Content | Other User Content (saved rocket designs; and, only if research sharing is on, original rocket files and stress-test settings/results) | Yes | No | App Functionality, Other Purposes (improving importers, training the rocket-building model; research sharing only) |
| Usage Data | Product Interaction (counts of opens, flights, missions, imports; platform, versions, signed-in or guest) | No | No | Analytics |
| Identifiers | Device ID (random install ID) | No | No | Analytics |

**Sign in with Apple note:** the app offers Google sign-in, so App Store Review Guideline 4.8 requires an equivalent option. Sign in with Apple is implemented in code, but the Apple provider still has to be enabled in the Supabase dashboard before it works (and before submitting). Account deletion works in the app and on the website (Guideline 5.1.1(v)).

## 5. Pre-submission checklist

### Google Play
- [ ] Play Console developer account created and verified.
- [ ] Release build: `npm run android:bundle` produces the AAB (signing via `scripts/android-release.mjs`; see docs/MOBILE-RELEASE.md).
- [ ] Play App Signing enabled; back up the upload key and keystore outside the repo.
- [ ] Target SDK 36 (set in `android/variables.gradle`); version code increases with every upload.
- [ ] Upload to the Internal testing track first and install from the Play link.
- [ ] New personal developer accounts: run Closed testing with at least 12 testers opted in for 14 continuous days before applying for production access.
- [ ] Listing text from section 1 pasted; short description at 80 characters or fewer.
- [ ] Phone screenshots 1080x1920, minimum 2, plan 4.
- [ ] Feature graphic 1024x500 (render `store/feature-graphic.html`, see `store/README.md`).
- [ ] App icon 512x512 = `public/icon-512.png`.
- [ ] Data safety form (section 2), content rating (section 3), target audience 13+, ads: No.
- [ ] Privacy policy URL and account deletion URL entered.

### Apple
- [ ] Apple Developer Program membership (paid).
- [ ] A Mac or cloud Mac build service; the `ios/` Capacitor project exists (generated with `npx cap add ios`) and `.github/workflows/ios.yml` builds it unsigned on macOS; signing and App Store upload still need a Mac or cloud Mac build.
- [ ] Sign in with Apple is implemented in code; enable the Apple provider in Supabase (section 4).
- [ ] Screenshots 1320x2868 (plus any other sizes App Store Connect asks for).
- [ ] App Privacy label (section 4) and age rating completed in App Store Connect.
- [ ] Review notes: "Guest mode needs no account: open the app and go to the builder." Add a demo account only if reviewers need cloud features; create it in Supabase and keep the password out of the repo.

## 6. Supabase dashboard TODOs before launch

- [ ] Apply migrations 0004 (row and size caps) and 0005 (delete account): `supabase db push`. Also confirm 0001 to 0003 are applied (README says unverified).
- [ ] Authentication > URL configuration: add redirect URL `com.astra.spaceflightbuilder://auth-callback`.
- [ ] Enable CAPTCHA protection and email confirmation.
- [ ] Enable the Apple provider for iOS (Sign in with Apple is implemented in code but not active until this is done).
- [ ] Test Delete account end to end on a throwaway account after 0005 is applied.
