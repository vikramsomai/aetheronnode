import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyCfyjljvW2agx5W-Ka4LLkHRPbUaFDdXLE",
  authDomain: "lamabon-6d987.firebaseapp.com",
  projectId: "lamabon-6d987",
  storageBucket: "lamabon-6d987.firebasestorage.app",
  messagingSenderId: "389339246933",
  appId: "1:389339246933:web:c63fcdd3243300e5a8bfdc",
  measurementId: "G-S1F8F0YC0L"
};

// Initialize Firebase
const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();
const auth = getAuth(app);
const db = getFirestore(app);

// Google Auth Provider setup (can be configured for work domain via tenant or hosted domain)
const googleProvider = new GoogleAuthProvider();
// Example: enforce a specific Google Workspace domain
// googleProvider.setCustomParameters({ hd: 'your-work-domain.com' });

export { app, auth, db, googleProvider, signInWithPopup, signOut };
