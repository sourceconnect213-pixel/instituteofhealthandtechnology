// Bundled into assets/firebase.js by `npm run build:firebase`, so pages need no CDN.
export { initializeApp, deleteApp } from 'firebase/app';
export { getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, onAuthStateChanged, updatePassword, sendPasswordResetEmail, deleteUser } from 'firebase/auth';
export { getFirestore, collection, doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc, query, where, arrayUnion, writeBatch } from 'firebase/firestore/lite'; // plain HTTPS requests: smaller, and works behind proxies that break streaming
