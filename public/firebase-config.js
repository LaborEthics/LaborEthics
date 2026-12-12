// Optional Firebase configuration for Labor Ethics campaigns running in intake-mode="firebase".
// Not loaded at all when a campaign uses <meta name="intake-mode" content="static">.
// When deployed to Firebase Hosting, /__/firebase/init.json is detected automatically.
// For external static hosts (e.g. Cloudflare Pages, Netlify) or local testing against a live
// Firebase project, paste your web app config from:
//   npx -y firebase-tools@latest apps:sdkconfig web
export const FIREBASE_CONFIG = {
  apiKey: "",
  authDomain: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: ""
};

// Optional: set to true when running `npx -y firebase-tools@latest emulators:start`
export const USE_FIREBASE_EMULATORS = false;
