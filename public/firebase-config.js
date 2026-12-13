// Optional Firebase configuration for Labor Ethics campaigns running in intake-mode="firebase".
// Not loaded at all when a campaign uses <meta name="intake-mode" content="static">.
// When deployed to Firebase Hosting, /__/firebase/init.json is detected automatically.
// For external static hosts (e.g. Cloudflare Pages, Netlify) or local testing against a live
// Firebase project, paste your web app config from:
//   npx -y firebase-tools@latest apps:sdkconfig WEB --project <YOUR_PROJECT_ID>
// These values are public identifiers, not secrets. storageBucket must not be empty, or screenshot
// uploads fail. Full project setup: docs/FIREBASE_SETUP.md.
export const FIREBASE_CONFIG = {
  apiKey: "",
  authDomain: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: ""
};

// Optional: set to true (with projectId "demo-hrf-ny") when running
// `npx -y firebase-tools@latest emulators:start --only auth,firestore,storage --project demo-hrf-ny`.
// Never commit it as true.
export const USE_FIREBASE_EMULATORS = false;
