// Firebase web config for this page only (<meta name="firebase-config" content="..."> in index.html).
// Lets the page save to Firebase from any static host (Netlify, Cloudflare Pages), where Firebase
// Hosting's /__/firebase/init.json does not exist. These values are public identifiers, not secrets:
// access is controlled by firebase/firestore.rules and firebase/storage.rules.
// Forks: replace every value with your own project's config, or switch the page to
// <meta name="intake-mode" content="static">. See docs/FIREBASE_SETUP.md, step 5.
export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyCEPeZmdDNP3Exx_srGumnq3Sf3p--sq3o",
  authDomain: "jezebel-be8c3.firebaseapp.com",
  projectId: "jezebel-be8c3",
  storageBucket: "jezebel-be8c3.firebasestorage.app",
  messagingSenderId: "241091695032",
  appId: "1:241091695032:web:d445af1677f6de5c0fff4d"
};

// Never true in a committed file.
export const USE_FIREBASE_EMULATORS = false;
