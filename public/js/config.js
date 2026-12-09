// Public web config (safe to ship; access is controlled by the database rules).
export const firebaseConfig = {
  apiKey: "AIzaSyDgyLGXaQsYE7lsDFpFwuoiWsXz1tlIYkY",
  authDomain: "alaw-us.firebaseapp.com",
  databaseURL: "https://alaw-us-default-rtdb.firebaseio.com",
  projectId: "alaw-us",
  storageBucket: "alaw-us.firebasestorage.app",
  messagingSenderId: "189491769454",
  appId: "1:189491769454:web:469bd201168542a06e767f"
};
// Default RTDB URL (no region suffix) = us-central1
export const FUNCTIONS_REGION = "us-central1";
